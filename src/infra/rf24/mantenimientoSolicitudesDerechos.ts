// Infraestructura -- RF24 (derechos/retiro), piezas de mantenimiento por
// lotes que ya existen como funciones SQL `SECURITY DEFINER` desde la
// migracion 20261022100000_rf24_funciones_controladas (PR-A, autorizacion
// de Alex 2026-10-22) pero que nunca se habian conectado a ninguna ruta
// de ejecucion real -- ni al cron de produccion (`api/internal/jobs/run`)
// ni a ningun otro disparador. Confirmado por grep dirigido: las 3
// funciones de abajo solo aparecian citadas por nombre en
// `orquestarValidacionRamaTemporal.ts` (lista de funciones esperadas
// para validar GRANTs contra una rama temporal de Neon) y en las propias
// pruebas de integracion de schema/privilegios -- nunca invocadas desde
// codigo de aplicacion. Este modulo es ese cableado que faltaba (PR-E,
// "otra tarea puntual" de la ronda del 2026-12-16, confirmado explicito
// por Alex: avanzar con el cron ahora, sin esperar al cierre del texto
// legal de PR-D -- RF24 PR-E dependia formalmente de PR-A-D, pero las 3
// funciones de abajo (reconciliacion/expiracion/purga de
// `solicitudes_derechos`) no tienen ninguna relacion con el texto legal
// pendiente de PR-D -- ese bloqueo es sobre la pagina publica de
// politica de privacidad, no sobre esta limpieza operativa).
//
// Las 3 funciones son SQL puro (LANGUAGE sql o plpgsql), SECURITY
// DEFINER, GRANT EXECUTE ya otorgado a chainpulse_app desde PR-A -- este
// modulo solo las invoca via `$queryRaw` y traduce la fila cruda que
// devuelven (snake_case, columnas de Postgres) a un objeto camelCase,
// mismo patron que el resto de la capa de infra. Ninguna transaccion
// propia a nivel de aplicacion: cada funcion ya es atomica dentro de
// Postgres (su propio UPDATE/DELETE con RETURNING, o su propio bloque
// plpgsql).
//
// Orden de ejecucion deliberado (ver cabecera de la migracion 20261022100000
// para el detalle de cada funcion): reconciliar (libera arriendos
// muertos) antes que expirar (nunca al reves -- una solicitud que la
// reconciliacion cancela no debe competir con la expiracion por la misma
// fila, aunque ambos predicados son mutuamente excluyentes por estado/
// campos igual), y purgar siempre al final (solo actua sobre estados
// terminales que las dos anteriores pueden haber producido recien).

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxMantenimientoExportacion/TxInvestigacion: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxRf24Mantenimiento = any;

export interface ResultadoReconciliacionSolicitudesDerechos {
  readonly canceladasPorAgotamiento: number;
}

/**
 * `reconciliar_solicitudes_derechos_agotadas()` -- cancela solicitudes
 * PENDIENTE sin envio confirmado cuyo arriendo esta libre o vencido y ya
 * agotaron sus intentos de envio (>=5, literal fijo en la funcion SQL,
 * no parametrizable). Sweep sin fencing a proposito -- existe
 * exactamente para liberar filas abandonadas por un worker muerto.
 */
export async function reconciliarSolicitudesDerechosAgotadas(
  tx: TxRf24Mantenimiento,
): Promise<ResultadoReconciliacionSolicitudesDerechos> {
  const filas = await tx.$queryRaw<Array<{ reconciliar_solicitudes_derechos_agotadas: number }>>`
    SELECT reconciliar_solicitudes_derechos_agotadas() AS reconciliar_solicitudes_derechos_agotadas`;
  const fila = filas[0];
  if (fila === undefined) {
    throw new Error("reconciliar_solicitudes_derechos_agotadas no devolvio ninguna fila (se esperaba exactamente una).");
  }
  return { canceladasPorAgotamiento: fila.reconciliar_solicitudes_derechos_agotadas };
}

export interface ResultadoExpiracionSolicitudesDerechos {
  readonly expiradasConToken: number;
  readonly expiradasSinToken: number;
}

/**
 * `expirar_solicitudes_derechos_vencidas()` -- marca EXPIRADA toda
 * solicitud PENDIENTE cuyo `expiraEn` ya paso, separando el conteo de
 * las que llegaron a tener un token asignado de las que nunca lo
 * tuvieron (solo informativo para el resultado del job, la funcion SQL
 * ya hizo todo el trabajo real).
 */
export async function expirarSolicitudesDerechosVencidas(
  tx: TxRf24Mantenimiento,
): Promise<ResultadoExpiracionSolicitudesDerechos> {
  const filas = await tx.$queryRaw<Array<{ expiradas_con_token: number; expiradas_sin_token: number }>>`
    SELECT * FROM expirar_solicitudes_derechos_vencidas()`;
  const fila = filas[0];
  if (fila === undefined) {
    throw new Error("expirar_solicitudes_derechos_vencidas no devolvio ninguna fila (se esperaba exactamente una).");
  }
  return { expiradasConToken: fila.expiradas_con_token, expiradasSinToken: fila.expiradas_sin_token };
}

export interface ResultadoPurgaSolicitudesDerechos {
  readonly secretosPurgados: number;
  readonly filasEliminadas: number;
  readonly intentosDescartadosPurgados: number;
}

/**
 * `purgar_solicitudes_derechos_segun_retencion()` -- purga en 3 pasos
 * independientes (ver cabecera de la migracion): (1) limpia secretos
 * (`tokenHash`/`huellaOrigenHashSolicitud`/etc.) de filas terminales con
 * mas de 72h desde su ultima actualizacion, (2) borra filas terminales
 * con mas de 1 año de antiguedad, (3) borra intentos descartados
 * (tabla senuelo) con mas de 7 dias. Idempotente -- correrla dos veces
 * seguidas sin cambios nuevos en el medio siempre devuelve 0 en las 3
 * columnas la segunda vez.
 */
export async function purgarSolicitudesDerechosSegunRetencion(
  tx: TxRf24Mantenimiento,
): Promise<ResultadoPurgaSolicitudesDerechos> {
  const filas = await tx.$queryRaw<
    Array<{ secretos_purgados: number; filas_eliminadas: number; intentos_descartados_purgados: number }>
  >`SELECT * FROM purgar_solicitudes_derechos_segun_retencion()`;
  const fila = filas[0];
  if (fila === undefined) {
    throw new Error("purgar_solicitudes_derechos_segun_retencion no devolvio ninguna fila (se esperaba exactamente una).");
  }
  return {
    secretosPurgados: fila.secretos_purgados,
    filasEliminadas: fila.filas_eliminadas,
    intentosDescartadosPurgados: fila.intentos_descartados_purgados,
  };
}
