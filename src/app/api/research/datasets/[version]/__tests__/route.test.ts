// Pruebas -- GET /api/research/datasets/[version] (Incremento 6, PR5).
import { describe, expect, it, vi, beforeEach } from "vitest";

// El primer import dinamico de una ruta (next/server + zod + @sentry/nextjs bajo esbuild) puede tardar mas que el timeout por defecto de un test (5s) en este sandbox -- mismo patron de flakiness ya documentado en .../evaluations/[id]/complete/__tests__/route.test.ts. Un testTimeout mas generoso para TODO el archivo (en vez de un beforeAll con su propio hookTimeout, que solo mueve el problema) cubre ese costo sin esconder un cuelgue real: las pruebas siguientes, con el modulo ya cargado, corren en milisegundos.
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
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function construirContext(version: string) {
  return { params: Promise.resolve({ version }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
});

describe("GET /api/research/datasets/[version]", () => {
  it("sesion ausente -- 401, nunca llama a autorizarAccesoDatasetInvestigador", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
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

  it("rol correcto + dataset publicado -- 200 con el shape cerrado esperado, nada mas", async () => {
    autorizarAccesoMock.mockResolvedValue({
      autorizado: true,
      datasetVersion: {
        id: "cuid-interno-nunca-expuesto-como-tal",
        numero: 3,
        totalOrganizaciones: 25,
        totalContribuciones: 140,
        publicadoEn: "2026-12-01T00:00:00.000Z",
      },
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({
      ok: true,
      datasetVersion: {
        id: "cuid-interno-nunca-expuesto-como-tal",
        numero: 3,
        totalOrganizaciones: 25,
        totalContribuciones: 140,
        publicadoEn: "2026-12-01T00:00:00.000Z",
      },
    });
    expect(autorizarAccesoMock).toHaveBeenCalledWith(expect.anything(), "investigador-1", 3, expect.any(String));
  });

  it.each(["abc", "-1", "0", "1.5", ""])("param invalido (%s) -- mismo 404 generico, sin tocar la base de datos", async (version) => {
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente -- 404 generico identico al de parametro invalido", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
  });

  it.each(["BORRADOR", "RETIRADO", "FALLIDO (borrador+error)"])(
    "dataset en estado %s -- MISMO 404 generico que inexistente (sin distinguir de cara afuera)",
    async () => {
      autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
      const { GET } = await import("../route");

      const respuesta = await GET(new Request("http://localhost"), construirContext("7"));
      const cuerpo = await respuesta.json();

      expect(respuesta.status).toBe(404);
      expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    },
  );

  it("fallo de bitacora cierra el acceso -- 503, nunca devuelve el dataset (PR6: autorizarAccesoDatasetInvestigador ahora LANZA FalloRegistroAuditoriaError en vez de devolver un valor, ver su cabecera)", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
  });

  it("intento de enumeracion (numeros secuenciales crecientes) -- cada uno pasa por autorizarAccesoDatasetInvestigador, ninguno se resuelve sin la capa de autorizacion", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    for (const numero of [1, 2, 3, 4, 5]) {
      await GET(new Request("http://localhost"), construirContext(String(numero)));
    }

    expect(autorizarAccesoMock).toHaveBeenCalledTimes(5);
    for (const numero of [1, 2, 3, 4, 5]) {
      expect(autorizarAccesoMock).toHaveBeenCalledWith(expect.anything(), "investigador-1", numero, expect.any(String));
    }
  });

  it("la respuesta nunca contiene manifiesto, HMAC, tenant/orgAnonimaId ni otros campos fuera del shape cerrado", async () => {
    autorizarAccesoMock.mockResolvedValue({
      autorizado: true,
      datasetVersion: { id: "v1", numero: 3, totalOrganizaciones: 25, totalContribuciones: 140, publicadoEn: null },
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(Object.keys(cuerpo.datasetVersion).sort()).toEqual(
      ["id", "numero", "publicadoEn", "totalContribuciones", "totalOrganizaciones"].sort(),
    );
    const json = JSON.stringify(cuerpo);
    expect(json).not.toContain("manifiesto");
    expect(json).not.toContain("orgAnonimaId");
    expect(json).not.toContain("tenant");
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    autorizarAccesoMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("http://localhost"), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
