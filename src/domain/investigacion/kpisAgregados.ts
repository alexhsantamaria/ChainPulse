// Incremento 6 -- Investigacion, dato investigable I6-16 (MVP-DEFINITIVO.md
// Seccion 14.2, "KPIs agregados y calidad"). Dominio PURO: sin Prisma, sin
// Next, sin I/O -- mismo patron de anonimizacion.ts/tasaNoSe.ts.
//
// Interpretacion (Alex, 2026-12-15 -- el literal de requirements.md no da
// mas detalle que esas 4 palabras): "KPIs" = el valor de cada
// ObservacionKpi del producto principal (Incremento 4 -- OTIF, Fill Rate,
// Cobertura, etc., identificado por DefinicionKpi.codigo, catalogo
// estable, nunca el id de fila que cambia entre versiones); "calidad" =
// EstadoDato (DECLARADO/INFERIDO/VERIFICADO), de donde vino cada dato.
// Ambas facetas evaluadas de forma INDEPENDIENTE por codigo de KPI contra
// el umbral de k-anonimato (mismo criterio "fallar cerrado" que
// tasaNoSe.ts/mapaConexiones.ts): un KPI con pocas organizaciones no
// publica ni su valor promedio ni su tasa de verificacion, aunque otro
// KPI del mismo corte si alcance el umbral.
import { contarOrganizacionesUnicas, UMBRAL_K_ANONIMATO_DEFAULT, type UnidadAnonimizable } from "./anonimizacion";

export const KPIS_AGREGADOS_RULE_VERSION = "investigacion-kpis-agregados-v1" as const;

export interface RegistroObservacionKpi extends UnidadAnonimizable {
  /** Codigo estable del KPI ("OTIF", "FILL_RATE", etc. -- ver
   * DefinicionKpi.codigo), nunca el id de fila (que cambia entre
   * versiones del catalogo). */
  readonly kpiCodigo: string;
  /** ObservacionKpi.valor -- SIEMPRE un numero finito aqui: filtrar los
   * valores null/NaN es responsabilidad de la capa de infraestructura
   * que llama a esta funcion (este archivo nunca descarta filas
   * silenciosamente por su cuenta). */
  readonly valor: number;
  /** true solo si ObservacionKpi.estado === "VERIFICADO" -- el nivel mas
   * alto de calidad del dato (vs. DECLARADO/INFERIDO). */
  readonly verificado: boolean;
}

export type MetricaAgregada =
  | { readonly publicable: true; readonly valor: number }
  | { readonly publicable: false };

export interface ResultadoKpisAgregados {
  readonly ruleVersion: typeof KPIS_AGREGADOS_RULE_VERSION;
  /** Promedio de ObservacionKpi.valor por codigo de KPI -- evaluado de
   * forma independiente contra el umbral. */
  readonly valorPromedioPorKpi: ReadonlyMap<string, MetricaAgregada>;
  /** Proporcion de observaciones con estado=VERIFICADO por codigo de KPI
   * (la faceta "calidad" del literal) -- mismo umbral, evaluado de forma
   * independiente del valor promedio (un KPI puede alcanzar el umbral
   * para uno y no para el otro si sus conjuntos de organizaciones
   * contribuyentes difieren -- en la practica son el mismo conjunto, pero
   * esta funcion nunca lo asume). */
  readonly tasaVerificadoPorKpi: ReadonlyMap<string, MetricaAgregada>;
  readonly totalObservacionesPorKpi: ReadonlyMap<string, number>;
}

/**
 * Calcula, por cada codigo de KPI presente en `registros`, el valor
 * promedio y la tasa de verificacion -- publicables solo si alcanzan
 * `umbral` organizaciones unicas. `registros` debe venir YA filtrado por
 * consentimiento vigente de INVESTIGACION (mismo criterio que
 * calcularTasaNoSe: el filtro de consentimiento es responsabilidad de la
 * capa de infraestructura que llama a esta funcion). Determinista: mismo
 * input, mismo resultado.
 */
export function calcularAgregadoKpis(
  registros: readonly RegistroObservacionKpi[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoKpisAgregados {
  const porKpi = new Map<string, RegistroObservacionKpi[]>();
  for (const registro of registros) {
    const lista = porKpi.get(registro.kpiCodigo);
    if (lista) lista.push(registro);
    else porKpi.set(registro.kpiCodigo, [registro]);
  }

  const valorPromedioPorKpi = new Map<string, MetricaAgregada>();
  const tasaVerificadoPorKpi = new Map<string, MetricaAgregada>();
  const totalObservacionesPorKpi = new Map<string, number>();

  for (const [kpiCodigo, observaciones] of porKpi) {
    totalObservacionesPorKpi.set(kpiCodigo, observaciones.length);
    const orgsUnicas = contarOrganizacionesUnicas(observaciones);
    if (orgsUnicas < umbral) {
      valorPromedioPorKpi.set(kpiCodigo, { publicable: false });
      tasaVerificadoPorKpi.set(kpiCodigo, { publicable: false });
      continue;
    }
    const sumaValores = observaciones.reduce((acc, o) => acc + o.valor, 0);
    valorPromedioPorKpi.set(kpiCodigo, { publicable: true, valor: sumaValores / observaciones.length });
    const totalVerificadas = observaciones.filter((o) => o.verificado).length;
    tasaVerificadoPorKpi.set(kpiCodigo, { publicable: true, valor: totalVerificadas / observaciones.length });
  }

  return { ruleVersion: KPIS_AGREGADOS_RULE_VERSION, valorPromedioPorKpi, tasaVerificadoPorKpi, totalObservacionesPorKpi };
}
