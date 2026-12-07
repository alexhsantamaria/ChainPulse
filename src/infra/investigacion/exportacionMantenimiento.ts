// Infraestructura -- Incremento 6 (Investigacion), PR7: mantenimiento por
// lotes de SolicitudExportacionInvestigador -- invalidacion cuando su
// DatasetVersion se retira, expiracion de archivos COMPLETADA cuya
// ventana de retencion (24h desde finalizadoEn) ya paso, y limpieza de
// objetos huerfanos referenciados por una fila CANCELADA. Nunca borra
// filas -- solo cambia `estado`/`objetoStorageKey`, igual criterio que
// cancelarSolicitudExportacionInvestigador() (PR6): la fila de
// auditoria/workflow se conserva siempre.
//
// CORRECCION (ronda de revision de Alex, 2026-12-06): la version
// anterior de invalidarExportacionesPorDatasetRetirado() dejaba una fila
// COMPLETADA con `objetoStorageKey=null` SIN cambiar su `estado` -- eso
// viola el CHECK real de PR5b: `estado<>'COMPLETADA' OR (finalizadoEn
// NOT NULL AND expiraEn NOT NULL AND objetoStorageKey NOT NULL)`. Ahora
// una fila COMPLETADA cuyo dataset se retiro transiciona atomicamente a
// CANCELADA (motivoCancelacion=DATASET_RETIRADO, objetoStorageKey=null),
// exactamente igual que una PENDIENTE/PROCESANDO -- se conserva
// `finalizadoEn` y el resto de metadata historica (nunca se tocan), y la
// transicion es condicional (`WHERE estado=<estado observado>`): si la
// carrera hace que el update afecte 0 filas, NUNCA se cuenta como
// procesada ni se afirma exito.
//
// CORRECCION (segunda ronda de revision de Alex, 2026-12-06): se agrega
// reencolarExportacionesConLeaseVencido() -- generarExportacionSolicitud()
// (generacionExportacion.ts) devuelve `RECLAMADA_POR_OTRO_WORKER` cuando
// encuentra un lease vigente de otro worker, y el wrapper completa ese
// job de pg-boss como exitoso (nunca programa un reintento futuro). Si
// el worker dueno de ese lease vigente en ESE instante luego se
// cuelga/crashea sin completar nunca, nada volveria a procesar la
// solicitud -- este barrido reencola (via encolarGeneracionExportacion,
// singletonKey=solicitudId, seguro de llamar repetidamente) cualquier
// fila PROCESANDO cuyo lease ya supero LEASE_TTL_MS.
import type { PgBoss } from "pg-boss";
import type { ClienteAlmacenamientoExportacion } from "./almacenamientoExportacion";
import { LEASE_TTL_MS } from "./generacionExportacion";
import { encolarGeneracionExportacion } from "./exportacionDatasetJob";
import { logError } from "../log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxExportacionJob/TxInvestigacion: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxMantenimientoExportacion = any;

export interface ResultadoMantenimientoExportacion {
  readonly procesadas: number;
}

/**
 * Invalida las solicitudes de exportacion cuyo DatasetVersion esta
 * RETIRADO -- PENDIENTE, PROCESANDO o COMPLETADA, TODAS transicionan
 * atomicamente a CANCELADA (motivoCancelacion=DATASET_RETIRADO,
 * objetoStorageKey=null), igual que una cancelacion solicitada por el
 * investigador pero con el motivo distinto ya definido para esto en el
 * enum (PR5b). Se conserva siempre `finalizadoEn` y el resto de la
 * metadata historica de una fila que ya estaba COMPLETADA -- solo
 * `estado`, `canceladoEn`, `motivoCancelacion` y `objetoStorageKey`
 * cambian. Procesa una fila por vez (nunca un updateMany masivo
 * incondicional): si la eliminacion del objeto falla, esa fila se SALTA
 * (se reintenta en la proxima corrida) sin afectar a las demas; si la
 * transicion final pierde una carrera (`count !== 1`), tampoco se cuenta
 * como procesada -- nunca se afirma exito sobre una fila que otra
 * transaccion ya cambio por otro camino mientras tanto.
 */
