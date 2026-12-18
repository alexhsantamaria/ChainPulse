// Incremento 6 -- Investigacion, dato investigable I6-18 (MVP-DEFINITIVO.md
// Seccion 14.2, "Accion elegida"). Dominio PURO: sin Prisma, sin Next, sin
// I/O -- mismo patron de anonimizacion.ts/mapaConexiones.ts.
//
// Interpretacion (Alex, 2026-12-15 -- el literal no da mas detalle): por
// cada par (prioridadOrigen, estado) de AccionDecisionKpi, cuenta cuantas
// organizaciones distintas tienen al menos una accion con esa
// combinacion -- mismo patron de conteo categorico que mapaConexiones.ts
// (Opcion A de I6-15), evaluado de forma INDEPENDIENTE por par contra el
// umbral de k-anonimato. Nunca "descripcionAccion" (texto libre escrito
// por una persona, mismo criterio que "contextoLibre" de Q5 en
// tasaNoSe.ts/construccionDataset.ts -- jamas se lee para Investigacion).
import {
  agruparPorClave,
  evaluarGruposPorUmbral,
  UMBRAL_K_ANONIMATO_DEFAULT,
  type ResultadoEvaluacionSegmento,
  type UnidadAnonimizable,
} from "./anonimizacion";

export const ACCIONES_ELEGIDAS_RULE_VERSION = "investigacion-acciones-elegidas-v1" as const;

// Valores de los enums PrioridadRecomendacionKpi/EstadoAccionKpi
// (prisma/schema.prisma) repetidos aqui como union de strings, no
// importados de "@prisma/client" -- mismo criterio que TipoNodoMapa en
// mapaConexiones.ts.
export type PrioridadAccion = "ALTA" | "MEDIA" | "BAJA";
export type EstadoAccion = "PENDIENTE" | "EN_PROGRESO" | "COMPLETADA" | "DESCARTADA";

const SEPARADOR_PAR = "->";

export function construirClaveParAccion(prioridadOrigen: PrioridadAccion, estado: EstadoAccion): string {
  return `${prioridadOrigen}${SEPARADOR_PAR}${estado}`;
}

export interface RegistroAccionElegida extends UnidadAnonimizable {
  /** Un registro = "esta organizacion tiene al menos una AccionDecisionKpi
   * con esta combinacion (prioridadOrigen, estado)" -- la capa de
   * infraestructura DEBE deduplicar por (orgAnonimaId, prioridadOrigen,
   * estado) antes de pasar los registros aqui (la propia funcion SQL ya
   * lo hace con SELECT DISTINCT), para que una organizacion con varias
   * acciones de la misma combinacion nunca cuente mas de una vez. */
  readonly prioridadOrigen: PrioridadAccion;
  readonly estado: EstadoAccion;
}

export interface ResultadoPrevalenciaAccionesElegidas {
  readonly ruleVersion: typeof ACCIONES_ELEGIDAS_RULE_VERSION;
  /** Clave = construirClaveParAccion(prioridadOrigen, estado). Cada par
   * evaluado de forma independiente -- ver cabecera de archivo. */
  readonly prevalenciaPorPar: ReadonlyMap<string, ResultadoEvaluacionSegmento>;
}

/**
 * Calcula, por cada par (prioridadOrigen, estado) presente en
 * `registros`, cuantas organizaciones distintas tienen al menos una
 * accion con ese par -- publicable solo si alcanza `umbral`. Determinista:
 * mismo input, mismo resultado.
 */
export function calcularPrevalenciaAccionesElegidas(
  registros: readonly RegistroAccionElegida[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoPrevalenciaAccionesElegidas {
  const prevalenciaPorPar = evaluarGruposPorUmbral(
    registros,
    (registro) => construirClaveParAccion(registro.prioridadOrigen, registro.estado),
    umbral,
  );
  return { ruleVersion: ACCIONES_ELEGIDAS_RULE_VERSION, prevalenciaPorPar };
}

// La serializacion (Map -> Record) vive en la capa de infraestructura
// (src/infra/investigacion/accionesElegidasAgregado.ts), nunca aqui --
// mismo criterio que mapaConexiones.ts.

export { agruparPorClave };
