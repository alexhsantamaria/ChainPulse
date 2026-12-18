// Pruebas -- GET /api/kpis/definiciones (S11-10 de la matriz v12).
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireSessionMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireSession: (...args: unknown[]) => requireSessionMock(...args) }));

const listarMock = vi.fn();
vi.mock("@/infra/kpis/definiciones", () => ({
  listarDefinicionesKpiPublicadas: (...args: unknown[]) => listarMock(...args),
}));

const SESION = { usuarioId: "u1", empresaId: "empresa-1", rol: "RESPONSABLE", email: "a@b.com" };

beforeEach(() => {
  vi.clearAllMocks();
  requireSessionMock.mockResolvedValue({ sesion: SESION });
  listarMock.mockResolvedValue([]);
});

describe("GET /kpis/definiciones", () => {
  it("sin sesion -> 401, nunca consulta el catalogo", async () => {
    const { NextResponse } = await import("next/server");
    requireSessionMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_SESION" }, { status: 401 }) });
    const { GET } = await import("../route");
    const respuesta = await GET();
    expect(respuesta.status).toBe(401);
    expect(listarMock).not.toHaveBeenCalled();
  });

  it("cualquier rol con sesion valida -> 200 con el catalogo", async () => {
    const definiciones = [{ id: "d1", codigo: "OTIF" }];
    listarMock.mockResolvedValue(definiciones);
    const { GET } = await import("../route");
    const respuesta = await GET();
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ ok: true, definiciones });
  });
});
