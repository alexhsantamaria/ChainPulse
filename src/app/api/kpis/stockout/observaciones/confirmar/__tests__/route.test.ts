// Pruebas -- ruta de confirmacion de Stockout. confirmarObservacionStockout()
// se mockea (ya tiene su propia cobertura exhaustiva en
// src/infra/kpis/stockout/__tests__/persistir.test.ts) -- mismo criterio
// que previsualizar/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const confirmarMock = vi.fn();
vi.mock("@/infra/kpis/stockout/persistir", () => ({
  confirmarObservacionStockout: (...args: unknown[]) => confirmarMock(...args),
}));

const registrarAuditoriaMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/infra/auditoria/registrarAuditoria", () => ({
  registrarAuditoria: (...args: unknown[]) => registrarAuditoriaMock(...args),
}));

const SESION_ADMIN = { usuarioId: "usuario-1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };
const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/kpis/stockout/observaciones/confirmar", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION_ADMIN });
});

describe("POST /confirmar -- autenticacion y permisos", () => {
  it("requireAdmin rechaza -- nunca llama a confirmarObservacionStockout", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 }) });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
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
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(404);
  });

  it("DEFINICION_KPI_NO_DISPONIBLE -> 500", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(500);
  });

  it("ZONA_HORARIA_NO_CONFIGURADA -> 400", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(400);
  });

  it("ok:true -> 200, devuelve observacionId + zonaHorariaEfectiva", async () => {
    confirmarMock.mockResolvedValue({
      ok: true,
      resultado: { valor: 0, numerador: 0, denominador: 1, filasEvaluadas: 1, filasExcluidas: 0, cobertura: 1, advertencias: [], ruleVersion: "kpis-v1" },
      observacionId: "obs-1",
      zonaHorariaEfectiva: "America/Lima",
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(respuesta.status).toBe(200);
    const json = await respuesta.json();
    expect(json.observacionId).toBe("obs-1");
    expect(json.zonaHorariaEfectiva).toBe("America/Lima");

    // S8-05 -- auditoria transversal, extendida al resto del catalogo de KPI.
    expect(registrarAuditoriaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: "empresa-1",
        usuarioId: "usuario-1",
        accion: "OBSERVACION_KPI_CONFIRMADA",
        entidadTipo: "ObservacionKpi",
        entidadId: "obs-1",
        detalle: { kpi: "STOCKOUT" },
      }),
    );
  });

  it("S8-05 -- un error nunca registra auditoria (solo se audita el exito)", async () => {
    confirmarMock.mockResolvedValue({ ok: false, error: "CADENA_INEXISTENTE" });
    const { POST } = await import("../route");
    await POST(construirRequest({ modo: "manual", cadenaId: "c1", ...PERIODO, fila: {} }));
    expect(registrarAuditoriaMock).not.toHaveBeenCalled();
  });
});
