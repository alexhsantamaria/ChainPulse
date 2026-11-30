import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAdminMock = vi.fn();
const requireSessionMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({
  requireAdmin: (...args: unknown[]) => requireAdminMock(...args),
  requireSession: (...args: unknown[]) => requireSessionMock(...args),
}));

const findManyMock = vi.fn();
const countMock = vi.fn();
vi.mock("@/infra/prisma/tenantClient", () => ({
  tenantClient: () => ({ incidenteOperativo: { findMany: findManyMock, count: countMock } }),
}));

const crearMock = vi.fn();
vi.mock("@/infra/incidentes/servicio", () => ({
  crearIncidenteOperativo: (...args: unknown[]) => crearMock(...args),
}));

const SESION = { usuarioId: "u-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };
const BODY = {
  cadenaId: "cadena-1",
  referencia: "INC-1",
  titulo: "Corte de energia",
  ocurrioEn: "2026-11-30T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION });
  requireSessionMock.mockResolvedValue({ sesion: SESION });
  countMock.mockResolvedValue(0);
});

describe("POST /api/incidentes", () => {
  it("exige administrador antes de crear", async () => {
    const rechazo = new Response(null, { status: 403 });
    requireAdminMock.mockResolvedValue({ respuesta: rechazo });
    const { POST } = await import("../route");
    const respuesta = await POST(new Request("http://localhost/api/incidentes", { method: "POST" }));
    expect(respuesta).toBe(rechazo);
    expect(crearMock).not.toHaveBeenCalled();
  });

  it("deriva empresaId de la sesion", async () => {
    crearMock.mockResolvedValue({ ok: true, incidente: { id: "inc-1" } });
    const { POST } = await import("../route");
    const respuesta = await POST(
      new Request("http://localhost/api/incidentes", { method: "POST", body: JSON.stringify(BODY) }),
    );
    expect(respuesta.status).toBe(201);
    expect(crearMock).toHaveBeenCalledWith("empresa-1", BODY);
  });

  it("mapea referencia duplicada a conflicto", async () => {
    crearMock.mockRejectedValue({ code: "P2002" });
    const { POST } = await import("../route");
    const respuesta = await POST(
      new Request("http://localhost/api/incidentes", { method: "POST", body: JSON.stringify(BODY) }),
    );
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toEqual({ ok: false, error: "REFERENCIA_DUPLICADA" });
  });
});

describe("GET /api/incidentes", () => {
  it("exige sesion y cadenaId", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("http://localhost/api/incidentes"));
    expect(respuesta.status).toBe(400);
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("lista solo a traves del cliente tenant y la cadena solicitada", async () => {
    findManyMock.mockResolvedValue([{ id: "inc-1" }]);
    countMock.mockResolvedValue(1);
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("http://localhost/api/incidentes?cadenaId=cadena-1"));
    expect(respuesta.status).toBe(200);
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cadenaId: "cadena-1" }, skip: 0, take: 50 }),
    );
  });

  it("rechaza paginacion fuera de limites", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(new Request("http://localhost/api/incidentes?cadenaId=cadena-1&limit=201"));
    expect(respuesta.status).toBe(400);
    expect(findManyMock).not.toHaveBeenCalled();
  });
});
