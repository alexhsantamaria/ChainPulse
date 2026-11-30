import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const actualizarMock = vi.fn();
vi.mock("@/infra/incidentes/servicio", () => ({
  actualizarIncidenteOperativo: (...args: unknown[]) => actualizarMock(...args),
}));

const SESION = { usuarioId: "u-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION });
});

function request(body: unknown) {
  return new Request("http://localhost/api/incidentes/inc-1", { method: "PATCH", body: JSON.stringify(body) });
}

describe("PATCH /api/incidentes/[id]", () => {
  it("exige administrador", async () => {
    const rechazo = new Response(null, { status: 403 });
    requireAdminMock.mockResolvedValue({ respuesta: rechazo });
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(request({ detectadoEn: null }), { params: Promise.resolve({ id: "inc-1" }) });
    expect(respuesta).toBe(rechazo);
    expect(actualizarMock).not.toHaveBeenCalled();
  });

  it("permite completar un hito y deriva el tenant de la sesion", async () => {
    actualizarMock.mockResolvedValue({ ok: true, incidente: { id: "inc-1" } });
    const { PATCH } = await import("../route");
    const parche = { detectadoEn: "2026-11-30T11:00:00.000Z" };
    const respuesta = await PATCH(request(parche), { params: Promise.resolve({ id: "inc-1" }) });
    expect(respuesta.status).toBe(200);
    expect(actualizarMock).toHaveBeenCalledWith("empresa-1", "inc-1", parche);
  });

  it("rechaza el intento de mover el incidente a otra cadena como conflicto", async () => {
    actualizarMock.mockResolvedValue({ ok: false, error: "CADENA_INMUTABLE" });
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(request({ cadenaId: "otra" }), { params: Promise.resolve({ id: "inc-1" }) });
    expect(respuesta.status).toBe(409);
  });
});
