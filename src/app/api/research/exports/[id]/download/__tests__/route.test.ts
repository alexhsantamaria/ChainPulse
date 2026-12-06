import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const autorizarMock = vi.fn();
vi.mock("@/infra/investigacion/descargaExportacion", () => ({
  autorizarDescargaExportacionInvestigador: (...args: unknown[]) => autorizarMock(...args),
}));

const firmarMock = vi.fn();
vi.mock("@/infra/investigacion/urlDescargaExportacion", () => ({
  CACHE_CONTROL_DESCARGA: "private, no-store",
  VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS: 300,
  FirmadorUrlDescargaExportacionR2: class {
    firmarDescarga(...args: unknown[]) {
      return firmarMock(...args);
    }
  },
}));

vi.mock("@/infra/investigacion/accesoInvestigador", () => ({
  FalloRegistroAuditoriaError: class FalloRegistroAuditoriaError extends Error {},
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function contexto(id = "solicitud1") {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador1", rol: "INVESTIGADOR" } });
  autorizarMock.mockResolvedValue({
    autorizado: true,
    descarga: {
      solicitudId: "solicitud1",
      datasetVersionId: "dataset1",
      objetoStorageKey: "research/exports/dataset1/solicitud1.csv",
      formato: "CSV",
      expiraEn: new Date(Date.now() + 600_000),
    },
  });
  firmarMock.mockResolvedValue("https://r2.example.test/url-firmada");
});

describe("GET /api/research/exports/[id]/download", () => {
  it("sin sesion conserva 401 y nunca autoriza ni firma", async () => {
    requireInvestigadorMock.mockResolvedValue({ respuesta: new Response(null, { status: 401 }) });
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto());
    expect(respuesta.status).toBe(401);
    expect(autorizarMock).not.toHaveBeenCalled();
    expect(firmarMock).not.toHaveBeenCalled();
  });

  it("autoriza y audita antes de emitir una URL de cinco minutos", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto());
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
    expect(cuerpo).toEqual({
      ok: true,
      descarga: { url: "https://r2.example.test/url-firmada", vigenciaSegundos: 300 },
    });
    expect(autorizarMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      usuarioPlataformaId: "investigador1",
      solicitudId: "solicitud1",
      ahora: expect.any(Date),
    }));
    expect(firmarMock).toHaveBeenCalledWith({
      clave: "research/exports/dataset1/solicitud1.csv",
      formato: "CSV",
      vigenciaSegundos: 300,
    });
    expect(JSON.stringify(cuerpo)).not.toContain("objetoStorageKey");
  });

  it("acorta la firma para no sobrevivir a la expiracion restante de la solicitud", async () => {
    autorizarMock.mockResolvedValue({
      autorizado: true,
      descarga: {
        solicitudId: "solicitud1",
        datasetVersionId: "dataset1",
        objetoStorageKey: "research/exports/dataset1/solicitud1.csv",
        formato: "CSV",
        expiraEn: new Date(Date.now() + 90_000),
      },
    });
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto());
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo.descarga.vigenciaSegundos).toBeGreaterThanOrEqual(1);
    expect(cuerpo.descarga.vigenciaSegundos).toBeLessThanOrEqual(90);
    expect(firmarMock).toHaveBeenCalledWith(
      expect.objectContaining({ vigenciaSegundos: cuerpo.descarga.vigenciaSegundos }),
    );
  });

  it("usa el mismo 404 generico y nunca firma una solicitud no disponible", async () => {
    autorizarMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "EXPORTACION_NO_DISPONIBLE" });
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto("ajena"));
    expect(respuesta.status).toBe(404);
    expect(await respuesta.json()).toEqual({ ok: false, error: "EXPORTACION_NO_DISPONIBLE" });
    expect(firmarMock).not.toHaveBeenCalled();
  });

  it("si falla la auditoria responde 503 y nunca firma", async () => {
    const { FalloRegistroAuditoriaError } = await import("@/infra/investigacion/accesoInvestigador");
    autorizarMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto());
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(firmarMock).not.toHaveBeenCalled();
  });

  it("si la firma falla responde 503 generico sin filtrar el error", async () => {
    firmarMock.mockRejectedValue(new Error("credencial secreta interna"));
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("https://example.test"), contexto());
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "DESCARGA_NO_DISPONIBLE" });
    expect(JSON.stringify(cuerpo)).not.toContain("credencial secreta");
  });
});
