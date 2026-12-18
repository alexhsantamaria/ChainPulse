// Pruebas -- GET /api/research/datasets/[version]/citas/[citaId]
// (I6-24/I6-25, capa 4). Misma convencion que
// comparacion-grupos/__tests__/route.test.ts.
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

const obtenerMock = vi.fn();
vi.mock("@/infra/investigacion/codificacionCitaCualitativa", () => ({
  obtenerCitaPublicadaConSugerencia: (...args: unknown[]) => obtenerMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) },
}));

function construirContext(version: string, citaId = "cita-1") {
  return { params: Promise.resolve({ version, citaId }) };
}

const CITA_BASE = {
  id: "cita-1",
  textoRedactado: "texto redactado",
  dimensionSegmento: null,
  valorSegmento: null,
  createdAt: new Date("2026-12-16T00:00:00Z"),
  codificada: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
  autorizarAccesoMock.mockResolvedValue({
    autorizado: true,
    datasetVersion: { id: "cuid-interno-nunca-expuesto", numero: 3 },
  });
  obtenerMock.mockResolvedValue({ ok: true, detalle: { cita: CITA_BASE, sugerencia: null } });
});

describe("GET /api/research/datasets/[version]/citas/[citaId]", () => {
  it("sesion ausente -- 401, nunca autoriza ni consulta la cita", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it.each(["abc", "-1", "0", ""])("version invalida (%s) -- 404 generico", async (version) => {
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente o no publicado -- 404 generico, nunca consulta la cita", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("fallo de bitacora -- 503, nunca consulta la cita", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("cita no disponible (inexistente / otro dataset / no PUBLICADA) -- 404 generico propagado", async () => {
    obtenerMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_DISPONIBLE" });
  });

  it("autorizado -- 200, consulta acotada por el id YA autorizado, shape cerrado cita+sugerencia", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    // Tras el round-trip JSON, createdAt llega como string ISO.
    expect(cuerpo).toEqual({
      ok: true,
      cita: { ...CITA_BASE, createdAt: CITA_BASE.createdAt.toISOString() },
      sugerencia: null,
    });
    expect(obtenerMock).toHaveBeenCalledWith("cuid-interno-nunca-expuesto", "cita-1");
  });

  it("con sugerencia -- se propaga tal cual", async () => {
    obtenerMock.mockResolvedValue({
      ok: true,
      detalle: {
        cita: CITA_BASE,
        sugerencia: { codigoId: "cod-1", etiqueta: "retraso aduanero", citaIdMasParecida: "c2", similitud: 0.4 },
      },
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(cuerpo.sugerencia).toEqual({ codigoId: "cod-1", etiqueta: "retraso aduanero", citaIdMasParecida: "c2", similitud: 0.4 });
  });

  it("error inesperado -- 500 generico", async () => {
    autorizarAccesoMock.mockRejectedValue(new Error("boom"));
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(cuerpo).toEqual({ ok: false, error: "ERROR_INTERNO" });
  });
});
