// Pruebas -- listarDefinicionesKpiPublicadas() (S11-10). prisma global
// mockeado (catalogo sin tenant).
import { describe, expect, it, vi, beforeEach } from "vitest";

const findManyMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: { definicionKpi: { findMany: (...args: unknown[]) => findManyMock(...args) } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  findManyMock.mockResolvedValue([]);
});

describe("listarDefinicionesKpiPublicadas", () => {
  it("filtra por estado PUBLICADA", async () => {
    const { listarDefinicionesKpiPublicadas } = await import("../definiciones");
    await listarDefinicionesKpiPublicadas();
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { estado: "PUBLICADA" } }),
    );
  });

  it("select nunca incluye curadorId ni reglasExclusion", async () => {
    const { listarDefinicionesKpiPublicadas } = await import("../definiciones");
    await listarDefinicionesKpiPublicadas();
    const llamada = findManyMock.mock.calls[0]![0] as { select: Record<string, unknown> };
    expect(llamada.select).not.toHaveProperty("curadorId");
    expect(llamada.select).not.toHaveProperty("reglasExclusion");
    expect(llamada.select).toMatchObject({
      id: true,
      codigo: true,
      numero: true,
      nombre: true,
      descripcion: true,
      formula: true,
      unidad: true,
      periodoDefecto: true,
      zonaHoraria: true,
      publicadaEn: true,
    });
  });

  it("ordena por codigo asc, numero desc (version mas reciente de cada KPI primero dentro de su codigo)", async () => {
    const { listarDefinicionesKpiPublicadas } = await import("../definiciones");
    await listarDefinicionesKpiPublicadas();
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ codigo: "asc" }, { numero: "desc" }] }),
    );
  });

  it("devuelve tal cual lo que Prisma resuelve", async () => {
    const fila = {
      id: "d1",
      codigo: "OTIF",
      numero: 1,
      nombre: "OTIF",
      descripcion: "x",
      formula: "y",
      unidad: "%",
      periodoDefecto: "mensual",
      zonaHoraria: "America/Lima",
      publicadaEn: new Date("2026-01-01T00:00:00.000Z"),
    };
    findManyMock.mockResolvedValue([fila]);
    const { listarDefinicionesKpiPublicadas } = await import("../definiciones");
    const resultado = await listarDefinicionesKpiPublicadas();
    expect(resultado).toEqual([fila]);
  });
});
