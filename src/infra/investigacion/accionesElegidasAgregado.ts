// Infraestructura -- Incremento 6 (Investigacion): agregado operativo I6-18
// (Accion elegida). Ver chainpulse/entrega-i6-18-acciones-elegidas-
// 2026-12-15.md para el detalle completo.
//
// Modulo SEPARADO de agregadosOperativos.ts por el mismo motivo que
// mapaConexionesAgregado.ts/kpisAgregadosInvestigacion.ts: "acciones_
// decision_kpi" SI tiene RLS real de Postgres (migracion
// 20261111090000_incremento4_pr3_acciones_decision_kpi) -- este archivo
// pasa SIEMPRE por la funcion SQL SECURITY DEFINER
// `obtener_acciones_decision_para_investigacion` (migracion
// 20261215190000_incremento6_i6_18_funcion_acciones_investigacion), mismo
// patron que las otras dos piezas de CUENTA_COMPLETA, nunca un segundo rol
// de base de datos.
//
// El filtro de consentimiento vigente vive DENTRO de la funcion SQL (no
// aqui) -- mismo consentimiento COMPARTIDO (PREFIJO_TEXTO_VERSION_
// CONSENTIMIENTO_CUENTA_COMPLETA, consentimientoCuentaCompleta.ts) que
// mapaConexionesAgregado.ts/kpisAgregadosInvestigacion.ts.
import {
  calcularPrevalenciaAccionesElegidas,
  type RegistroAccionElegida,
  type ResultadoPrevalenciaAccionesElegidas,
  type PrioridadAccion,
  type EstadoAccion,
} from "../../domain/investigacion/accionesElegidas";
import type { ResultadoEvaluacionSegmento } from "../../domain/investigacion/anonimizacion";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../domain/investigacion/anonimizacion";
import { calcularOrgAnonimaIdCuentaCompleta } from "./orgAnonimaId";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "./consentimientoCuentaCompleta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts/mapaConexionesAgregado.ts/kpisAgregadosInvestigacion.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxInvestigacion = any;

interface FilaAccionElegida {
  readonly empresaId: string;
  readonly prioridadOrigen: string;
  readonly estado: string;
}

/**
 * Unica lectura de "acciones_decision_kpi"/"consentimientos_cuenta" de
 * este archivo -- siempre via la funcion SQL SECURITY DEFINER. Nunca
 * devuelve descripcionAccion ni ningun otro campo de negocio -- ver la
 * propia funcion SQL.
 */
async function obtenerFilasAccionElegida(tx: TxInvestigacion): Promise<FilaAccionElegida[]> {
  return tx.$queryRaw`
    SELECT * FROM public.obtener_acciones_decision_para_investigacion(${PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA})
  `;
}

export async function calcularAgregadoAccionesElegidas(
  tx: TxInvestigacion,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoPrevalenciaAccionesElegidas> {
  const filas = await obtenerFilasAccionElegida(tx);
  const registros: RegistroAccionElegida[] = filas.map((f) => ({
    orgAnonimaId: calcularOrgAnonimaIdCuentaCompleta(f.empresaId),
    prioridadOrigen: f.prioridadOrigen as PrioridadAccion,
    estado: f.estado as EstadoAccion,
  }));
  return calcularPrevalenciaAccionesElegidas(registros, umbral);
}

// ============================================================
// Serializacion -- Map -> Record (JSONB) -- mismo patron que
// serializarPrevalenciaMapaConexiones/serializarAgregadoKpis.
// ============================================================

export interface ResultadoPrevalenciaAccionesElegidasSerializable {
  readonly ruleVersion: string;
  readonly prevalenciaPorPar: Record<string, ResultadoEvaluacionSegmento>;
}

export function serializarPrevalenciaAccionesElegidas(
  resultado: ResultadoPrevalenciaAccionesElegidas,
): ResultadoPrevalenciaAccionesElegidasSerializable {
  return {
    ruleVersion: resultado.ruleVersion,
    prevalenciaPorPar: Object.fromEntries(resultado.prevalenciaPorPar),
  };
}