export async function invalidarExportacionesPorDatasetRetirado(
  tx: TxMantenimientoExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  opciones: { readonly ahora?: () => Date; readonly batchSize?: number; readonly datasetVersionId?: string } = {},
): Promise<ResultadoMantenimientoExportacion> {
  const ahoraFn = opciones.ahora ?? (() => new Date());
  const batchSize = opciones.batchSize ?? 50;

  const candidatas: { id: string; estado: string; objetoStorageKey: string | null }[] =
    await tx.solicitudExportacionInvestigador.findMany({
      where: {
        datasetVersion: { estado: "RETIRADO" },
        estado: { in: ["PENDIENTE", "PROCESANDO", "COMPLETADA"] },
        // CORRECCION (ronda de revision de Alex, 2026-12-07, arnes de
        // aceptacion PR10): `datasetVersionId` opcional acota el barrido a
        // UNA sola DatasetVersion -- omitido (como en todo llamador de
        // produccion, ver api/internal/jobs/run/route.ts), el barrido sigue
        // siendo GLOBAL exactamente como antes (retrocompatible, ningun
        // comportamiento existente cambia). Pensado para el arnes de
        // aceptacion sintetica, que NUNCA debe poder tocar la solicitud de
        // otro dataset retirado ajeno en un entorno con mas de uno.
        ...(opciones.datasetVersionId ? { datasetVersionId: opciones.datasetVersionId } : {}),
      },
      select: { id: true, estado: true, objetoStorageKey: true },
      take: batchSize,
    });

  let procesadas = 0;

  for (const fila of candidatas) {
    if (fila.objetoStorageKey) {
      try {
        await almacenamiento.eliminar(fila.objetoStorageKey);
      } catch (err) {
        logError("infra/investigacion/exportacionMantenimiento eliminar-por-retiro", err);
        continue; // no se avanza el estado si no se pudo confirmar la eliminacion -- se reintenta en la proxima corrida.
      }
    }

    // Transicion UNICA para los tres estados de origen -- siempre
    // CANCELADA, nunca deja una COMPLETADA con objetoStorageKey=null
    // (violaria el CHECK de PR5b). Condicional sobre el estado
    // OBSERVADO: si otra transaccion ya cambio la fila mientras tanto,
    // count sera 0 y NUNCA se afirma exito.
    const actualizada = await tx.solicitudExportacionInvestigador.updateMany({
      where: { id: fila.id, estado: fila.estado },
      data: {
        estado: "CANCELADA",
        canceladoEn: ahoraFn(),
        motivoCancelacion: "DATASET_RETIRADO",
        objetoStorageKey: null,
      },
    });

    if (actualizada.count !== 1) {
      continue; // la carrera gano -- no se cuenta como procesada.
    }

    procesadas += 1;
  }

  return { procesadas };
}

/**
 * Expira las solicitudes COMPLETADA cuya `expiraEn` ya paso: elimina el
 * objeto de R2 y SOLO DESPUES de confirmar esa eliminacion cambia el
 * estado a EXPIRADA -- "no perder la referencia antes de eliminar"
 * (instruccion de Alex): si R2 falla, la fila se salta y queda en
 * COMPLETADA (con su objetoStorageKey intacto) para reintentar en la
 * proxima corrida, nunca se avanza a EXPIRADA sin la eliminacion
 * confirmada.
 */
export async function expirarSolicitudesExportacionCompletadas(
  tx: TxMantenimientoExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  opciones: { readonly ahora?: () => Date; readonly batchSize?: number } = {},
): Promise<ResultadoMantenimientoExportacion> {
  const ahoraFn = opciones.ahora ?? (() => new Date());
  const ahora = ahoraFn();
  const batchSize = opciones.batchSize ?? 50;

  const candidatas: { id: string; objetoStorageKey: string | null }[] =
    await tx.solicitudExportacionInvestigador.findMany({
      where: { estado: "COMPLETADA", expiraEn: { lte: ahora } },
      select: { id: true, objetoStorageKey: true },
      take: batchSize,
    });

  let procesadas = 0;

  for (const fila of candidatas) {
    if (fila.objetoStorageKey) {
      try {
        await almacenamiento.eliminar(fila.objetoStorageKey);
      } catch (err) {
        logError("infra/investigacion/exportacionMantenimiento eliminar-por-expiracion", err);
        continue; // "si R2 falla, conservar COMPLETADA y reintentar despues" -- nunca avanzar a EXPIRADA sin confirmar la eliminacion.
      }
    }

    await tx.solicitudExportacionInvestigador.updateMany({
      where: { id: fila.id, estado: "COMPLETADA" },
      data: { estado: "EXPIRADA", objetoStorageKey: null },
    });
    procesadas += 1;
  }

  return { procesadas };
}

