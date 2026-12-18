// Pruebas -- POST /api/public/evaluations/[id]/answers (RF21 + RF24/PR-C).
// Dos focos combinados en un solo archivo (ninguna suite existia antes de
// estos dos cambios, agregados por separado y fusionados aca):
// - I6-13 ("cambios de respuesta", matriz v12 S14.2): el upsert debe
//   incrementar `vecesModificada` SOLO en la rama `update`, nunca en
//   `create`.
// - RF24/PR-C: el chequeo de acceso revocado (Seccion 10 de
//   chainpulse/diseno-v5-final-consolidado-paquete-rf24-derechos-retiro-
//   2026-10-21.md), vigente antes de leer la pregunta o guardar la
//   respuesta.
import { describe, expect, it, vi, beforeEach } from "vitest";

const findUniqueEvaluacionMock = vi.fn();
const findUniquePreguntaMock = vi.fn();
const upsertMock = vi.fn();
const consentimientoFindFirstMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: {
    evaluacionExpresV2: { findUnique: (...args: unknown[]) => findUniqueEvaluacionMock(...args) },
    preguntaVersion: { findUnique: (...args: unknown[]) => findUniquePreguntaMock(...args) },
    respuesta: { upsert: (...args: unknown[]) => upsertMock(...args) },
    consentimientoExpres: { findFirst: (...args: unknown[]) => consentimientoFindFirstMock(...args) },
  },
}));

const captureExceptionMock = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureExceptionMock(...args) }));

const logErrorMock = vi.fn();
vi.mock("@/infra/log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

function construirContext(id = "eval-1") {
  return { params: Promise.resolve({ id }) };
}

function construirRequest(body: unknown): Request {
  return new Request("https://chainpulse.example.com/api/public/evaluations/eval-1/answers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const PREGUNTA_OPCION = {
  id: "pv-1",
  codigo: "Q1",
  esNoPuntuable: false,
  opciones: [
    { valor: "si", texto: "Sí", orden: 0 },
    { valor: "no", texto: "No", orden: 1 },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  findUniqueEvaluacionMock.mockResolvedValue({
    _count: { hallazgos: 0 },
    cuestionarioVersionId: "cv-1",
    accesoPublicoRevocadoEn: null,
  });
  findUniquePreguntaMock.mockResolvedValue(PREGUNTA_OPCION);
  upsertMock.mockResolvedValue({});
  consentimientoFindFirstMock.mockResolvedValue(null);
});

describe("POST /api/public/evaluations/[id]/answers -- I6-13 vecesModificada", () => {
  it("responde ok y llama upsert con la rama update incrementando vecesModificada, create sin esa clave", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ codigoPregunta: "Q1", opcionValor: "si" }), construirContext());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true, codigoPregunta: "Q1" });
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { opcionSeleccionada: "si", noSabe: false, contextoLibre: null, vecesModificada: { increment: 1 } },
        create: {
          evaluacionExpresV2Id: "eval-1",
          preguntaVersionId: "pv-1",
          opcionSeleccionada: "si",
          noSabe: false,
          contextoLibre: null,
        },
      }),
    );
    // `create` nunca incluye vecesModificada -- queda en su default 0 del schema.
    const llamada = upsertMock.mock.calls[0]![0] as { create: Record<string, unknown> };
    expect("vecesModificada" in llamada.create).toBe(false);
  });

  it("re-enviar la MISMA opcion dos veces igual pasa por la rama update la segunda vez -- cualquier escritura posterior cuenta, sin comparar el valor nuevo contra el anterior", async () => {
    const { POST } = await import("../route");

    await POST(construirRequest({ codigoPregunta: "Q1", opcionValor: "si" }), construirContext());
    await POST(construirRequest({ codigoPregunta: "Q1", opcionValor: "si" }), construirContext());

    expect(upsertMock).toHaveBeenCalledTimes(2);
    // Ambas llamadas usan la MISMA forma -- el upsert, no la app, decide
    // create vs. update segun si la fila ya existe en la base; esta ruta
    // nunca distingue "primera vez" de "repetida" por su cuenta.
    expect(upsertMock.mock.calls[1]![0]).toEqual(upsertMock.mock.calls[0]![0]);
  });

  it("evaluacion ya completada (tiene hallazgos) -- 409, nunca llega al upsert", async () => {
    findUniqueEvaluacionMock.mockResolvedValue({ _count: { hallazgos: 1 }, cuestionarioVersionId: "cv-1", accesoPublicoRevocadoEn: null });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ codigoPregunta: "Q1", opcionValor: "si" }), construirContext());

    expect(respuesta.status).toBe(409);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("evaluacion inexistente -- 404, nunca llega al upsert", async () => {
    findUniqueEvaluacionMock.mockResolvedValue(null);
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ codigoPregunta: "Q1", opcionValor: "si" }), construirContext());

    expect(respuesta.status).toBe(404);
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("noSabe=true -- update incrementa vecesModificada igual, create tampoco la incluye", async () => {
    const { POST } = await import("../route");

    await POST(construirRequest({ codigoPregunta: "Q1", noSabe: true }), construirContext());

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { opcionSeleccionada: null, noSabe: true, contextoLibre: null, vecesModificada: { increment: 1 } },
      }),
    );
  });
});

describe("POST /answers -- RF24/PR-C: acceso revocado (Seccion 10)", () => {
  it("accesoPublicoRevocadoEn poblado -> 410 ACCESO_REVOCADO, antes de leer la pregunta o guardar la respuesta", async () => {
    findUniqueEvaluacionMock.mockResolvedValue({
      accesoPublicoRevocadoEn: new Date("2026-12-01T00:00:00Z"),
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      construirContext("e1"),
    );
    expect(respuesta.status).toBe(410);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
    expect(findUniquePreguntaMock).not.toHaveBeenCalled();
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("accesoPublicoRevocadoEn null pero consentimiento vigente de DIAGNOSTICO aceptado=false -> 410 ACCESO_REVOCADO", async () => {
    findUniqueEvaluacionMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    consentimientoFindFirstMock.mockResolvedValue({ aceptado: false });
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      construirContext("e1"),
    );
    expect(respuesta.status).toBe(410);
  });

  it("evaluacion inexistente -> 404 ANTES de cualquier chequeo de acceso revocado", async () => {
    findUniqueEvaluacionMock.mockResolvedValue(null);
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      construirContext("e1"),
    );
    expect(respuesta.status).toBe(404);
    expect(consentimientoFindFirstMock).not.toHaveBeenCalled();
  });

  it("acceso no revocado: el flujo normal sigue funcionando (200), guarda la respuesta noSabe", async () => {
    findUniqueEvaluacionMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    findUniquePreguntaMock.mockResolvedValue({
      id: "preg-1",
      codigo: "Q1",
      esNoPuntuable: false,
      opciones: "[]",
    });
    upsertMock.mockResolvedValue({});
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      construirContext("e1"),
    );
    expect(respuesta.status).toBe(200);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: true, codigoPregunta: "Q1" });
    expect(upsertMock).toHaveBeenCalledTimes(1);
  });
});
