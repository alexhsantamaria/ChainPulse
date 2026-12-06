// Infraestructura -- Incremento 6 (Investigacion), PR7: job de pg-boss
// que genera el archivo de exportacion de una SolicitudExportacion
// Investigador ya creada (PR6) y lo sube a R2 bajo el prefijo privado
// research/exports/ (almacenamientoExportacion.ts). Patron fetch/
// complete/fail, nunca boss.work() (ADR-0004, mismo criterio que
// purgaHuellaOrigenJob.ts y construccionDatasetJob.ts).
//
// Este archivo es SOLO el wrapper delgado de pg-boss (encolar +
// fetch/complete/fail) -- la orquestacion de generacion/subida/
// transiciones de estado vive en generacionExportacion.ts, separada con
// el mismo criterio que construccionDataset.ts/construccionDatasetJob.ts:
// permite probar la orquestacion con un `tx` falso y un almacenamiento
// de memoria sin necesitar un PgBoss falso encima, y probar este wrapper
// mockeando "../generacionExportacion" igual que construccionDatasetJob.
// test.ts mockea "../construccionDataset".
//
// Encolado ATOMICO (instruccion explicita de Alex): el POST de PR6
// (src/app/api/research/datasets/[version]/export/route.ts) encola este
// job con el adaptador OFICIAL de pg-boss `fromPrisma(tx)` (pg-boss/dist/
// adapters/prisma.ts, re-exportado como `fromPrisma` desde "pg-boss" --
// mismo patron ya establecido en
// src/app/api/kpis/cobertura/importaciones/[id]/confirmar/route.ts) para
// que el INSERT del job corra en la MISMA transaccion de Postgres que la
// solicitud y la bitacora -- si no se puede encolar, la transaccion
// entera hace rollback (nunca queda una solicitud PENDIENTE sin su job).
//
// Distincion intento intermedio vs intento FINAL (instruccion explicita
// de Alex: "examina los campos reales de Job de la version instalada"):
// boss.fetch(cola, { batchSize, includeMetadata: true }) devuelve
// JobWithMetadata<T> (node_modules/pg-boss/dist/manager.d.ts, overload de
// fetch() con includeMetadata:true), que SI trae retryCount/retryLimit
// -- el Job<T> plano (sin esa opcion) no los trae. Semantica confirmada
// leyendo el SQL instalado (node_modules/pg-boss/dist/plans.js):
//   - linea ~1776 (fetch): "retry_count = CASE WHEN started_on IS NOT
//     NULL THEN retry_count + 1 ELSE retry_count END" -- retryCount NO
//     se incrementa en el primer fetch (started_on todavia null); se
//     incrementa en cada re-fetch POSTERIOR a un intento ya iniciado.
//   - linea ~2130 (fail): "WHEN retry_count < retry_limit THEN 'retry'
//     ELSE <estado terminal>" -- pg-boss solo vuelve a poner el job en
//     cola si, en el momento de fail(), retry_count < retry_limit.
// Por lo tanto, en el momento en que ESTE handler recibe el job (antes
// de que su propio fail() incremente nada), el intento actual es el
// ULTIMO permitido exactamente cuando job.retryCount >= job.retryLimit:
// si tambien falla, pg-boss ya no lo reintentara. Esta condicion
// (`esUltimoIntento`) se le PASA a generarExportacionSolicitud() como
// opcion -- CORRECCION 3 (tercera ronda de revision de Alex, 2026-12-06):
// antes este wrapper decidia el mismo si marcar FALLIDA en
// SolicitudExportacionInvestigador, fenced por un sentinela COMPARTIDO
// (`FECHA_LEASE_LIBERADO`) que cualquier OTRO worker tambien pudo haber
// escrito al liberar SU PROPIO lease mientras tanto -- eso permitia que
// el wrapper tardio de un intento ya superado marcara FALLIDA la
// ejecucion de otro worker que legitimamente la habia reclamado despues
// (contraejemplo real de Alex, ver generacionExportacion.ts). Ahora esta
// decision vive DENTRO de generarExportacionSolicitud(), fenced por su
// propio `leasePropio` (el token EXACTO de ese reclamo, nunca uno
// compartido) -- este wrapper solo informa si es el ultimo intento y
// deja que la orquestacion decida con el token correcto.
import type { PgBoss, Db as PgBossDb } from "pg-boss";
import { prisma } from "../prisma/client";
import { logError } from "../log";
import { sanitizarMensajeError } from "./construccionDataset";
import { generarExportacionSolicitud, ExportacionFallidaTerminalError } from "./generacionExportacion";
import {
  ClienteAlmacenamientoExportacionR2,
  type ClienteAlmacenamientoExportacion,
} from "./almacenamientoExportacion";

export const COLA_GENERACION_EXPORTACION = "generar-exportacion-investigacion";

export interface PayloadGeneracionExportacion {
  readonly solicitudId: string;
}

