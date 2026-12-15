import { describe, expect, it } from "vitest";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../anonimizacion";
import { KPIS_AGREGADOS_RULE_VERSION, calcularAgregadoKpis, type RegistroObservacionKpi } from "../kpisAgregados";

function orgsParaKpi(n: number, kpiCodigo: string, valor: number, verificadas: number): RegistroObservacionKpi[] {
  return Array.from({ length: n }, (_, i) => ({
    orgAnonimaId: `org_${i}`,
    kpiCodigo,
    valor,
    verificado: i < verificadas,
  }));
}

describe("KPIS_AGREGADOS_RULE_VERSION -- caracterizacion", () => {
  it("version de regla es estable", () => {
    expect(KPIS_AGREGADOS_RULE_VERSION).toBe("investigacion-kpis-agregados-v1");
  });
});

describe("calcularAgregadoKpis -- fallar cerrado (k-anonimato) por codigo de KPI", () => {
  it("no publica el valor promedio ni la tasa de verificacion de un KPI con menos organizaciones que el umbral", () => {
    const entrada = orgsParaKpi(19, "OTIF", 0.9, 5);
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("OTIF")).toEqual({ publicable: false });
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: false });
    expect(resultado.totalObservacionesPorKpi.get("OTIF")).toBe(19);
  });

  it("publica ambas facetas de un KPI que alcanza el umbral por defecto (20 organizaciones)", () => {
    const entrada = orgsParaKpi(20, "OTIF", 0.9, 5);
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 0.9 });
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 5 / 20 });
  });

  it("evalua cada KPI de forma independiente -- uno puede publicarse y otro no", () => {
    const entrada = [...orgsParaKpi(20, "OTIF", 0.9, 10), ...orgsParaKpi(10, "FILL_RATE", 0.8, 2)];
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("OTIF")?.publicable).toBe(true);
    expect(resultado.valorPromedioPorKpi.get("FILL_RATE")?.publicable).toBe(false);
    expect(resultado.tasaVerificadoPorKpi.get("FILL_RATE")?.publicable).toBe(false);
  });

  it("respeta un umbral personalizado", () => {
    const entrada = orgsParaKpi(5, "OTIF", 1, 5);
    const resultado = calcularAgregadoKpis(entrada, 5);
    expect(resultado.valorPromedioPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 1 });
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 1 });
  });

  it("usa el umbral por defecto (20) cuando no se pasa explicitamente", () => {
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
    const entrada = orgsParaKpi(20, "OTIF", 0.5, 0);
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("OTIF")?.publicable).toBe(true);
  });

  it("una organizacion con varias observaciones del mismo KPI solo cuenta una vez para el umbral", () => {
    const entrada: RegistroObservacionKpi[] = [
      { orgAnonimaId: "org_unica", kpiCodigo: "OTIF", valor: 0.9, verificado: true },
      { orgAnonimaId: "org_unica", kpiCodigo: "OTIF", valor: 0.8, verificado: false },
    ];
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("OTIF")).toEqual({ publicable: false });
  });
});

describe("calcularAgregadoKpis -- calculo y conteos", () => {
  it("calcula correctamente el promedio de valor sobre el total de observaciones", () => {
    const entrada: RegistroObservacionKpi[] = [
      ...orgsParaKpi(10, "LEAD_TIME", 10, 0),
      ...orgsParaKpi(10, "LEAD_TIME", 20, 0).map((r, i) => ({ ...r, orgAnonimaId: `otro_${i}` })),
    ];
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.get("LEAD_TIME")).toEqual({ publicable: true, valor: 15 });
  });

  it("tasa de verificacion 0 cuando ninguna observacion esta verificada", () => {
    const entrada = orgsParaKpi(20, "OTIF", 0.9, 0);
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 0 });
  });

  it("tasa de verificacion 1 cuando todas las observaciones estan verificadas", () => {
    const entrada = orgsParaKpi(20, "OTIF", 0.9, 20);
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 1 });
  });

  it("con cero registros devuelve mapas vacios, sin lanzar", () => {
    const resultado = calcularAgregadoKpis([]);
    expect(resultado.valorPromedioPorKpi.size).toBe(0);
    expect(resultado.tasaVerificadoPorKpi.size).toBe(0);
    expect(resultado.totalObservacionesPorKpi.size).toBe(0);
  });

  it("agrupa correctamente varios KPIs distintos en el mismo lote de entrada", () => {
    const entrada = [
      ...orgsParaKpi(20, "OTIF", 0.9, 4),
      ...orgsParaKpi(25, "FILL_RATE", 0.8, 10),
      ...orgsParaKpi(30, "COBERTURA", 7, 0),
    ];
    const resultado = calcularAgregadoKpis(entrada);
    expect(resultado.valorPromedioPorKpi.size).toBe(3);
    expect(resultado.totalObservacionesPorKpi.get("OTIF")).toBe(20);
    expect(resultado.totalObservacionesPorKpi.get("FILL_RATE")).toBe(25);
    expect(resultado.totalObservacionesPorKpi.get("COBERTURA")).toBe(30);
    expect(resultado.tasaVerificadoPorKpi.get("FILL_RATE")).toEqual({ publicable: true, valor: 10 / 25 });
  });
});
