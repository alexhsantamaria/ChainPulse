// Pruebas -- GET /api/cadenas/[id]/comparacion (S11-09 de la matriz v12,
// RF38/RF39). Mismo patron de mocks que el resto de
// api/cadenas/[id]/*/route.test.ts y api/kpis/*/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireSessionMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireSession: (...args: unknown[]) => requireSessionMock(...args) }));

const cadenaFindUniqueMock = vi.fn();
const hallazgoFindManyMock = vi.fn();
const tenantClientMock = vi.fn(() => ({
  cadena: { findUnique: (...args: unknown[]) => cadenaFindUniqueMock(...args) },
  hallazgoCadena: { findMany: (...args: unknown[]) => hallazgoFindManyMock(...args) },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: tenantClientMock }));

const SESION = { usuarioId: "u1", empresaId: "empresa-1", rol: "RESPONSABLE", email: "a@b.com" };

function construirRequest(id = "cadena-1", query = ""): Request {
  return new Request(`http://localhost/api/cadenas/${id}/comparacion${query}`);
}

function contexto(id = "cadena-1") {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireSessionMock.mockResolvedValue({ sesion: SESION });
  cadenaFindUniqueMock.mockResolvedValue({ id: "cadena-1" });
  hallazgoFindManyMock.mockResolvedValue([]);
});

describe("GET /comparacion -- autorizacion", () => {
  it("sin sesion -> 401, nunca toca Prisma", async () => {
    const { NextResponse } = await import("next/server");
    requireSessionMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_SESION" }, { status: 401 }) });
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest(), contexto());
    expect(respuesta.status).toBe(401);
    expect(hallazgoFindManyMock).not.toHaveBeenCalled();
  });

  it("cualquier rol con sesion valida puede leer (RF38/39 no distingue rol para lectura)", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest(), contexto());
    expect(respuesta.status).toBe(200);
  });

  it("usa tenantClient(empresaId DE LA SESION) -- aislamiento de tenant", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest(), contexto());
    expect(tenantClientMock).toHaveBeenCalledWith("empresa-1");
  });

  it("cadena de otro tenant (findUnique null) -> CADENA_INEXISTENTE 404, nunca lee hallazgos", async () => {
    cadenaFindUniqueMock.mockResolvedValue(null);
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest(), contexto());
    expect(respuesta.status).toBe(404);
    expect((await respuesta.json()).error).toBe("CADENA_INEXISTENTE");
    expect(hallazgoFindManyMock).not.toHaveBeenCalled();
  });
});

describe("GET /comparacion -- forma de la consulta", () => {
  it("sin conexionId -> where solo por cadenaId", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest(), contexto());
    expect(hallazgoFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cadenaId: "cadena-1" } }),
    );
  });

  it("con ?conexionId= -> where acota tambien por conexionCadenaId", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest("cadena-1", "?conexionId=conexion-1"), contexto());
    expect(hallazgoFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cadenaId: "cadena-1", conexionCadenaId: "conexion-1" } }),
    );
  });

  it("select nunca incluye empresaId", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest(), contexto());
    const llamada = hallazgoFindManyMock.mock.calls[0]![0] as { select: Record<string, unknown> };
    expect(llamada.select).not.toHaveProperty("empresaId");
    expect(llamada.select).toMatchObject({
      id: true,
      cadenaId: true,
      conexionCadenaId: true,
      dimension: true,
      resultado: true,
      contextoSnapshot: true,
      createdAt: true,
    });
  });

  it("respuesta exitosa devuelve los hallazgos tal como vienen de Prisma", async () => {
    const fila = {
      id: "h1",
      cadenaId: "cadena-1",
      conexionCadenaId: null,
      dimension: "NODO_CRITICO",
      resultado: "DIFERENCIA",
      contextoSnapshot: { valoresDistintos: ["n1", "n2"], conteos: { n1: 2, n2: 1 }, totalRespuestas: 3 },
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
    };
    hallazgoFindManyMock.mockResolvedValue([fila]);
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest(), contexto());
    const cuerpo = await respuesta.json();
    expect(cuerpo).toEqual({
      ok: true,
      hallazgos: [{ ...fila, createdAt: fila.createdAt.toISOString() }],
    });
  });
});