/**
 * Encola la generacion de una solicitud de exportacion ya creada (estado
 * PENDIENTE). singletonKey=solicitudId: pg-boss nunca deja dos jobs
 * ACTIVOS con la misma key en la cola al mismo tiempo -- una repeticion
 * idempotente del POST (misma solicitud, PENDIENTE) puede volver a
 * llamar a esta funcion para asegurarse de que el job exista, sin
 * duplicarlo nunca. `opciones.db` es el adaptador fromPrisma(tx) cuando
 * se llama DENTRO de la misma transaccion que creo la solicitud (ver
 * cabecera del archivo) -- se omite en llamadas fuera de una
 * transaccion (p.ej. un script de reparacion manual).
 */
export async function encolarGeneracionExportacion(
  boss: PgBoss,
  payload: PayloadGeneracionExportacion,
  opciones?: { readonly db?: PgBossDb },
): Promise<string | null> {
  return boss.send(COLA_GENERACION_EXPORTACION, payload, {
    singletonKey: payload.solicitudId,
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    ...(opciones?.db ? { db: opciones.db } : {}),
  });
}

export interface ResultadoProcesarGeneracionExportacion {
  readonly procesados: number;
}

/**
 * Retira hasta `batchSize` jobs pendientes de la cola de generacion y
 * los ejecuta uno por uno -- patron boss.fetch() + complete()/fail(),
 * nunca boss.work() (ADR-0004). includeMetadata:true para poder
 * distinguir intento intermedio de intento final (ver cabecera del
 * archivo). La orquestacion real (reclamo/revalidacion/generacion/
 * subida/transicion, incluido el marcado FALLIDA del ultimo intento,
 * fenced por su propio `leasePropio` -- CORRECCION 3, tercera ronda de
 * revision de Alex, 2026-12-06) vive en generarExportacionSolicitud()
 * (generacionExportacion.ts) -- este wrapper NUNCA decide ni ejecuta ese
 * marcado por su cuenta: solo le comunica `esUltimoIntento` (derivado de
 * `retryCount`/`retryLimit`, que solo el wrapper conoce) y, segun el
 * resultado o el error que reciba de vuelta, decide unicamente entre
 * `boss.complete()` y `boss.fail()`.
 */
export async function procesarGeneracionExportacion(
  boss: PgBoss,
  almacenamiento: ClienteAlmacenamientoExportacion = new ClienteAlmacenamientoExportacionR2(),
  batchSize = 5,
): Promise<ResultadoProcesarGeneracionExportacion> {
  const jobs = await boss.fetch<PayloadGeneracionExportacion>(COLA_GENERACION_EXPORTACION, {
    batchSize,
    includeMetadata: true,
  });
  if (!jobs || jobs.length === 0) {
    return { procesados: 0 };
  }

  for (const job of jobs) {
    const esUltimoIntento = job.retryCount >= job.retryLimit;
    try {
      const resultado = await generarExportacionSolicitud(prisma, almacenamiento, job.data.solicitudId, { esUltimoIntento });
      await boss.complete(COLA_GENERACION_EXPORTACION, job.id, resultado);
    } catch (err) {
      logError("infra/investigacion/exportacionDatasetJob", err);

      if (err instanceof ExportacionFallidaTerminalError) {
        // CORRECCION (Alex, 2026-12-06): la solicitud YA quedo FALLIDA
        // (o resuelta) dentro de generarExportacionSolicitud() -- un
        // error SIEMPRE terminal (formato corrupto, limite excedido,
        // celda no publicable) nunca cambia de resultado al reintentar.
        // Completar el job en vez de llamar boss.fail() evita un retry
        // inutil (y el consumo de reintentos que eso gastaria sin
        // ningun beneficio).
        await boss.complete(COLA_GENERACION_EXPORTACION, job.id, { ok: true, accion: "FALLIDA_TERMINAL" });
        continue;
      }

      // Cualquier OTRO error (transitorio: BD/R2) -- CORRECCION 3
      // (tercera ronda de revision de Alex, 2026-12-06): este wrapper YA
      // NO decide ni ejecuta el marcado FALLIDA del ultimo intento por su
      // cuenta -- eso vive ahora DENTRO de generarExportacionSolicitud()
      // (fenced por su propio `leasePropio`, nunca por un sentinela
      // compartido que cualquier OTRO worker pudiera haber escrito
      // mientras tanto -- ver generacionExportacion.ts, cabecera,
      // "CORRECCION 3"). Este wrapper solo le informa `esUltimoIntento`
      // (arriba, al llamar) y, pase lo que pase con ese marcado interno,
      // siempre reporta el fallo a pg-boss de la forma usual.
      await boss.fail(COLA_GENERACION_EXPORTACION, job.id, { mensaje: sanitizarMensajeError(err) });
    }
  }

  return { procesados: jobs.length };
}
