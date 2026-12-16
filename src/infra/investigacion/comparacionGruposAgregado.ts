// Infraestructura -- Incremento 6 (Investigacion): agregado operativo
// I6-14/I6-23 (comparacion por grupo, MVP-DEFINITIVO.md §14.2/§14.3).
// Ver chainpulse/entrega-i6-14-i6-23-comparacion-grupos-2026-12-15.md.
//
// Modulo SEPARADO de agregadosOperativos.ts/mapaConexionesAgregado.ts a
// proposito, mismo criterio de modularidad que esos dos: este archivo
// lee UNICAMENTE datasetContribution (misma tabla y mismas columnas no
// identificables que generacionExportacion.ts -- nunca una fila cruda
// de DatasetContribution sale de aqui, solo entra a
// calcularComparacionPorGrupos, que ya aplica el umbral de k-anonimato
// por grupo). A diferencia de mapaConexionesAgregado.ts, DatasetContribution
// no tiene RLS real de Postgres (es "tenant nulo" como
// evaluaciones_expres_v2 -- ver agregadosOperativos.ts) y YA se lee
// directo con Prisma en generacionExportacion.ts, asi que esta lectura
// tampoco necesita una funcion SQL SECURITY DEFINER.
//
// Arquitectura (ver cabecera de comparacionGrupos.ts): se calcula UNA
// SOLA VEZ, dentro del job de construccion (construccionDataset.ts,
// evaluarCeldasYDecidirPublicacion), scoped al datasetVersionId que ese
// job ya tiene en curso -- nunca recalculado por request del
// investigador.
import {
  calcularComparacionPorGrupos,
  type RegistroComparacionGrupos,
  type ResultadoComparacionGrupos,
} from "../../domain/investigacion/comparacionGrupos";
import type { ResultadoEvaluacionSegmento } from "../../domain/investigacion/anonimizacion";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../domain/investigacion/anonimizacion";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts/agregadosOperativos.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxInvestigacion = any;

async function obtenerContribucionesVersionParaComparacionGrupos(
  tx: TxInvestigacion,
  datasetVersionId: string,
): Promise<RegistroComparacionGrupos[]> {
  return tx.datasetContribution.findMany({
    where: { datasetVersionId },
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
}

export async function calcularAgregadoComparacionGrupos(
  tx: TxInvestigacion,
  datasetVersionId: string,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoComparacionGrupos> {
  const registros = await obtenerContribucionesVersionParaComparacionGrupos(tx, datasetVersionId);
  return calcularComparacionPorGrupos(registros, umbral);
}

// ============================================================
// Serializacion -- ResultadoComparacionGrupos usa Map/ReadonlyMap (dos
// niveles: por dimension, y dentro de cada dimension por valor), que
// JSON.stringify() no preserva (se persiste en ManifiestoConstruccion,
// columna JSONB). Mismo patron que serializarPrevalenciaMapaConexiones
// (mapaConexionesAgregado.ts), aplicado en los dos niveles.
// ============================================================

export interface ResultadoComparacionGruposSerializable {
  readonly ruleVersion: string;
  readonly porDimension: Record<string, Record<string, ResultadoEvaluacionSegmento>>;
}

export function serializarComparacionPorGrupos(
  resultado: ResultadoComparacionGrupos,
): ResultadoComparacionGruposSerializable {
  const porDimension: Record<string, Record<string, ResultadoEvaluacionSegmento>> = {};
  for (const [dimension, prevalenciaPorValor] of resultado.porDimension) {
    porDimension[dimension] = Object.fromEntries(prevalenciaPorValor);
  }
  return { ruleVersion: resultado.ruleVersion, porDimension };
}
