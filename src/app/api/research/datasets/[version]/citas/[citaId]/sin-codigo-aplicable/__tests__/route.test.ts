// Pruebas -- POST
// /api/research/datasets/[version]/citas/[citaId]/sin-codigo-aplicable
// (I6-25 "casos negativos"). Mismo patron que .../codigos/__tests__/
// route.test.ts: prisma.$transaction mockeado para invocar el callback
// con un `tx` falso, autorizarAccesoDatasetInvestigador /
// marcarCitaSinCodigoAplicable mockeados por separado.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const validarOrigenMock = vi.fn();
vi.mock("@/infra/auth/seguridadPlataforma", () => ({
  validarSolicitudEscrituraPlataforma: (...args: unknown[]) => validarOrigenMock(...args),
}));

const autorizarAccesoMock = vi.fn();
vi.mock("@/infra/investigacion/accesoInvestigador", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/investigacion/accesoInvestigador")>();
  return { ...actual, autorizarAccesoDatasetInvestigador: (...args: unknown[]) => autorizarAccesoMock(...args) };
});

import { FalloRegistroAuditoriaError } from "@/infra/investigacion/accesoInvestigador";

const marcarMock = vi.fn();
vi.mock("@/infra/investigacion/codificacionCitaCualitativa", () => ({
  marcarCitaSinCodigoAplicable: (...args: unknown[]) => marcarMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) },
}));

function construirContext(version: string, citaId = "cita-1") {
  return { params: Promise.resolve({ version, citaId }) };
}

function construirRequest(body: unknown, origin = "https://plataforma.example.com"): Request {
  return new Request(
    "https://plataforma.example.com/api/research/datasets/3/citas/cita-1/sin-codigo-aplicable",
    {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
}

const AUSENCIA_OK = {
  id: "ausencia-1",
  citaId: "cita-1",
  notas: null,
  createdAt: new Date("2026-12-16T00:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  validarOrigenMock.mockReturnValue(null);
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
  autorizarAccesoMock.mockResolvedValue({
    autorizado: true,
    datasetVersion: { id: "cuid-interno-nunca-expuesto", numero: 3 },
  });
  marcarMock.mockResolvedValue({ ok: true, ausencia: AUSENCIA_OK });
});

describe("POST /api/research/datasets/[version]/citas/[citaId]/sin-codigo-aplicable", () => {
  it("origen/CSRF invalido -- respuesta propagada tal cual, nunca llega a la sesion", async () => {
    validarOrigenMock.mockReturnValue(new Response(JSON.stringify({ ok: false, error: "ORIGEN_INVALIDO" }), { status: 403 }));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("sin sesion -- 401", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it.each(["abc", "-1", "0", ""])("version invalida (%s) -- 404 generico, nunca valida el cuerpo", async (version) => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("cuerpo mayor al limite -- 413", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ notas: "x".repeat(15_000) }), construirContext("3"));

    expect(respuesta.status).toBe(413);
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const request = new Request(
      "https://plataforma.example.com/api/research/datasets/3/citas/cita-1/sin-codigo-aplicable",
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://plataforma.example.com" },
        body: "{ no es json valido",
      },
    );
    const { POST } = await import("../route");

    const respuesta = await POST(request, construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("body vacio (sin Content-Length) -- se trata como {} valido, nunca 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(undefined), construirContext("3"));

    expect(respuesta.status).toBe(201);
    expect(marcarMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ notas: undefined }));
  });

  it(".strict() rechaza campo adicional (etiqueta) -- 400, esta accion nunca asigna un codigo", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (citaId) -- 400, nunca confia en el cliente para ese dato", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ citaId: "otra-cita" }), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("notas de mas de 2000 caracteres -- 400 CUERPO_INVALIDO, nunca llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ notas: "n".repeat(2001) }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(400);
    expect(cuerpo).toEqual({ ok: false, error: "CUERPO_INVALIDO" });
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente o no publicado -- 404 generico, nunca llega a marcarCitaSinCodigoAplicable", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("fallo de bitacora -- 503, nunca marca", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(marcarMock).not.toHaveBeenCalled();
  });

  it("registro exitoso -- 201, propaga el resultado de la capa de infra, pasa el id YA autorizado (nunca el numero crudo)", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo).toEqual({ ok: true, ausencia: { ...AUSENCIA_OK, createdAt: AUSENCIA_OK.createdAt.toISOString() } });
    expect(marcarMock).toHaveBeenCalledWith(expect.anything(), {
      datasetVersionId: "cuid-interno-nunca-expuesto",
      citaId: "cita-1",
      investigadorId: "investigador-1",
      notas: undefined,
    });
  });

  it("notas provista en el body -- se pasa tal cual a la capa de infra y se propaga en la respuesta", async () => {
    marcarMock.mockResolvedValue({ ok: true, ausencia: { ...AUSENCIA_OK, notas: "revisada, ninguno aplica" } });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ notas: "revisada, ninguno aplica" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo.ausencia.notas).toBe("revisada, ninguno aplica");
    expect(marcarMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ notas: "revisada, ninguno aplica" }),
    );
  });

  it("cita no disponible (inexistente / otro dataset / no PUBLICADA) -- 404 propagado desde la capa de infra", async () => {
    marcarMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_DISPONIBLE" });
  });

  it("este investigador ya habia registrado esta ausencia para esta cita -- 409 propagado", async () => {
    marcarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "AUSENCIA_YA_REGISTRADA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(409);
    expect(cuerpo).toEqual({ ok: false, error: "AUSENCIA_YA_REGISTRADA" });
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    marcarMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
