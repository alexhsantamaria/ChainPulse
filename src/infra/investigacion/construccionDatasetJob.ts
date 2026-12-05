// Infraestructura — job de pg-boss que construye/recomputa una
// DatasetVersion (Incremento 6, PR3). Patron fetch/complete/fail, nunca
// boss.work() (ADR-0004, mismo criterio que purgaHuellaOrigenJob.ts y
// src/infra/kpis/cobertura/job.ts).
//
// Reclamo seguro de "dos workers, misma version" en DOS capas, defensa en
// profundidad (mismo criterio que Cobertura: singletonKey + retry-safety
// a nivel de datos):
//  1. singletonKey=datasetVersionId en boss.send() -- pg-boss nunca deja
//     dos jobs ACTIVOS con la misma key en la cola al mismo tiempo.
//  2. reclamarDatasetVersion() (construccionDataset.ts) -- SELECT ... FOR
//     UPDATE + arrendamiento con TTL dentro de la transaccion de Postgres,
//     protege incluso si algo invocara la funcion de construccion por
//     fuera de pg-boss (p.ej. un script manual, o una prueba).
import type { PgBoss } from "pg-boss";
import { prisma } from "../prisma/client";
import { logError } from "../log";
import {
  construirODecidirPublicacion,
  crearDatasetVersionBorrador,
  type ResultadoConstruccion,
} from "./construccionDataset";

export const COLA_CONSTRUCCION_DATASET = "construir-dataset-version";

export interface PayloadConstruccionDataset {
  readonly datasetVersionId: string;
}

/**
 * Encola la construccion/continuacion de una DatasetVersion ya creada
 * (BORRADOR). singletonKey=datasetVersionId: misma proteccion que
 * singletonKey=importId en encolarImportacionCsv() -- un segundo intento
 * de encolar la MISMA version mientras la primera sigue activa no crea un
 * job paralelo.
 */
export async function encolarConstruccionDataset(
  boss: PgBoss,
  payload: PayloadConstruccionDataset,
): Promise<string | null> {
  return boss.send(COLA_CONSTRUCCION_DATASET, payload, {
    singletonKey: payload.datasetVersionId,
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
  });
}

/**
 * Crea una DatasetVersion BORRADOR nueva (recomputacion completa, numero
 * incremental) y la encola de inmediato -- "construccion y recomputacion"
 * son el MISMO mecanismo (construirODecidirPublicacion siempre retoma
 * desde el checkpoint de la version que se le pasa); una recomputacion es
 * simplemente empezar con una version NUEVA, sin checkpoint todavia, en
 * vez de continuar una ya existente.
 */
export async function iniciarRecomputacionDataset(boss: PgBoss): Promise<PayloadConstruccionDataset> {
  const version = await prisma.$transaction((tx: unknown) => crearDatasetVersionBorrador(tx));
  await encolarConstruccionDataset(boss, { datasetVersionId: version.id });
  return { datasetVersionId: version.id };
}

export interface ResultadoProcesarConstruccion {
  procesados: number;
}

/**
 * Retira hasta `batchSize` jobs pendientes y ejecuta
 * construirODecidirPublicacion() para cada uno. Un resultado
 * `{ completo: false }` (se agoto el presupuesto de lotes de ESTA
 * invocacion) se marca complete() igual -- no es un fallo, es progreso
 * parcial esperado (ADR-0004: el cron/disparo siguiente continua solo).
 * Un resultado `{ ok: false }` (no se pudo reclamar: ya publicada,
 * retirada, o reclamada por otro worker) tambien se marca complete() --
 * tampoco es un error del job, es un no-op legitimo.
 */
export async function procesarConstruccionDataset(
  boss: PgBoss,
  batchSize = 5,
): Promise<ResultadoProcesarConstruccion> {
  const jobs = await boss.fetch<PayloadConstruccionDataset>(COLA_CONSTRUCCION_DATASET, { batchSize });
  if (!jobs || jobs.length === 0) {
    return { procesados: 0 };
  }

  for (const job of jobs) {
    try {
      const resultado: ResultadoConstruccion = await construirODecidirPublicacion(
        prisma,
        job.data.datasetVersionId,
        job.id,
      );
      await boss.complete(COLA_CONSTRUCCION_DATASET, job.id, resultado);
    } catch (err) {
      logError("infra/investigacion/construccionDatasetJob", err);
      await boss.fail(COLA_CONSTRUCCION_DATASET, job.id, {
        mensaje: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { procesados: jobs.length };
}
