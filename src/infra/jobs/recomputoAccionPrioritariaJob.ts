// Infraestructura -- S8-03: job de pg-boss que recomputa la fila
// AccionPrioritariaAgregada de una Cadena. responder/route.ts encola UNA
// vez por respuesta guardada (singletonKey=cadenaId: una respuesta nueva
// mientras otro recomputo de la MISMA cadena sigue pendiente se
// deduplica, nunca encola un segundo job -- el que corra leera el estado
// mas reciente de HallazgoCadena igual, asi que no hace falta un job por
// respuesta). Cola propia (nunca comparte lote de boss.fetch() con
// purga/importacion-csv/construccion-dataset/generacion-exportacion),
// mismo criterio ya documentado en purgaHuellaOrigenJob.ts.
//
// Payload {cadenaId, empresaId} -- igual patron que PayloadImportacionCsv
// (src/infra/kpis/cobertura/job.ts): el rol de runtime (chainpulse_app)
// nunca tiene BYPASSRLS, asi que todo acceso a datos dentro de este job
// usa tenantClient(empresaId) scoped a la empresa que vino en el job, no
// una consulta cross-tenant para "descubrir" a quien pertenece la
// cadena.
import type { PgBoss } from "pg-boss";
import { tenantClient } from "../prisma/tenantClient";
import { recomputarAccionPrioritariaAgregada } from "../cadena/agregados/accionPrioritariaAgregada";

export const COLA_RECOMPUTO_ACCION_PRIORITARIA = "recomputar-accion-prioritaria";

export interface PayloadRecomputoAccionPrioritaria {
  cadenaId: string;
  empresaId: string;
}

/**
 * Encola un recomputo, deduplicado por cadenaId (policy "exclusive" --
 * ver pgBossBootstrapComun.ts, COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE).
 * Mismos valores de retry que encolarImportacionCsv() (job.ts):
 * retryLimit=3, retryDelay=30s, retryBackoff=true -- un fallo transitorio
 * de Neon (cold-start) no debe perder el recomputo.
 */
export async function encolarRecomputoAccionPrioritaria(
  boss: PgBoss,
  payload: PayloadRecomputoAccionPrioritaria,
): Promise<string | null> {
  return boss.send(COLA_RECOMPUTO_ACCION_PRIORITARIA, payload, {
    singletonKey: payload.cadenaId,
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
  });
}

export interface ResultadoProcesarRecomputoAccionPrioritaria {
  procesados: number;
}

/**
 * Retira hasta `batchSize` jobs pendientes de la cola y los ejecuta uno
 * por uno, marcando cada uno complete()/fail() segun el resultado --
 * mismo patron boss.fetch() de ADR-0004 (nunca boss.work()) ya usado por
 * procesarPurgaHuellaOrigen().
 */
export async function procesarRecomputoAccionPrioritaria(
  boss: PgBoss,
  batchSize = 10,
): Promise<ResultadoProcesarRecomputoAccionPrioritaria> {
  const jobs = await boss.fetch<PayloadRecomputoAccionPrioritaria>(COLA_RECOMPUTO_ACCION_PRIORITARIA, { batchSize });
  if (!jobs || jobs.length === 0) {
    return { procesados: 0 };
  }

  for (const job of jobs) {
    try {
      const resultado = await recomputarAccionPrioritariaAgregada(
        tenantClient(job.data.empresaId),
        job.data.empresaId,
        job.data.cadenaId,
      );
      await boss.complete(COLA_RECOMPUTO_ACCION_PRIORITARIA, job.id, resultado);
    } catch (err) {
      await boss.fail(COLA_RECOMPUTO_ACCION_PRIORITARIA, job.id, {
        mensaje: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { procesados: jobs.length };
}
