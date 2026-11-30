// Unitarias (SIN Postgres real) -- confirmarObservacionVariabilidadLeadTime()
// (persistir.ts). Mockea tenantClient() y el cliente base de Prisma --
// mismo criterio que src/infra/kpis/stockout/__tests__/persistir.test.ts
// (Prisma Client generado en este Mac esta desactualizado, 403 contra
// binaries.prisma.sh -- limitacion de red ya documentada en todo el
// repositorio). Lead time mismo NO tiene un equivalente de este archivo
// -- brecha observada en la auditoria 2026-11-28 y cerrada aqui para
// Variabilidad siguiendo el patron mas completo de Stockout (ver
// reporte de entrega para la recomendacion de cerrarla tambien en Lead
// time, fuera de este alcance).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({
  EstadoDato: { DECLARADO: "DECLARADO", INFERIDO: "INFERIDO", VERIFICADO: "VERIFICADO" },
}));

vi.mock("@/infra/log", () => ({ logError: vi.fn() }));

const definicionKpiFindFirstMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: { definicionKpi: { findFirst: (...args: unknown[]) => definicionKpiFindFirstMock(...args) } },
}));

const cadenaFindUniqueMock = vi.fn();
const observacionKpiUpsertMock = vi.fn();
const tenantClientMock = vi.fn((empresaId: string) => ({
  __empresaId: empresaId,
  cadena: { findUnique: (...args: unknown[]) => cadenaFindUniqueMock(...args) },
  observacionKpi: { upsert: (...args: unknown[]) => observacionKpiUpsertMock(...args) },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: (empresaId: string) => tenantClientMock(empresaId) }));

import { confirmarObservacionVariabilidadLeadTime } from "../persistir";

const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };
const DEFINICION_KPI_ID = "def-variabilidad-1";

beforeEach(() => {
  vi.clearAllMocks();
  definicionKpiFindFirstMock.mockResolvedValue({ id: DEFINICION_KPI_ID });
  cadenaFindUniqueMock.mockResolvedValue({ id: "cadena-1" });
  observacionKpiUpsertMock.mockImplementation(async (args: { where: unknown }) => ({
    id: `obs-${JSON.stringify(args.where)}`,
  }));
});

describe("confirmarObservacionVariabilidadLeadTime -- CADENA_INEXISTENTE / DEFINICION_KPI_NO_DISPONIBLE", () => {
  it("cadena no encontrada para el tenant -> CADENA_INEXISTENTE, nunca busca DefinicionKpi", async () => {
    cadenaFindUniqueMock.mockResolvedValue(null);
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-inexistente", ...PERIODO, valorDesviacionDias: 1.5 },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "CADENA_INEXISTENTE" });
    expect(definicionKpiFindFirstMock).not.toHaveBeenCalled();
  });

  it("DefinicionKpi VARIABILIDAD_LEAD_TIME no publicada -> DEFINICION_KPI_NO_DISPONIBLE", async () => {
    definicionKpiFindFirstMock.mockResolvedValue(null);
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: 1.5 },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
  });

  it("busca DefinicionKpi por codigo VARIABILIDAD_LEAD_TIME, estado PUBLICADA", async () => {
    await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: 1.5 },
      { empresaId: "empresa-1" },
    );
    expect(definicionKpiFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { codigo: "VARIABILIDAD_LEAD_TIME", estado: "PUBLICADA" } }),
    );
  });
});

describe("confirmarObservacionVariabilidadLeadTime -- validacion previa (reutiliza previsualizar)", () => {
  it("valorDesviacionDias 0 -> SI persiste (CORREGIDO 2026-11-28: 'positivo' se interpreta como NO NEGATIVO, igual que Lead time -- dispersion nula es un resultado real, no un dato invalido)", async () => {
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: 0 },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("no deberia fallar");
    expect(resultado.resultado.valor).toBe(0);
    expect(cadenaFindUniqueMock).toHaveBeenCalled();
  });

  it("valorDesviacionDias negativo -> DATOS_INVALIDOS, nunca llega a tocar Prisma", async () => {
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: -1 },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "DATOS_INVALIDOS" });
    expect(cadenaFindUniqueMock).not.toHaveBeenCalled();
  });
});

describe("confirmarObservacionVariabilidadLeadTime -- persistencia", () => {
  it("el upsert incluye numerador/denominador NULL siempre, incluso en modo pegado con filas validas", async () => {
    const filas = [
      { proceso: "P1", inicio: "2026-11-01", fin: "2026-11-03" },
      { proceso: "P2", inicio: "2026-11-01", fin: "2026-11-05" },
    ];
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "pegado", cadenaId: "cadena-1", ...PERIODO, filas },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    const [args] = observacionKpiUpsertMock.mock.calls[0] as [
      { create: Record<string, unknown>; update: Record<string, unknown> },
    ];
    expect(args.create.numerador).toBeNull();
    expect(args.create.denominador).toBeNull();
    expect(args.update.numerador).toBeNull();
    expect(args.update.denominador).toBeNull();
  });

  it("where del upsert usa cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente -- misma clave de idempotencia que Lead time/OTIF/Stockout", async () => {
    await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: 1.5 },
      { empresaId: "empresa-1" },
    );
    const [args] = observacionKpiUpsertMock.mock.calls[0] as [
      { where: { cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: Record<string, unknown> } },
    ];
    const clave = args.where.cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente;
    expect(clave.cadenaId).toBe("cadena-1");
    expect(clave.definicionKpiId).toBe(DEFINICION_KPI_ID);
    expect(clave.fuente).toBe("manual");
  });

  it("modo pegado con menos de 2 filas evaluables -> SI persiste (valor=null), NUNCA rechaza (decision de Alex 2026-11-28)", async () => {
    const filas = [{ proceso: "P1", inicio: "2026-11-01", fin: "2026-11-03" }];
    const resultado = await confirmarObservacionVariabilidadLeadTime(
      { modo: "pegado", cadenaId: "cadena-1", ...PERIODO, filas },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.valor).toBeNull();
    expect(observacionKpiUpsertMock).toHaveBeenCalledTimes(1);
    const [args] = observacionKpiUpsertMock.mock.calls[0] as [{ create: Record<string, unknown> }];
    expect(args.create.valor).toBeNull();
  });

  it("aislamiento de tenant -- usa tenantClient(empresaId DE LA SESION)", async () => {
    await confirmarObservacionVariabilidadLeadTime(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, valorDesviacionDias: 1.5 },
      { empresaId: "empresa-aislada-7" },
    );
    expect(tenantClientMock).toHaveBeenCalledWith("empresa-aislada-7");
  });
});
