// Pruebas -- GET /api/plataforma/preguntas-sugeridas/[id] (P1, detalle
// cerrado para CURADOR_METODOLOGICO).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const obtenerMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaPreguntaSugerida", () => ({
  obtenerPreguntaSugeridaCuradorPorId: (...args: unknown[]) => obtenerMock(...args),
}));

function construirContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
});

describe("GET /api/plataforma/preguntas-sugeridas/[id]", () => {
  it("1. sin sesion -- 401, nunca llama a obtenerPreguntaSugeridaCuradorPorId", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-1"));

    expect(respuesta.status).toBe(401);
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("2. rol incorrecto -- 403, nunca obtiene acceso implicito de curador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-1"));

    expect(respuesta.status).toBe(403);
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("3. curador autorizado, pregunta existente -- 200 con shape cerrado", async () => {
    obtenerMock.mockResolvedValue({
      id: "preg-1",
      texto: "t",
      razon: "OTRA",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "RECIBIDA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: null,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(cuerpo.pregunta.id).toBe("preg-1");
  });

  it("5. pregunta inexistente -- 404 generico, sin oraculo de enumeracion", async () => {
    obtenerMock.mockResolvedValue(null);
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-inexistente"));

    expect(respuesta.status).toBe(404);
  });

  it("5b. id con formato invalido -- MISMA 404 generica que 'no existe' (la capa de infra ya unifica ambos casos en null)", async () => {
    obtenerMock.mockResolvedValue(null);
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("id-malformado"));

    expect(respuesta.status).toBe(404);
  });

  it("10. la respuesta de exito tiene EXACTAMENTE las 8 claves del shape cerrado -- nunca evaluacionExpresV2Id, contextoSnapshot, curadorId ni tenantId", async () => {
    obtenerMock.mockResolvedValue({
      id: "preg-1",
      texto: "t",
      razon: "OTRA",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "RECIBIDA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: null,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-1"));
    const cuerpo = await respuesta.json();

    expect(Object.keys(cuerpo.pregunta).sort()).toEqual(
      ["id", "texto", "razon", "rolSugerido", "decisionAyuda", "estado", "createdAt", "estadoCambiadoEn"].sort(),
    );
    for (const campoProhibido of ["evaluacionExpresV2Id", "contextoSnapshot", "curadorId", "tenantId"]) {
      expect(cuerpo.pregunta).not.toHaveProperty(campoProhibido);
    }
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    obtenerMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("preg-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
