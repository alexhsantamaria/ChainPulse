// Pruebas -- GET /api/plataforma/preguntas-sugeridas (P1, listado
// paginado para CURADOR_METODOLOGICO). Mismo patron que
// /api/research/datasets/[version]/__tests__/route.test.ts: mocks de
// vi.mock para el guard de rol y la capa de infra, sin tocar Postgres.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaPreguntaSugerida", () => ({
  listarPreguntasSugeridasCurador: (...args: unknown[]) => listarMock(...args),
}));

function construirRequest(query = ""): Request {
  return new Request(`https://plataforma.example.com/api/plataforma/preguntas-sugeridas${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
  listarMock.mockResolvedValue({ filas: [], total: 0 });
});

describe("GET /api/plataforma/preguntas-sugeridas", () => {
  it("1. sin sesion -- 401, nunca llama a listarPreguntasSugeridasCurador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());

    expect(respuesta.status).toBe(401);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("2. rol incorrecto (INVESTIGADOR/ADMINISTRADOR_PLATAFORMA) -- 403, nunca obtiene acceso implicito de curador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());

    expect(respuesta.status).toBe(403);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("3. curador autorizado, sin filtros -- 200, pasa page/limit por defecto a la capa de infra", async () => {
    listarMock.mockResolvedValue({
      filas: [{ id: "preg-1", texto: "t", razon: "OTRA", rolSugerido: null, decisionAyuda: null, estado: "RECIBIDA", createdAt: new Date("2026-12-13T00:00:00.000Z"), estadoCambiadoEn: null }],
      total: 1,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(cuerpo.preguntas).toHaveLength(1);
    expect(cuerpo.paginacion).toEqual({ page: 1, limit: 20, total: 1 });
    expect(listarMock).toHaveBeenCalledWith({ page: 1, limit: 20 });
  });

  it("6. paginacion/orden/limites -- page, limit y estado validos se pasan tal cual a la capa de infra", async () => {
    const { GET } = await import("../route");

    await GET(construirRequest("?page=3&limit=10&estado=CANDIDATA"));

    expect(listarMock).toHaveBeenCalledWith({ page: 3, limit: 10, estado: "CANDIDATA" });
  });

  it("6b. limit por encima del maximo -- 400, nunca se clampea en silencio", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?limit=101"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("6c. page=0 o negativo -- 400", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?page=0"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("6d. estado fuera del enum -- 400", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?estado=NO_EXISTE"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("7. parametro de query desconocido -- 400, Zod estricto rechaza, nunca llega a la capa de infra", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?tenantId=empresa-1"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("10. cada fila del listado tiene EXACTAMENTE las 8 claves del shape cerrado -- nunca evaluacionExpresV2Id, contextoSnapshot, curadorId ni tenantId", async () => {
    listarMock.mockResolvedValue({
      filas: [{ id: "preg-1", texto: "t", razon: "OTRA", rolSugerido: null, decisionAyuda: null, estado: "RECIBIDA", createdAt: new Date("2026-12-13T00:00:00.000Z"), estadoCambiadoEn: null }],
      total: 1,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());
    const cuerpo = await respuesta.json();

    expect(Object.keys(cuerpo.preguntas[0]).sort()).toEqual(
      ["id", "texto", "razon", "rolSugerido", "decisionAyuda", "estado", "createdAt", "estadoCambiadoEn"].sort(),
    );
    for (const campoProhibido of ["evaluacionExpresV2Id", "contextoSnapshot", "curadorId", "tenantId"]) {
      expect(cuerpo.preguntas[0]).not.toHaveProperty(campoProhibido);
    }
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    listarMock.mockRejectedValue(new Error("detalle tecnico interno sensible: credenciales en el stacktrace"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
