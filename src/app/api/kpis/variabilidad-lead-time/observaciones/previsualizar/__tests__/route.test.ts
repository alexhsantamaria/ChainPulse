// Pruebas -- ruta de previsualizacion de Variabilidad de lead time.
// previsualizarObservacionVariabilidadLeadTime() es PURA (sin Prisma) --
// se mockea para mantener estas pruebas enfocadas en lo que les
// corresponde: autenticacion, parseo del payload, codigos de estado
// HTTP. Mismo patron que
// src/app/api/kpis/stockout/observaciones/previsualizar/__tests__/route.test.ts,
// adaptado (sin zona horaria -- Variabilidad no la necesita, mismo
// criterio que Lead time). Lead time mismo no tiene un equivalente --
// brecha observada en la auditoria 2026-11-28, cerrada aqui.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const previsualizarMock = vi.fn();
vi.mock("@/infra/kpis/variabilidadLeadTime/declarar", () => ({
  previsualizarObservacionVariabilidadLeadTime: (...args: unknown[]) => previsualizarMock(...args),
}));

const SESION_ADMIN = { usuarioId: "usuario-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };
const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/kpis/variabilidad-lead-time/observaciones/previsualizar", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION_ADMIN });
});

describe("POST /previsualizar -- autenticacion y permisos", () => {
  it("requireAdmin rechaza -- devuelve esa respuesta tal cual, nunca llama a previsualizarObservacionVariabilidadLeadTime", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({
      respuesta: NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 }),
    });

    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));

    expect(respuesta.status).toBe(403);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });
});

describe("POST /previsualizar -- validacion de payload", () => {
  it("payload no-JSON -> 400 CUERPO_INVALIDO", async () => {
    const { POST } = await import("../route");
    const request = new Request("http://localhost/api/kpis/variabilidad-lead-time/observaciones/previsualizar", {
      method: "POST",
      body: "no es json",
    });
    const respuesta = await POST(request);
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("CUERPO_INVALIDO");
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("modo desconocido -> DATOS_INVALIDOS 400, nunca llama a previsualizarObservacionVariabilidadLeadTime", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "csv", cadenaId: "c1", ...PERIODO }));
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("DATOS_INVALIDOS");
    expect(previsualizarMock).not.toHaveBeenCalled();
  });

  it("modo manual sin `valorDesviacionDias` numerico -> DATOS_INVALIDOS 400", async () => {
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
    const respuesta = await POST(construirRequest({ modo: "manual", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(400);
    expect(previsualizarMock).not.toHaveBeenCalled();
  });
});

describe("POST /previsualizar -- codigos de estado del resultado", () => {
  it("TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES -> 400", async () => {
    previsualizarMock.mockReturnValue({ ok: false, error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "pegado", cadenaId: "c1", ...PERIODO, filas: [] }));
    expect(respuesta.status).toBe(400);
  });

  it("DEMASIADAS_FILAS -> 400, incluye limite/recibidas", async () => {
    previsualizarMock.mockReturnValue({ ok: false, error: "DEMASIADAS_FILAS", limite: 2000, recibidas: 2001 });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "pegado", cadenaId: "c1", ...PERIODO, filas: [] }));
    expect(respuesta.status).toBe(400);
    const json = await respuesta.json();
    expect(json.limite).toBe(2000);
    expect(json.recibidas).toBe(2001);
  });

  it("DATOS_INVALIDOS (del motor) -> 400", async () => {
    previsualizarMock.mockReturnValue({ ok: false, error: "DATOS_INVALIDOS" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(400);
  });

  it("ok:true -> 200, devuelve resultado + filasInterpretadas", async () => {
    previsualizarMock.mockReturnValue({
      ok: true,
      resultado: {
        valor: null,
        numerador: null,
        denominador: null,
        filasEvaluadas: 1,
        filasExcluidas: 0,
        cobertura: 1,
        advertencias: ["Se necesitan al menos 2 observaciones comparables para calcular variabilidad; solo hay 1."],
        ruleVersion: "kpis-v1",
      },
      filasInterpretadas: [{ proceso: "Recepcion", inicio: "2026-11-01", fin: "2026-11-03" }],
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "pegado", cadenaId: "c1", ...PERIODO, filas: [] }));
    expect(respuesta.status).toBe(200);
    const json = await respuesta.json();
    expect(json.resultado.valor).toBeNull();
    expect(json.filasInterpretadas).toHaveLength(1);
  });
});
