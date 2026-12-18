// Pruebas -- GET /api/research/datasets/[version]/citas (I6-24/I6-25,
// capa 4). Misma convencion que comparacion-grupos/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const autorizarAccesoMock = vi.fn();
vi.mock("@/infra/investigacion/accesoInvestigador", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/investigacion/accesoInvestigador")>();
  return { ...actual, autorizarAccesoDatasetInvestigador: (...args: unknown[]) => autorizarAccesoMock(...args) };
});

import { FalloRegistroAuditoriaError } from "@/infra/investigacion/accesoInvestigador";

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/codificacionCitaCualitativa", () => ({
  listarCitasPublicadasInvestigador: (...args: unknown[]) => listarMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) },
}));

function construirContext(version: string) {
  return { params: Promise.resolve({ version }) };
}

function construirRequest(query = ""): Request {
  return new Request(`http://localhost/api/research/datasets/3/citas${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
  autorizarAccesoMock.mockResolvedValue({
    autorizado: true,
    datasetVersion: { id: "cuid-interno-nunca-expuesto", numero: 3 },
  });
  listarMock.mockResolvedValue({ filas: [], total: 0 });
});

describe("GET /api/research/datasets/[version]/citas", () => {
  it("sesion ausente -- 401, nunca llega a autorizar el dataset ni a listar", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it.each(["abc", "-1", "0", "1.5", ""])("version invalida (%s) -- 404 generico, nunca autoriza ni valida query", async (version) => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("limit por encima del maximo -- 400, nunca autoriza el dataset", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?limit=101"), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("parametro de query desconocido -- 400 (.strict())", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest("?estado=PUBLICADA"), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente o no publicado -- 404 generico propagado, nunca lista", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("fallo de bitacora -- 503, nunca lista", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("autorizado -- 200, lista acotada por el id YA autorizado (nunca el numero crudo), defaults page/limit", async () => {
    listarMock.mockResolvedValue({
      filas: [
        {
          id: "c1",
          textoRedactado: "texto",
          dimensionSegmento: null,
          valorSegmento: null,
          createdAt: new Date("2026-12-16T00:00:00Z"),
          codificada: false,
        },
      ],
      total: 1,
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(cuerpo.citas).toHaveLength(1);
    expect(cuerpo.paginacion).toEqual({ page: 1, limit: 20, total: 1 });
    expect(listarMock).toHaveBeenCalledWith("cuid-interno-nunca-expuesto", { page: 1, limit: 20 });
  });

  it("error inesperado -- 500 generico", async () => {
    autorizarAccesoMock.mockRejectedValue(new Error("boom"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequest(), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(cuerpo).toEqual({ ok: false, error: "ERROR_INTERNO" });
  });
});
