// Pruebas -- POST
// /api/research/datasets/[version]/citas/[citaId]/codigos (I6-24/I6-25,
// capa 4). Autorizacion de dataset + asignacion viven en la MISMA
// transaccion (ver cabecera de ../route.ts) -- aqui `prisma.$transaction`
// se mockea para invocar el callback con un `tx` falso, y
// autorizarAccesoDatasetInvestigador / asignarCodigoCitaCualitativa se
// mockean por separado (el callback real de la ruta los llama en ese
// orden).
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

const asignarMock = vi.fn();
vi.mock("@/infra/investigacion/codificacionCitaCualitativa", () => ({
  asignarCodigoCitaCualitativa: (...args: unknown[]) => asignarMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) },
}));

function construirContext(version: string, citaId = "cita-1") {
  return { params: Promise.resolve({ version, citaId }) };
}

function construirRequest(body: unknown, origin = "https://plataforma.example.com"): Request {
  return new Request("https://plataforma.example.com/api/research/datasets/3/citas/cita-1/codigos", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const ASIGNACION_OK = {
  id: "asig-1",
  citaId: "cita-1",
  codigoId: "cod-1",
  etiqueta: "retraso aduanero",
  origen: "MANUAL",
  // I6-25 ("notas"): null por defecto en este fixture -- el caso con
  // notas provista tiene su propio test mas abajo.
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
  asignarMock.mockResolvedValue({ ok: true, asignacion: ASIGNACION_OK });
});

describe("POST /api/research/datasets/[version]/citas/[citaId]/codigos", () => {
  it("origen/CSRF invalido -- respuesta propagada tal cual, nunca llega a la sesion", async () => {
    validarOrigenMock.mockReturnValue(new Response(JSON.stringify({ ok: false, error: "ORIGEN_INVALIDO" }), { status: 403 }));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("sin sesion -- 401", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));

    expect(respuesta.status).toBe(403);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it.each(["abc", "-1", "0", ""])("version invalida (%s) -- 404 generico, nunca valida el cuerpo", async (version) => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext(version));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("cuerpo mayor al limite -- 413", async () => {
    const { POST } = await import("../route");

    // MAX_BODY_BYTES subio a 10_000 (I6-25, para dar lugar a `notas` de
    // hasta 2000 caracteres) -- este payload excede ESE limite, no el
    // limite de 80 caracteres de `etiqueta` (eso da 400, no 413, y ya
    // tiene su propio test mas abajo).
    const respuesta = await POST(construirRequest({ etiqueta: "x".repeat(15_000) }), construirContext("3"));

    expect(respuesta.status).toBe(413);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const request = new Request("https://plataforma.example.com/api/research/datasets/3/citas/cita-1/codigos", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://plataforma.example.com" },
      body: "{ no es json valido",
    });
    const { POST } = await import("../route");

    const respuesta = await POST(request, construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("etiqueta vacia -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "   " }), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (citaId) -- 400, nunca confia en el cliente para ese dato", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso", citaId: "otra-cita" }), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (origen) -- 400, nunca confia en el origen afirmado por el cliente", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest({ etiqueta: "retraso", origen: "SUGERENCIA_ACEPTADA" }),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(400);
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("dataset inexistente o no publicado -- 404 generico, nunca llega a asignarCodigoCitaCualitativa", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("fallo de bitacora -- 503, nunca asigna", async () => {
    autorizarAccesoMock.mockRejectedValue(new FalloRegistroAuditoriaError());
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(503);
    expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("asignacion exitosa -- 201, propaga el resultado de la capa de infra, pasa el id YA autorizado (nunca el numero crudo)", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso aduanero" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo).toEqual({ ok: true, asignacion: { ...ASIGNACION_OK, createdAt: ASIGNACION_OK.createdAt.toISOString() } });
    expect(asignarMock).toHaveBeenCalledWith(expect.anything(), {
      datasetVersionId: "cuid-interno-nunca-expuesto",
      citaId: "cita-1",
      investigadorId: "investigador-1",
      etiqueta: "retraso aduanero",
    });
  });

  // I6-25 ("notas", matriz v12 S14.2).
  it("notas provista en el body -- se pasa tal cual a la capa de infra y se propaga en la respuesta", async () => {
    asignarMock.mockResolvedValue({ ok: true, asignacion: { ...ASIGNACION_OK, notas: "contexto adicional" } });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest({ etiqueta: "retraso aduanero", notas: "contexto adicional" }),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo.asignacion.notas).toBe("contexto adicional");
    expect(asignarMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ notas: "contexto adicional" }),
    );
  });

  it("notas ausente del body -- nunca se inventa un valor; se pasa undefined a la capa de infra", async () => {
    const { POST } = await import("../route");

    await POST(construirRequest({ etiqueta: "retraso aduanero" }), construirContext("3"));

    expect(asignarMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ notas: undefined }));
  });

  it("notas de mas de 2000 caracteres -- 400 CUERPO_INVALIDO, nunca llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest({ etiqueta: "retraso", notas: "n".repeat(2001) }),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(400);
    expect(cuerpo).toEqual({ ok: false, error: "CUERPO_INVALIDO" });
    expect(asignarMock).not.toHaveBeenCalled();
  });

  it("cita no disponible (inexistente / otro dataset / no PUBLICADA) -- 404 propagado desde la capa de infra", async () => {
    asignarMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_DISPONIBLE" });
  });

  it("codigo ya asignado a esta cita -- 409 propagado", async () => {
    asignarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "CODIGO_YA_ASIGNADO" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(409);
    expect(cuerpo).toEqual({ ok: false, error: "CODIGO_YA_ASIGNADO" });
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    asignarMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ etiqueta: "retraso" }), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