/**
 * Reencola la generacion de solicitudes PROCESANDO cuyo lease
 * (`iniciadoEn`) ya vencio (>= LEASE_TTL_MS, la misma constante que usa
 * generarExportacionSolicitud() para decidir si un lease es reclamable)
 * -- recuperacion de un worker colgado/crasheado cuyo ultimo resultado
 * conocido fue `RECLAMADA_POR_OTRO_WORKER` de OTRO intento (ver cabecera
 * del archivo). encolarGeneracionExportacion() usa
 * singletonKey=solicitudId -- pg-boss nunca encola un duplicado activo,
 * asi que este barrido es seguro de llamar repetidamente incluso si el
 * worker "colgado" en realidad seguia vivo y termina su propia
 * transicion (fenced por su propio lease) antes de que el nuevo job se
 * procese: esa transicion fenced simplemente ganara o perdera como
 * cualquier otra carrera ya cubierta por generarExportacionSolicitud().
 * `procesadas` cuenta intentos de reencolado, no finalizaciones
 * confirmadas -- igual criterio que las demas funciones de este
 * archivo.
 */
export async function reencolarExportacionesConLeaseVencido(
  tx: TxMantenimientoExportacion,
  boss: PgBoss,
  opciones: { readonly ahora?: () => Date; readonly batchSize?: number } = {},
): Promise<ResultadoMantenimientoExportacion> {
  const ahoraFn = opciones.ahora ?? (() => new Date());
  const batchSize = opciones.batchSize ?? 50;
  const umbralVencimiento = new Date(ahoraFn().getTime() - LEASE_TTL_MS);

  const candidatas: { id: string }[] = await tx.solicitudExportacionInvestigador.findMany({
    where: { estado: "PROCESANDO", iniciadoEn: { lte: umbralVencimiento } },
    select: { id: true },
    take: batchSize,
  });

  let procesadas = 0;

  for (const fila of candidatas) {
    await encolarGeneracionExportacion(boss, { solicitudId: fila.id });
    procesadas += 1;
  }

  return { procesadas };
}

/**
 * Limpia objetos de R2 referenciados por una solicitud CANCELADA cuyo
 * `objetoStorageKey` todavia no es null -- la situacion que deja
 * generarExportacionSolicitud() (generacionExportacion.ts) cuando la
 * transicion final a COMPLETADA pierde una carrera contra una
 * cancelacion/retiro DESPUES de subir el objeto, y la eliminacion
 * inmediata en ese momento falla: la clave queda persistida en la fila
 * (recuperable) en vez de perderse como un objeto huerfano sin ninguna
 * referencia. Este lote la retoma: intenta eliminar y, SOLO si tiene
 * exito, limpia `objetoStorageKey` a null. Nunca cambia `estado` (ya es
 * CANCELADA, terminal). Procesa una fila por vez; si la eliminacion
 * falla, esa fila se SALTA para reintentar en la proxima corrida.
 */
export async function limpiarObjetosExportacionCancelada(
  tx: TxMantenimientoExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  opciones: { readonly batchSize?: number; readonly datasetVersionId?: string } = {},
): Promise<ResultadoMantenimientoExportacion> {
  const batchSize = opciones.batchSize ?? 50;

  // CORRECCION (ronda de revision de Alex, 2026-12-07, arnes de aceptacion
  // PR10): `datasetVersionId` opcional, mismo criterio que en
  // invalidarExportacionesPorDatasetRetirado -- omitido, el barrido sigue
  // siendo GLOBAL exactamente como antes.
  const candidatas: { id: string; objetoStorageKey: string }[] = await tx.solicitudExportacionInvestigador.findMany({
    where: {
      estado: "CANCELADA",
      objetoStorageKey: { not: null },
      ...(opciones.datasetVersionId ? { datasetVersionId: opciones.datasetVersionId } : {}),
    },
    select: { id: true, objetoStorageKey: true },
    take: batchSize,
  });

  let procesadas = 0;

  for (const fila of candidatas) {
    try {
      await almacenamiento.eliminar(fila.objetoStorageKey);
    } catch (err) {
      logError("infra/investigacion/exportacionMantenimiento eliminar-objeto-cancelada", err);
      continue; // se reintenta en la proxima corrida -- nunca se pierde la referencia.
    }

    const actualizada = await tx.solicitudExportacionInvestigador.updateMany({
      where: { id: fila.id, objetoStorageKey: fila.objetoStorageKey },
      data: { objetoStorageKey: null },
    });

    if (actualizada.count !== 1) {
      continue; // otra corrida ya limpio (o cambio) la referencia mientras tanto.
    }

    procesadas += 1;
  }

  return { procesadas };
}
