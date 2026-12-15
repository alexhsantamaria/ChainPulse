// Pruebas — POST .../answers (RF21 + RF24/PR-C). Cobertura enfocada en el
// chequeo de acceso revocado (Seccion 10 de chainpulse/diseno-v5-final-
// consolidado-paquete-rf24-derechos-retiro-2026-10-21.md) -- esta ruta no
// tenia suite de pruebas propia antes de PR-C. Mismo patron de mock de
// prisma que .../result/__tests__/route.test.ts y
// .../complete/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const findUniqueMock = vi.fn();
const preguntaFindUniqueMock = vi.fn();
const respuestaUpsertMock = vi.fn();
const consentimientoFindFirstMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: {
    evaluacionExpresV2: { findUnique: (...args: unknown[]) => findUniqueMock(...args) },
    preguntaVersion: { findUnique: (...args: unknown[]) => preguntaFindUniqueMock(...args) },
    respuesta: { upsert: (...args: unknown[]) => respuestaUpsertMock(...args) },
    consentimientoExpres: { findFirst: (...args: unknown[]) => consentimientoFindFirstMock(...args) },
  },
}));

const captureExceptionMock = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureExceptionMock(...args) }));

const logErrorMock = vi.fn();
vi.mock("@/infra/log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  consentimientoFindFirstMock.mockResolvedValue(null);
});

describe("POST /answers -- RF24/PR-C: acceso revocado (Seccion 10)", () => {
  it("accesoPublicoRevocadoEn poblado -> 410 ACCESO_REVOCADO, antes de leer la pregunta o guardar la respuesta", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: new Date("2026-12-01T00:00:00Z"),
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      { params: Promise.resolve({ id: "e1" }) },
    );
    expect(respuesta.status).toBe(410);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
    expect(preguntaFindUniqueMock).not.toHaveBeenCalled();
    expect(respuestaUpsertMock).not.toHaveBeenCalled();
  });

  it("accesoPublicoRevocadoEn null pero consentimiento vigente de DIAGNOSTICO aceptado=false -> 410 ACCESO_REVOCADO", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    consentimientoFindFirstMock.mockResolvedValue({ aceptado: false });
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      { params: Promise.resolve({ id: "e1" }) },
    );
    expect(respuesta.status).toBe(410);
  });

  it("evaluacion inexistente -> 404 ANTES de cualquier chequeo de acceso revocado", async () => {
    findUniqueMock.mockResolvedValue(null);
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      { params: Promise.resolve({ id: "e1" }) },
    );
    expect(respuesta.status).toBe(404);
    expect(consentimientoFindFirstMock).not.toHaveBeenCalled();
  });

  it("acceso no revocado: el flujo normal sigue funcionando (200), guarda la respuesta noSabe", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersionId: "cv1",
      _count: { hallazgos: 0 },
    });
    preguntaFindUniqueMock.mockResolvedValue({
      id: "preg-1",
      codigo: "Q1",
      esNoPuntuable: false,
      opciones: "[]",
    });
    respuestaUpsertMock.mockResolvedValue({});
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest({ codigoPregunta: "Q1", noSabe: true }),
      { params: Promise.resolve({ id: "e1" }) },
    );
    expect(respuesta.status).toBe(200);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: true, codigoPregunta: "Q1" });
    expect(respuestaUpsertMock).toHaveBeenCalledTimes(1);
  });
});
