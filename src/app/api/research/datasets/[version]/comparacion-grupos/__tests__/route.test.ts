// Pruebas -- GET /api/research/datasets/[version]/comparacion-grupos
// (Incremento 6, I6-14/I6-23). Misma convencion que la ruta hermana
// .../datasets/[version]/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

// Mismo patron de flakiness documentado en la ruta hermana: el primer
// import dinamico (next/server + zod + @sentry/nextjs bajo esbuild) puede
// tardar mas que el timeout por defecto en este sandbox.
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

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
const findUniqueMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn),
    datasetVersion: { findUnique: (...args: unknown[]) => findUniqueMock(...args) },
  },
}));

function construirContext(version: string) {
  return { params: Promise.resolve({ version }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
  autorizarAccesoMock.mockResolvedValue({
    autorizado: true,
    datasetVersion: { id: "cuid-interno-nunca-expuesto", numero: 3 },
  });
  findUniqueMock.mockResolvedValue({ manifiesto: null });
});

describe("GET /api/research/datasets/[version]/comparacion-grupos", () => {
  it("sesion ausente -- 401, nunca llama a autorizarAccesoDatasetInvestigador ni lee el manifiesto", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403, nunca llega a autorizarAccesoDatasetInvestigador", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it.each(["abc", "-1", "0", "1.5", ""])("param invalido (%s) -- 404 generico, sin tocar la base de datos", async (version) => {
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente -- 404 generico, idéntico a parametro invalido", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("fallo de bitacora cierra el acceso -- 503, nunca lee ni devuelve el manifiesto", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("autorizado + manifiesto SIN comparacionGrupos (version construida antes de esta feature) -- 200 con fallback vacio, nunca un error", async () => {
    findUniqueMock.mockResolvedValue({ manifiesto: { version: 1 } });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true, comparacionGrupos: { ruleVersion: "", porDimension: {} } });
  });

  it("autorizado + manifiesto CON comparacionGrupos -- 200 con el shape cerrado esperado, nada mas del manifiesto", async () => {
    findUniqueMock.mockResolvedValue({
      manifiesto: {
        version: 1,
        // Campos internos que la ruta NUNCA debe reexponer.
        claim: { token: "secreto-interno", expiraEn: "2026-12-31T00:00:00.000Z" },
        checkpoint: { ultimaPaginaProcesada: 7 },
        metrica: { totalFilasProcesadas: 500, totalFilasOmitidas: 0, duracionMs: 1200 },
        comparacionGrupos: {
          ruleVersion: "investigacion-comparacion-grupos-v1",
          porDimension: {
            rolParticipante: {
              fabricante: { publicable: true, totalOrganizaciones: 25, totalContribuciones: 140 },
              "∅": { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" },
            },
            pais: {
              CO: { publicable: true, totalOrganizaciones: 30, totalContribuciones: 200 },
            },
          },
        },
      },
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({
      ok: true,
      comparacionGrupos: {
        ruleVersion: "investigacion-comparacion-grupos-v1",
        porDimension: {
          rolParticipante: {
            fabricante: { publicable: true, totalOrganizaciones: 25, totalContribuciones: 140 },
            "∅": { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" },
          },
          pais: {
            CO: { publicable: true, totalOrganizaciones: 30, totalContribuciones: 200 },
          },
        },
      },
    });
    expect(Object.keys(cuerpo)).toEqual(["ok", "comparacionGrupos"]);
    expect(Object.keys(cuerpo.comparacionGrupos).sort()).toEqual(["porDimension", "ruleVersion"]);
  });

  it("lee el manifiesto acotado por el id YA autorizado, nunca por el numero crudo del cliente", async () => {
    autorizarAccesoMock.mockResolvedValue({
      autorizado: true,
      datasetVersion: { id: "cuid-interno-xyz", numero: 3 },
    });
    const { GET } = await import("../route");

    await GET(new Request("http://localhost"), construirContext("3"));

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: "cuid-interno-xyz" },
      select: { manifiesto: true },
    });
  });

  it("error inesperado en la transaccion -- 500 generico", async () => {
    autorizarAccesoMock.mockRejectedValue(new Error("boom"));
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(cuerpo).toEqual({ ok: false, error: "ERROR_INTERNO" });
  });
});
