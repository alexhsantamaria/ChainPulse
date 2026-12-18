// Pruebas -- ruta de confirmacion de Variabilidad de lead time.
// confirmarObservacionVariabilidadLeadTime() se mockea (ya tiene su
// propia cobertura exhaustiva en
// src/infra/kpis/variabilidadLeadTime/__tests__/persistir.test.ts) --
// mismo criterio que previsualizar/__tests__/route.test.ts. Lead time
// mismo no tiene un equivalente -- brecha observada en la auditoria
// 2026-11-28, cerrada aqui.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const confirmarMock = vi.fn();
vi.mock("@/infra/kpis/variabilidadLeadTime/persistir", () => ({
  confirmarObservacionVariabilidadLeadTime: (...args: unknown[]) => confirmarMock(...args),
}));

const registrarAuditoriaMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/infra/auditoria/registrarAuditoria", () => ({
  registrarAuditoria: (...args: unknown[]) => registrarAuditoriaMock(...args),
}));

const SESION_ADMIN = { usuarioId: "usuario-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };
const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/kpis/variabilidad-lead-time/observaciones/confirmar", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION_ADMIN });
});

describe("POST /confirmar -- autenticacion y permisos", () => {
  it("requireAdmin rechaza -- nunca llama a confirmarObservacionVariabilidadLeadTime", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({
      respuesta: NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 }),
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(403);
    expect(confirmarMock).not.toHaveBeenCalled();
  });
});

describe("POST /confirmar -- validacion de payload (identica a previsualizar)", () => {
  it("modo pegado sin `filas` -> DATOS_INVALIDOS 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "pegado", cadenaId: "c1", ...PERIODO }));
    expect(respuesta.status).toBe(400);
    expect(confirmarMock).not.toHaveBeenCalled();
  });
});

describe("POST /confirmar -- codigos de estado por tipo de error", () => {
  it("CADENA_INEXISTENTE -> 404", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "CADENA_INEXISTENTE" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(404);
  });

  it("DEFINICION_KPI_NO_DISPONIBLE -> 500", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(500);
  });

  it("DATOS_INVALIDOS -> 400", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "DATOS_INVALIDOS" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(400);
  });

  it("ok:true -> 200, devuelve observacionId", async () => {
    confirmarMock.mockResolvedValue({
      ok: true,
      resultado: {
        valor: 1.5,
        numerador: null,
        denominador: null,
        filasEvaluadas: 1,
        filasExcluidas: 0,
        cobertura: 1,
        advertencias: [],
        ruleVersion: "kpis-v1",
      },
      observacionId: "obs-1",
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(respuesta.status).toBe(200);
    const json = await respuesta.json();
    expect(json.observacionId).toBe("obs-1");

    // S8-05 -- auditoria transversal, extendida al resto del catalogo de KPI.
    expect(registrarAuditoriaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: "empresa-1",
        usuarioId: "usuario-1",
        accion: "OBSERVACION_KPI_CONFIRMADA",
        entidadTipo: "ObservacionKpi",
        entidadId: "obs-1",
        detalle: { kpi: "VARIABILIDAD_LEAD_TIME" },
      }),
    );
  });

  it("S8-05 -- un error nunca registra auditoria (solo se audita el exito)", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "CADENA_INEXISTENTE" });
    const { POST } = await import("../route");
    await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, valorDesviacionDias: 1.5 }));
    expect(registrarAuditoriaMock).not.toHaveBeenCalled();
  });
});
