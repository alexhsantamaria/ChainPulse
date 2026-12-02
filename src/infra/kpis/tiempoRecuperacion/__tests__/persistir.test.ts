import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({ EstadoDato: { DECLARADO: "DECLARADO" } }));
vi.mock("@/infra/log", () => ({ logError: vi.fn() }));
const definicionFindFirst = vi.fn();
vi.mock("@/infra/prisma/client", () => ({ prisma: { definicionKpi: { findFirst: (...args: unknown[]) => definicionFindFirst(...args) } } }));
const cadenaFindUnique = vi.fn();
const incidenteFindMany = vi.fn();
const observacionUpsert = vi.fn();
const tenantClientMock = vi.fn((empresaId: string) => ({
  __empresaId: empresaId,
  cadena: { findUnique: (...args: unknown[]) => cadenaFindUnique(...args) },
  incidenteOperativo: { findMany: (...args: unknown[]) => incidenteFindMany(...args) },
  observacionKpi: { upsert: (...args: unknown[]) => observacionUpsert(...args) },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: (empresaId: string) => tenantClientMock(empresaId) }));

import { confirmarTiempoRecuperacion, previsualizarTiempoRecuperacion } from "../persistir";

const ENTRADA = { cadenaId: "cadena-1", periodoInicio: "2026-12-01", periodoFin: "2026-12-31" };

beforeEach(() => {
  vi.clearAllMocks();
  cadenaFindUnique.mockResolvedValue({ id: "cadena-1" });
  incidenteFindMany.mockResolvedValue([{ referencia: "INC-1", interrumpioEn: new Date("2026-12-02T10:00:00Z"), recuperadoEn: new Date("2026-12-02T12:00:00Z") }]);
  definicionFindFirst.mockResolvedValue({ id: "def-1" });
  observacionUpsert.mockResolvedValue({ id: "obs-1" });
});

describe("previsualizarTiempoRecuperacion", () => {
  it("selecciona por interrupcion dentro del periodo inclusivo", async () => {
    const resultado = await previsualizarTiempoRecuperacion(ENTRADA, "empresa-1");
    expect(resultado).toMatchObject({ ok: true, incidentesConsiderados: 1, resultado: { valor: 2 } });
    expect(incidenteFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { cadenaId: "cadena-1", interrumpioEn: { gte: new Date("2026-12-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") } },
    }));
  });

  it("no consulta incidentes de una cadena inexistente", async () => {
    cadenaFindUnique.mockResolvedValue(null);
    await expect(previsualizarTiempoRecuperacion(ENTRADA, "empresa-1")).resolves.toEqual({ ok: false, error: "CADENA_INEXISTENTE" });
    expect(incidenteFindMany).not.toHaveBeenCalled();
  });
});

describe("confirmarTiempoRecuperacion", () => {
  it("persiste idempotentemente el resultado calculado", async () => {
    await expect(confirmarTiempoRecuperacion(ENTRADA, "empresa-1")).resolves.toMatchObject({ ok: true, observacionId: "obs-1" });
    expect(definicionFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { codigo: "TIEMPO_RECUPERACION", estado: "PUBLICADA" } }));
    expect(observacionUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ empresaId: "empresa-1", cadenaId: "cadena-1", fuente: "incidentes", valor: 2, numerador: 2, denominador: 1 }),
    }));
  });

  it("no persiste si la definicion publicada no existe", async () => {
    definicionFindFirst.mockResolvedValue(null);
    await expect(confirmarTiempoRecuperacion(ENTRADA, "empresa-1")).resolves.toEqual({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
    expect(observacionUpsert).not.toHaveBeenCalled();
  });
});
