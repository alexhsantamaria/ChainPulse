// Pruebas -- calcularAgregadoComparacionGrupos()/serializarComparacionPorGrupos()
// (Incremento 6, I6-14/I6-23).
import { describe, expect, it, vi } from "vitest";
import { calcularAgregadoComparacionGrupos, serializarComparacionPorGrupos } from "../comparacionGruposAgregado";

function filaContribucion(orgId: string, overrides: Record<string, unknown> = {}) {
  return {
    pais: "PE",
    sector: "Manufactura",
    rangoTamano: "PEQUENA",
    rolParticipante: "PROVEEDOR",
    tecnologia: "sap_erp",
    periodo: "2026-T4",
    orgAnonimaId: orgId,
    ...overrides,
  };
}

describe("calcularAgregadoComparacionGrupos", () => {
  it("lee UNICAMENTE las columnas no identificables de datasetContribution, acotado por datasetVersionId", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const tx = { datasetContribution: { findMany } };

    await calcularAgregadoComparacionGrupos(tx, "version-1", 20);

    expect(findMany).toHaveBeenCalledWith({
      where: { datasetVersionId: "version-1" },
      select: {
        pais: true,
        sector: true,
        rangoTamano: true,
        rolParticipante: true,
        tecnologia: true,
        periodo: true,
        orgAnonimaId: true,
      },
    });
  });

  it("delega en el dominio puro -- 20 organizaciones con el mismo rol se publican", async () => {
    const filas = Array.from({ length: 20 }, (_, i) => filaContribucion(`org-${i}`));
    const tx = { datasetContribution: { findMany: vi.fn().mockResolvedValue(filas) } };

    const resultado = await calcularAgregadoComparacionGrupos(tx, "version-1", 20);

    expect(resultado.porDimension.get("rolParticipante")!.get("PROVEEDOR")).toEqual({
      publicable: true,
      totalOrganizaciones: 20,
      totalContribuciones: 20,
    });
  });

  it("umbral por defecto (20) si no se pasa explicito", async () => {
    const filas = Array.from({ length: 20 }, (_, i) => filaContribucion(`org-${i}`));
    const tx = { datasetContribution: { findMany: vi.fn().mockResolvedValue(filas) } };

    const resultado = await calcularAgregadoComparacionGrupos(tx, "version-1");

    expect(resultado.porDimension.get("pais")!.get("PE")).toMatchObject({ publicable: true });
  });
});

describe("serializarComparacionPorGrupos", () => {
  it("convierte los dos niveles de Map a Record (JSON-seguro, nunca un Map crudo)", async () => {
    const filas = Array.from({ length: 20 }, (_, i) => filaContribucion(`org-${i}`));
    const tx = { datasetContribution: { findMany: vi.fn().mockResolvedValue(filas) } };
    const resultado = await calcularAgregadoComparacionGrupos(tx, "version-1", 20);

    const serializado = serializarComparacionPorGrupos(resultado);

    // Si porDimension (o alguno de sus valores) siguiera siendo un Map,
    // JSON.stringify lo habria vaciado a "{}" -- esta asercion falla en
    // ese caso.
    expect(JSON.parse(JSON.stringify(serializado)).porDimension.rolParticipante.PROVEEDOR).toEqual({
      publicable: true,
      totalOrganizaciones: 20,
      totalContribuciones: 20,
    });
    expect(serializado.ruleVersion).toBe("investigacion-comparacion-grupos-v1");
  });
});
