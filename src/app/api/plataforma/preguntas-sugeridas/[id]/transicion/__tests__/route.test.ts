// Pruebas -- POST /api/plataforma/preguntas-sugeridas/[id]/transicion
// (P1, transicion de estado para CURADOR_METODOLOGICO). Mismo patron
// que /api/follow-ups/__tests__/route.test.ts: origen/CSRF via
// PLATAFORMA_ORIGENES_PERMITIDOS, prisma.$transaction mockeado para
// invocar el callback con un tx falso.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const transicionarMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaPreguntaSugerida", () => ({
  transicionarPreguntaSugeridaCurador: (...args: unknown[]) => transicionarMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) },
}));

function construirRequest(body: string, conOrigen = true): Request {
  return new Request("https://plataforma.example.com/api/plataforma/preguntas-sugeridas/preg-1/transicion", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
    },
  });
}

function construirContext(id = "preg-1") {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
});

describe("POST /api/plataforma/preguntas-sugeridas/[id]/transicion", () => {
  it("origen no permitido -- 403 antes de tocar sesion", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" }), false),
      construirContext(),
    );

    expect(respuesta.status).toBe(403);
    expect(requireCuradorMock).not.toHaveBeenCalled();
  });

  it("1. sin sesion -- 401, nunca llama a transicionarPreguntaSugeridaCurador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());

    expect(respuesta.status).toBe(401);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("2. rol incorrecto (INVESTIGADOR/ADMINISTRADOR_PLATAFORMA) -- 403, nunca obtiene acceso implicito de curador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());

    expect(respuesta.status).toBe(403);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("7. campos adicionales en el body (curadorId/estadoAnterior/createdAt) -- 400, Zod estricto rechaza, nunca llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA", curadorId: "otro-curador", estadoAnterior: "RECIBIDA" })),
      construirContext(),
    );

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("7b. estadoNuevo fuera del catalogo -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "NO_EXISTE" })), construirContext());

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("cuerpo JSON malformado -- 400 CUERPO_INVALIDO", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("{no es json"), construirContext());

    expect(respuesta.status).toBe(400);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("payload excesivo -- 413", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("a".repeat(2_001)), construirContext());

    expect(respuesta.status).toBe(413);
    expect(transicionarMock).not.toHaveBeenCalled();
  });

  it("8. transicion valida -- 200, cuerpo cerrado SIN curadorId, curadorId de la sesion se pasa a la capa de infra", async () => {
    transicionarMock.mockResolvedValue({
      ok: true,
      pregunta: {
        id: "preg-1",
        estadoAnterior: "RECIBIDA",
        estadoNuevo: "AGRUPADA",
        curadorId: "curador-1",
        estadoCambiadoEn: new Date("2026-12-13T00:00:00.000Z"),
      },
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.pregunta).not.toHaveProperty("curadorId");
    expect(Object.keys(cuerpo.pregunta).sort()).toEqual(
      ["estadoAnterior", "estadoCambiadoEn", "estadoNuevo", "id"].sort(),
    );
    expect(transicionarMock).toHaveBeenCalledWith(
      expect.anything(),
      { curadorId: "curador-1", preguntaSugeridaId: "preg-1", estadoNuevo: "AGRUPADA" },
    );
  });

  it("5. pregunta inexistente -- 404 generico propagado desde la capa de infra", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })),
      construirContext("preg-inexistente"),
    );

    expect(respuesta.status).toBe(404);
  });

  it("9a. transicion al mismo estado -- 409 propagado", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());

    expect(respuesta.status).toBe(409);
  });

  it("9b. carrera concurrente -- 409 propagado", async () => {
    transicionarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());

    expect(respuesta.status).toBe(409);
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    transicionarMock.mockRejectedValue(new Error("detalle tecnico interno sensible: credenciales en el stacktrace"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ estadoNuevo: "AGRUPADA" })), construirContext());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
