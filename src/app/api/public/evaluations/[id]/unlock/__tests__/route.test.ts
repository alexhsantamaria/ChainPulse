// Pruebas — POST .../unlock (RF13/RF17/RF23 + RF24/PR-C). Cobertura
// enfocada en el chequeo de acceso revocado (Seccion 10 de
// chainpulse/diseno-v5-final-consolidado-paquete-rf24-derechos-retiro-
// 2026-10-21.md) -- esta ruta no tenia suite de pruebas propia antes de
// PR-C. registrarIntento mockeado (mismo patron importOriginal que
// src/app/api/question-suggestions/__tests__/route.test.ts);
// hashHuellaOrigen real, exige HUELLA_ORIGEN_SALT.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const findUniqueMock = vi.fn();
const updateMock = vi.fn();
const consentimientoCreateMock = vi.fn();
const consentimientoFindFirstMock = vi.fn();
const transactionMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: {
    evaluacionExpresV2: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
      update: (...args: unknown[]) => updateMock(...args),
    },
    consentimientoExpres: {
      create: (...args: unknown[]) => consentimientoCreateMock(...args),
      findFirst: (...args: unknown[]) => consentimientoFindFirstMock(...args),
    },
    $transaction: (...args: unknown[]) => transactionMock(...args),
  },
}));

const registrarIntentoMock = vi.fn();
vi.mock("@/infra/rateLimit/limiteTasa", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/rateLimit/limiteTasa")>();
  return { ...actual, registrarIntento: (...args: unknown[]) => registrarIntentoMock(...args) };
});

const captureExceptionMock = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureExceptionMock(...args) }));

const logErrorMock = vi.fn();
vi.mock("@/infra/log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
}

const CUERPO_VALIDO = {
  correo: "visitante@example.com",
  nombreCompleto: "Visitante de Prueba",
  empresaNombre: "Empresa de Prueba",
  consentimientoDiagnostico: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.HUELLA_ORIGEN_SALT = "salto-pruebas-no-real";
  consentimientoFindFirstMock.mockResolvedValue(null);
  registrarIntentoMock.mockResolvedValue({ contador: 1, permitido: true, buckets: [] });
});

describe("POST /unlock -- RF24/PR-C: acceso revocado (Seccion 10)", () => {
  it("accesoPublicoRevocadoEn poblado -> 410 ACCESO_REVOCADO, nunca llega al rate limit ni a la transaccion", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: new Date("2026-12-01T00:00:00Z"),
      detalleDesbloqueado: false,
      _count: { hallazgos: 1 },
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(CUERPO_VALIDO), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(410);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
    expect(registrarIntentoMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("accesoPublicoRevocadoEn poblado y detalleDesbloqueado=true -> 410, NUNCA la rama idempotente 'yaDesbloqueado'", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: new Date("2026-12-01T00:00:00Z"),
      detalleDesbloqueado: true,
      _count: { hallazgos: 1 },
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(CUERPO_VALIDO), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(410);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
  });

  it("accesoPublicoRevocadoEn null pero consentimiento vigente de DIAGNOSTICO aceptado=false -> 410 ACCESO_REVOCADO", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      detalleDesbloqueado: false,
      _count: { hallazgos: 1 },
    });
    consentimientoFindFirstMock.mockResolvedValue({ aceptado: false });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(CUERPO_VALIDO), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(410);
  });

  it("evaluacion inexistente -> 404 ANTES de cualquier chequeo de acceso revocado", async () => {
    findUniqueMock.mockResolvedValue(null);
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(CUERPO_VALIDO), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(404);
    expect(consentimientoFindFirstMock).not.toHaveBeenCalled();
  });

  it("acceso no revocado: el flujo normal de desbloqueo sigue funcionando (200)", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      detalleDesbloqueado: false,
      _count: { hallazgos: 1 },
    });
    transactionMock.mockImplementation(async (fn: (tx: unknown) => unknown) =>
      fn({
        evaluacionExpresV2: { update: updateMock },
        consentimientoExpres: { create: consentimientoCreateMock },
      }),
    );
    updateMock.mockResolvedValue({});
    consentimientoCreateMock.mockResolvedValue({});
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(CUERPO_VALIDO), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(200);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: true, yaDesbloqueado: false, detalleDesbloqueado: true });
  });
});
