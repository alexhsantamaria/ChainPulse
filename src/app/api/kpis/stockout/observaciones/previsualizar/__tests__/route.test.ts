// Pruebas -- ruta de previsualizacion de Stockout. A diferencia de OTIF
// (previsualizarObservacionOtif es pura, se deja correr de verdad),
// previsualizarObservacionStockoutConZona() TOCA Prisma (resuelve la zona
// horaria efectiva) -- ya tiene su propia cobertura exhaustiva en
// src/infra/kpis/stockout/__tests__/persistir.test.ts, asi que aca se
// mockea directamente para mantener estas pruebas enfocadas en lo que les
// corresponde: autenticacion, parseo del payload, codigos de estado HTTP.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const previsualizarMock = vi.fn();
vi.mock("@/infra/kpis/stockout/persistir", () => ({
  previsualizarObservacionStockoutConZona: (...args: unknown[]) => previsualizarMock(...args),
}));

const SESION_ADMIN = { usuarioId: "usuario-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };
const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/kpis/stockout/observaciones/previsualizar", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION_ADMIN });
});

describe("POST /previsualizar -- autenticacion y permisos", () => {
  it("requireAdmin rechaza -- devuelve esa respuesta tal cual, nunca llama a previsualizarObservacionStockoutConZona", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 }) });

    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));

    expect(respuesta.status).toBe(403);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });
});

describe("POST /previsualizar -- validacion de payload", () => {
  it("payload no-JSON -> 400 CUERPO_INVALIDO", async () => {
    const { POST } = await import("../route");
    const request = new Request("http://localhost/api/kpis/stockout/observaciones/previsualizar", { method: "POST", body: "no es json" });
    const respuesta = await POST(request);
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("CUERPO_INVALIDO");
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("modo desconocido -> DATOS_INVALIDOS 400, nunca llama a previsualizarObservacionStockoutConZona", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "csv", cadenaId: "c1", ...PERIODO }));
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("DATOS_INVALIDOS");
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("modo manual sin campo `fila` -> DATOS_INVALIDOS 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO }));
    expect(respuesta.status).toBe(400);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("modo pegado con `filas` que no es array -> DATOS_INVALIDOS 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "pegado", cadenaId: "c1", ...PERIODO, filas: "no-array" }));
    expect(respuesta.status).toBe(400);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("sin cadenaId -> DATOS_INVALIDOS 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(400);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });
});

describe("POST /previsualizar -- codigos de estado por tipo de error", () => {
  it("CADENA_INEXISTENTE -> 404", async () => {
    previsualizarMock.mockResolvedValue({ ok: false, error: "CADENA_INEXISTENTE" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(404);
  });

  it("DEFINICION_KPI_NO_DISPONIBLE -> 500", async () => {
    previsualizarMock.mockResolvedValue({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(500);
  });

  it("ZONA_HORARIA_NO_CONFIGURADA -> 400, nunca refleja ningun valor crudo en la respuesta", async () => {
    previsualizarMock.mockResolvedValue({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("ZONA_HORARIA_NO_CONFIGURADA");
  });

  it("DATOS_INVALIDOS (del motor) -> 400", async () => {
    previsualizarMock.mockResolvedValue({ ok: false, error: "DATOS_INVALIDOS" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(400);
  });

  it("ok:true -> 200, devuelve resultado + filasInterpretadas + zonaHorariaEfectiva", async () => {
    previsualizarMock.mockResolvedValue({
      ok: true,
      resultado: { valor: 0, numerador: 0, denominador: 1, filasEvaluadas: 1, filasExcluidas: 0, cobertura: 1, advertencias: [], ruleVersion: "kpis-v1" },
      filasInterpretadas: [{ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5, activo: true }],
      zonaHorariaEfectiva: "America/Bogota",
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(200);
    const json = await respuesta.json();
    expect(json.zonaHorariaEfectiva).toBe("America/Bogota");
    expect(json.filasInterpretadas).toHaveLength(1);
  });
});
