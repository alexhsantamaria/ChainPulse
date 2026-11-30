// Pruebas -- ruta de listado de observaciones Variabilidad de lead
// time (RF-K6). Mismo patron que
// src/app/api/kpis/stockout/observaciones/__tests__/route.test.ts.
// Lead time mismo no tiene un equivalente -- brecha observada en la
// auditoria 2026-11-28, cerrada aqui (ver reporte de entrega).
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireSessionMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireSession: (...args: unknown[]) => requireSessionMock(...args) }));

const findManyMock = vi.fn();
const countMock = vi.fn();
const tenantClientMock = vi.fn(() => ({
  observacionKpi: {
    findMany: (...args: unknown[]) => findManyMock(...args),
    count: (...args: unknown[]) => countMock(...args),
  },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: tenantClientMock }));

const SESION_RESPONSABLE = { usuarioId: "u1", empresaId: "empresa-1", rol: "RESPONSABLE", email: "a@b.com" };

function construirRequest(query: string): Request {
  return new Request(`http://localhost/api/kpis/variabilidad-lead-time/observaciones${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  requireSessionMock.mockResolvedValue({ sesion: SESION_RESPONSABLE });
  findManyMock.mockResolvedValue([]);
  countMock.mockResolvedValue(0);
});

describe("GET /observaciones -- RF-K6", () => {
  it("cualquier rol con sesion valida puede listar (no exige ADMINISTRADOR)", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest("?cadenaId=c1"));
    expect(respuesta.status).toBe(200);
  });

  it("sin cadenaId -> DATOS_INVALIDOS 400, nunca consulta Prisma", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest(""));
    expect(respuesta.status).toBe(400);
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("usa tenantClient(empresaId DE LA SESION) -- aislamiento de tenant", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest("?cadenaId=c1"));
    expect(tenantClientMock).toHaveBeenCalledWith("empresa-1");
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ cadenaId: "c1", definicionKpi: { codigo: "VARIABILIDAD_LEAD_TIME" } }),
      }),
    );
  });

  it("requireSession rechaza -> devuelve esa respuesta, nunca consulta Prisma", async () => {
    const { NextResponse } = await import("next/server");
    requireSessionMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_SESION" }, { status: 401 }) });
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest("?cadenaId=c1"));
    expect(respuesta.status).toBe(401);
    expect(findManyMock).not.toHaveBeenCalled();
  });
});

describe("GET /observaciones -- paginacion", () => {
  it("?limit por encima del maximo (200) -> DATOS_INVALIDOS 400", async () => {
    const { GET } = await import("../route");
    const respuesta = await GET(construirRequest("?cadenaId=c1&limit=201"));
    expect(respuesta.status).toBe(400);
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("orden deterministico -- periodoInicio desc, createdAt desc, id desc", async () => {
    const { GET } = await import("../route");
    await GET(construirRequest("?cadenaId=c1"));
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ periodoInicio: "desc" }, { createdAt: "desc" }, { id: "desc" }] }),
    );
  });
});
