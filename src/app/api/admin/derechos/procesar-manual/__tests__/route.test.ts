// Pruebas — POST /api/admin/derechos/procesar-manual (RF24/PR-D, canal
// SOLICITUD_SOPORTE). requireAdminConMfa() mockeado directamente (sus
// propias comprobaciones ya se prueban por separado en
// src/infra/auth/__tests__/session.test.ts) -- aca se prueba que la ruta
// la invoca y respeta su resultado, mas el gate independiente de
// canalSoporteHabilitado() y la llamada a resolver_solicitud_por_soporte.
import { NextResponse } from "next/server";
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminConMfaMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({
  requireAdminConMfa: () => requireAdminConMfaMock(),
}));

const canalSoporteHabilitadoMock = vi.fn();
vi.mock("@/config/rf24", () => ({
  canalSoporteHabilitado: () => canalSoporteHabilitadoMock(),
}));

const queryRawMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: { $queryRaw: (...args: unknown[]) => queryRawMock(...args) },
}));

const captureExceptionMock = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...args: unknown[]) => captureExceptionMock(...args) }));

const logErrorMock = vi.fn();
vi.mock("@/infra/log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

const SESION_ADMIN = {
  sesion: {
    usuarioId: "admin-1",
    empresaId: "empresa-1",
    email: "admin@chainpulse.test",
    nombre: "Admin",
    rol: "ADMINISTRADOR" as const,
    eslabonId: null,
    mfaHabilitado: true,
  },
};

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/x", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminConMfaMock.mockResolvedValue(SESION_ADMIN);
  canalSoporteHabilitadoMock.mockReturnValue(true);
});

describe("POST /api/admin/derechos/procesar-manual", () => {
  it("requireAdminConMfa rechaza (sin sesion/rol/MFA) -- la ruta devuelve exactamente esa respuesta, sin tocar canalSoporteHabilitado ni la base", async () => {
    const respuestaRechazo = NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 });
    requireAdminConMfaMock.mockResolvedValue({ respuesta: respuestaRechazo });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ solicitudId: "sol-1" }));

    expect(respuesta).toBe(respuestaRechazo);
    expect(canalSoporteHabilitadoMock).not.toHaveBeenCalled();
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("canal deshabilitado (gate independiente, Seccion 14) -- 403 CANAL_SOPORTE_DESHABILITADO, nunca llega a tocar la base", async () => {
    canalSoporteHabilitadoMock.mockReturnValue(false);
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ solicitudId: "sol-1" }));

    expect(respuesta.status).toBe(403);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "CANAL_SOPORTE_DESHABILITADO" });
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("cuerpo invalido (sin solicitudId) -- 400 DATOS_INVALIDOS", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({}));

    expect(respuesta.status).toBe(400);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "DATOS_INVALIDOS" });
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("resolucion exitosa -- llama resolver_solicitud_por_soporte con el id del admin autenticado, devuelve procesada=true", async () => {
    queryRawMock.mockResolvedValue([{ procesada: true }]);
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ solicitudId: "sol-1" }));

    expect(respuesta.status).toBe(200);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: true, procesada: true });
    expect(queryRawMock).toHaveBeenCalledTimes(1);
    // El usuarioId que viaja a la funcion SQL es el del ADMINISTRADOR
    // autenticado (sesion.usuarioId) -- nunca uno provisto por el cliente.
    const llamada = queryRawMock.mock.calls[0];
    const textoConsulta = (llamada?.[0] as TemplateStringsArray)?.join("?") ?? "";
    expect(textoConsulta).toContain("resolver_solicitud_por_soporte");
    expect(llamada).toContain("sol-1");
    expect(llamada).toContain("admin-1");
  });

  it("solicitud ya resuelta / inexistente -- 200 con procesada=false (no es un error, es un resultado valido)", async () => {
    queryRawMock.mockResolvedValue([{ procesada: false }]);
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ solicitudId: "sol-inexistente" }));

    expect(respuesta.status).toBe(200);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: true, procesada: false });
  });

  it("fallo de base de datos -- 500 ERROR_INTERNO, Sentry + logError invocados", async () => {
    queryRawMock.mockRejectedValue(new Error("fallo de conexion"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest({ solicitudId: "sol-1" }));

    expect(respuesta.status).toBe(500);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ERROR_INTERNO" });
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);
    expect(logErrorMock).toHaveBeenCalledWith("api/admin/derechos/procesar-manual POST", expect.any(Error));
  });
});
