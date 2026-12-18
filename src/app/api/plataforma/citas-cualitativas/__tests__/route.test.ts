// Pruebas -- GET /api/plataforma/citas-cualitativas (I6-24/I6-25, capa 4,
// listado paginado para CURADOR_METODOLOGICO). Mismo patron EXACTO que
// /api/plataforma/preguntas-sugeridas/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaCitaCualitativa", () => ({
  listarCitasCualitativasCurador: (...args: unknown[]) => listarMock(...args),
}));

function construirRequest(query = ""): Request {
  return new Request(`https://plataforma.example.com/api/plataforma/citas-cualitativas${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
  listarMock.mockResolvedValue({ filas: [], total: 0 });
});

describe("GET /api/plataforma/citas-cualitativas", () => {
  it("sin sesion -- 401, nunca llama a listarCitasCualitativasCurador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());

    expect(respuesta.status).toBe(401);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto (INVESTIGADOR/ADMINISTRADOR_PLATAFORMA) -- 403, nunca obtiene acceso implicito de curador", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());

    expect(respuesta.status).toBe(403);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("curador autorizado, sin filtros -- 200, pasa page/limit por defecto a la capa de infra", async () => {
    listarMock.mockResolvedValue({
      filas: [
        {
          id: "cita-1",
          textoRedactado: "el proveedor [REDACTADO] no avisó a tiempo",
          dimensionSegmento: null,
          valorSegmento: null,
          estado: "PENDIENTE_REVISION",
          createdAt: new Date("2026-12-16T00:00:00.000Z"),
          revisadaEn: null,
        },
      ],
      total: 1,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(cuerpo.citas).toHaveLength(1);
    expect(cuerpo.paginacion).toEqual({ page: 1, limit: 20, total: 1 });
    expect(listarMock).toHaveBeenCalledWith({ page: 1, limit: 20 });
  });

  it("page/limit/estado validos se pasan tal cual a la capa de infra", async () => {
    const { GET } = await import("../route");

    await GET(construirRequest("?page=2&limit=10&estado=PUBLICADA"));

    expect(listarMock).toHaveBeenCalledWith({ page: 2, limit: 10, estado: "PUBLICADA" });
  });

  it("limit por encima del maximo -- 400, nunca se clampea en silencio", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?limit=101"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("estado fuera del enum -- 400", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?estado=NO_EXISTE"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("parametro de query desconocido -- 400, Zod estricto rechaza, nunca llega a la capa de infra", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?tenantId=empresa-1"));

    expect(respuesta.status).toBe(400);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("cada fila del listado tiene EXACTAMENTE las 7 claves del shape cerrado -- nunca datasetVersionId ni curadorId", async () => {
    listarMock.mockResolvedValue({
      filas: [
        {
          id: "cita-1",
          textoRedactado: "texto",
          dimensionSegmento: null,
          valorSegmento: null,
          estado: "PENDIENTE_REVISION",
          createdAt: new Date("2026-12-16T00:00:00.000Z"),
          revisadaEn: null,
        },
      ],
      total: 1,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest());
    const cuerpo = await respuesta.json();

    expect(Object.keys(cuerpo.citas[0]).sort()).toEqual(
      ["id", "textoRedactado", "dimensionSegmento", "valorSegmento", "estado", "createdAt", "revisadaEn"].sort(),
    );
    for (const campoProhibido of ["datasetVersionId", "curadorId", "tenantId"]) {
      expect(cuerpo.citas[0]).not.toHaveProperty(campoProhibido);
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
