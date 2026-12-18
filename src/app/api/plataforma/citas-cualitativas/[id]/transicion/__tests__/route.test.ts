// Pruebas -- POST /api/plataforma/citas-cualitativas/[id]/transicion
// (aprobar/rechazar, I6-24/I6-25 capa 4). Mismo patron EXACTO que
// /api/plataforma/preguntas-sugeridas/[id]/transicion/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const validarOrigenMock = vi.fn();
vi.mock("@/infra/auth/seguridadPlataforma", () => ({
  validarSolicitudEscrituraPlataforma: (...args: unknown[]) => validarOrigenMock(...args),
}));

const transicionarMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaCitaCualitativa", () => ({
  transicionarCitaCualitativaCurador: (...args: unknown[]) => transicionarMock(...args),
}));

vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn({}) },
}));

function construirContexto(id = "cita-1") {
  return { params: Promise.resolve({ id }) };
}

function construirRequest(body: unknown, origin = "https://plataforma.example.com"): Request {
  return new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1/transicion", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const TRANSICION_OK = {
  id: "cita-1",
  estadoAnterior: "PENDIENTE_REVISION",
  estadoNuevo: "PUBLICADA",
  curadorId: "curador-1",
  revisadaEn: new Date("2026-12-16T00:00:00.000Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
  validarOrigenMock.mockReturnValue(null);
  transicionarMock.mockResolvedValue({ ok: true, cita: TRANSICION_OK });
});

describe("POST /api/plataforma/citas-cualitativas/[id]/transicion", () => {
  it("origen/CSRF invalido -- respuesta propagada tal cual, nunca llama a la sesion ni a la capa de infra", async () => {
    validarOrigenMock.mockReturnValue(new Response(JSON.stringify({ ok: false, error: "ORIGEN_INVALIDO" }), { status: 403 }));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());

    expect(respuesta.status).toBe(403);
    expect(requireCuradorMock).not.toHaveBeenCalled();
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("sin sesion -- 401, nunca llama a la capa de infra", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());

    expect(respuesta.status).toBe(401);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());

    expect(respuesta.status).toBe(403);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (curadorId) -- 400, nunca confia en el cliente para ese dato", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA", curadorId: "otro-curador" }), construirContexto());

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (revisadaEn) -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest({ estadoNuevo: "PUBLICADA", revisadaEn: "2026-01-01T00:00:00.000Z" }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("estadoNuevo fuera del enum -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "NO_EXISTE" }), construirContexto());

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const request = new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1/transicion", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://plataforma.example.com" },
      body: "{ no es json valido",
    });
    const { POST } = await import("../route");

    const respuesta = await POST(request, construirContexto());

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("cuerpo mayor al limite -- 413, nunca intenta parsear JSON", async () => {
    const request = new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1/transicion", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://plataforma.example.com" },
      body: JSON.stringify({ estadoNuevo: "PUBLICADA", relleno: "x".repeat(3_000) }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(request, construirContexto());

    expect(respuesta.status).toBe(413);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("transicion exitosa -- 200, shape cerrado SIN curadorId, pasa curadorId de la sesion a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(Object.keys(cuerpo.cita).sort()).toEqual(["id", "estadoAnterior", "estadoNuevo", "revisadaEn"].sort());
    expect(cuerpo.cita).not.toHaveProperty("curadorId");
    expect(transicionarMock).toHaveBeenCalledWith(expect.anything(), {
      curadorId: "curador-1",
      citaId: "cita-1",
      estadoNuevo: "PUBLICADA",
    });
  });

  it("transicion a RECHAZADA tambien funciona", async () => {
    transicionarMock.mockResolvedValue({
      ok: true,
      cita: { ...TRANSICION_OK, estadoNuevo: "RECHAZADA" },
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "RECHAZADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.cita.estadoNuevo).toBe("RECHAZADA");
  });

  it("cita inexistente -- 404 propagado desde la capa de infra", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_ENCONTRADA" });
  });

  it("cita ya no esta en PENDIENTE_REVISION (terminal) -- 409 TRANSICION_INVALIDA propagado", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(409);
    expect(cuerpo).toEqual({ ok: false, error: "TRANSICION_INVALIDA" });
  });

  it("carrera de concurrencia -- 409 CONFLICTO_CONCURRENCIA propagado", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(409);
    expect(cuerpo).toEqual({ ok: false, error: "CONFLICTO_CONCURRENCIA" });
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    transicionarMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ estadoNuevo: "PUBLICADA" }), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
