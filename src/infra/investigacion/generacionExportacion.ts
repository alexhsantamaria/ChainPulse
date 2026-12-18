// Infraestructura -- Incremento 6 (Investigacion), PR7: orquestacion
// pura de I/O (sin pg-boss) que genera el archivo de exportacion de UNA
// SolicitudExportacionInvestigador ya creada (PR6) y lo sube a R2 bajo
// el prefijo privado research/exports/ (almacenamientoExportacion.ts).
// Separado de exportacionDatasetJob.ts (la cola de pg-boss en si) con el
// mismo criterio que construccionDataset.ts/construccionDatasetJob.ts:
// esta orquestacion se prueba con un `tx` falso y un
// ClienteAlmacenamientoExportacionMemoria, sin necesitar un PgBoss falso
// encima.
//
// CORRECCION (ronda de revision de Alex, 2026-12-06) -- tres bloqueos
// reales encontrados en la version anterior de este archivo, los tres
// corregidos aqui:
//
// (1) Protocolo de reclamo basado en LEASE, no en "estado IN (PENDIENTE,
//     PROCESANDO)". La version anterior dejaba que CUALQUIER worker
//     reclamara una fila ya PROCESANDO sin condicion alguna -- dos
//     workers podian reclamarla "simultaneamente" (p.ej. una ejecucion
//     que pg-boss considero expirada y una ejecucion real que seguia
//     corriendo), subir ambos al mismo objeto, y el perdedor de la
//     transicion final a COMPLETADA eliminaba el objeto que el ganador
//     ACABABA de completar. Ahora: solo PENDIENTE se reclama
//     incondicionalmente; PROCESANDO representa un ARRENDAMIENTO
//     (`iniciadoEn` como lease, nunca una autorizacion abierta) que solo
//     puede reclamarse de nuevo si ya vencio (`LEASE_TTL_MS`), y el
//     reclamo del lease vencido es EL MISMO tipo de update condicional
//     con comparacion optimista del `iniciadoEn` observado -- dos
//     workers que compiten por un lease vencido, solo uno gana. Un
//     worker que pierde (lease vigente o reclamo vencido perdido)
//     devuelve `RECLAMADA_POR_OTRO_WORKER` SIN tocar nada de
//     almacenamiento.
// (2) `generarExportacionSolicitud` propaga ahora un error TERMINAL
//     (`ExportacionFallidaTerminalError`) tambien cuando
//     construirCeldasExportables() devuelve `{ ok: false }` (al menos
//     una celda no alcanza el umbral ni siquiera al nivel mas general)
//     -- antes esto se "resolvia en silencio" dentro del dominio
//     suprimiendo esa celda sola y dejando que las demas se exportaran,
//     lo cual es exactamente la "exportacion parcial" que Alex prohibio.
//     Ahora: cualquier celda no publicable hace fallar TODA la
//     generacion (la solicitud se marca FALLIDA, nunca se sube nada).
// (3) Si la transicion final a COMPLETADA pierde la carrera (porque una
//     cancelacion o el retiro del dataset ya transicionaron la fila a un
//     estado terminal mientras se subia el objeto) y la eliminacion del
//     objeto recien subido FALLA, la version anterior solo lo registraba
//     y seguia -- dejando un objeto en R2 sin NINGUNA fila que lo
//     referenciara (huerfano, irrecuperable por el mantenimiento). Ahora
//     la clave se PERSISTE en la fila terminal (`objetoStorageKey`)
//     ANTES de intentar eliminar -- si la eliminacion falla, la
//     referencia queda recuperable y limpiarObjetosExportacionCancelada()
//     (exportacionMantenimiento.ts) la reintenta despues; si la
//     eliminacion tiene exito, la referencia se limpia de inmediato.
//
// CORRECCION 2 (segunda ronda de revision de Alex, 2026-12-06) -- el
// fencing del lease de (1) estaba INCOMPLETO: las transiciones
// posteriores al reclamo (CANCELADA_POR_RETIRO, marcarExportacionFallida
// de los tres casos terminales, la transicion final a COMPLETADA, y la
// liberacion del lease en el catch de errores transitorios) seguian
// condicionadas SOLO por `estado="PROCESANDO"`, nunca por el token del
// lease (`iniciadoEn`) que ESTE worker en particular adquirio. Eso
// permitia exactamente el contraejemplo que senalo Alex: A reclama con
// iniciadoEn=A; su lease vence; B reclama con iniciadoEn=B; A, que sigue
// corriendo, completa de todos modos (su UPDATE final solo miraba
// estado=PROCESANDO, que seguia siendo cierto aunque el lease ya fuera
// de B) -- y si despues B tambien perdia su propia transicion final,
// terminaba eliminando el objeto que A acababa de dejar COMPLETADA. Lo
// mismo aplicaba al marcado FALLIDA que hace el wrapper
// (exportacionDatasetJob.ts) tras agotar reintentos: sin fencing, podia
// marcar FALLIDA una ejecucion que, para cuando el wrapper corria, ya
// pertenecia a otro worker con un lease mas nuevo.
//
// Ahora CADA transicion que un worker realiza DESPUES de reclamar (ya
// sea el reclamo directo PENDIENTE->PROCESANDO o el reclamo de un lease
// vencido) queda condicionada por `iniciadoEn=<leasePropio>` ademas de
// `estado=PROCESANDO` -- `leasePropio` es el valor EXACTO que este
// worker en particular escribio en `iniciadoEn` al reclamar, capturado
// una sola vez y reutilizado como token de fencing en TODAS las
// escrituras subsiguientes de esta misma ejecucion (CANCELADA_POR_RETIRO,
// los tres marcarExportacionFallida internos, la transicion final a
// COMPLETADA, y la liberacion del lease en caso de error transitorio).
// Cuando una de estas escrituras fenced pierde (count!==1), este worker
// YA NO es el dueno legitimo de la fila -- nunca vuelve a asumir que su
// propia accion tuvo efecto; en su lugar devuelve un resultado seguro
// (`RECLAMADA_POR_OTRO_WORKER`) sin tocar almacenamiento, EXCEPTO en la
// transicion final a COMPLETADA, donde perder el fencing exige
// averiguar QUE goberno la fila mientras tanto (ver
// `resolverPerdidaDeCarreraFinal`) porque las consecuencias son
// distintas segun el caso:
//   - COMPLETADA (por otro worker): la clave determinista YA esta
//     referenciada por esa fila -- NUNCA se elimina el objeto (seria el
//     mismo objeto que el otro worker necesita).
//   - PROCESANDO (otro worker activo, con un lease mas nuevo): tampoco
//     se toca nada -- ese worker podria necesitar el mismo objeto para
//     completar el suyo.
//   - CANCELADA o FALLIDA (un estado terminal que nunca llego a
//     referenciar nuestro objeto recien subido): se aplica el mismo
//     patron de "persistir la clave ANTES de eliminar" de (3) arriba,
//     para nunca dejar un huerfano irrecuperable.
//
// CORRECCION 3 (tercera ronda de revision de Alex, 2026-12-06) -- el
// fencing de CORRECCION 2 para el marcado FALLIDA del ULTIMO intento
// (hecho por el wrapper, exportacionDatasetJob.ts, condicionado por
// `iniciadoEn=FECHA_LEASE_LIBERADO`) seguia siendo INSEGURO: `FECHA_LEASE
// _LIBERADO` es un sentinela GLOBAL COMPARTIDO (`new Date(0)`, el MISMO
// valor que escribe CUALQUIER liberacion de lease, de CUALQUIER worker,
// en CUALQUIER intento) -- nunca un token exclusivo de un intento en
// particular. Contraejemplo real que senalo Alex: A reclama, falla
// transitoriamente y libera (escribe el sentinela); B reclama el lease ya
// liberado, TAMBIEN falla transitoriamente y TAMBIEN libera (escribe el
// MISMO sentinela); si, para cuando el wrapper TARDIO del ultimo intento
// de A por fin ejecuta marcarExportacionFallida() fenced por ese MISMO
// sentinela compartido, el WHERE coincide igual -- porque coincide con
// CUALQUIER liberacion, no especificamente con la de A -- y A termina
// marcando FALLIDA una fila cuyo ultimo dueno real era B.
//
// La correccion elimina esta clase de bug por construccion: la decision
// de marcar FALLIDA en el ultimo intento ya NO vive en un wrapper
// SEPARADO que actua despues (fenced por un valor que cualquiera pudo
// haber escrito) -- vive DENTRO de esta misma funcion, en el mismo catch
// que ya captura el error transitorio, fenced por `leasePropio` -- el
// token EXACTO (un timestamp capturado una sola vez, al reclamar, por
// ESTE worker en particular) que ya se usa para todas las demas
// transiciones de esta ejecucion. `generarExportacionSolicitud()` recibe
// ahora `opciones.esUltimoIntento` (provisto por el wrapper, que es quien
// conoce retryCount/retryLimit de pg-boss): si es el ultimo intento
// permitido y el error es transitorio, se intenta marcar FALLIDA AQUI
// MISMO fenced por `leasePropio` -- NUNCA por un sentinela compartido --
// y se propaga el error original de todos modos (el wrapper sigue
// necesitando saber que hubo un fallo para su propia contabilidad de
// pg-boss, boss.fail()). Si el fencing no coincide (otro worker ya
// reclamo mientras tanto), simplemente no se marca nada -- exactamente el
// mismo patron seguro que ya usan los tres casos terminales internos de
// mas arriba. El wrapper (exportacionDatasetJob.ts) ya NO llama a
// marcarExportacionFallida() el mismo -- solo pasa `esUltimoIntento` como
// opcion y dejar que la orquestacion decida con su propio token, nunca
// con uno compartido. `FECHA_LEASE_LIBERADO` se sigue usando (y sigue
// siendo seguro usarlo) SOLO para el valor escrito al liberar un lease en
// un intento INTERMEDIO -- ese uso nunca dependio de que el valor fuera
// unico, solo de que luciera "siempre vencido" para que el reclamo normal
// (CAS sobre el `iniciadoEn` observado EN ESE MOMENTO, nunca sobre una
// constante) lo recoja -- el bug estaba unicamente en usar ese MISMO
// valor compartido como base de un fencing POSTERIOR e independiente.
//
// Finalmente: `RECLAMADA_POR_OTRO_WORKER` completa el job de pg-boss
// (visto como una ejecucion "exitosa" desde la perspectiva del wrapper)
// sin programar ningun reintento futuro -- si el lease vigente que
// motivo esa respuesta en realidad pertenecia a un worker que luego se
// cuelga/crashea, nada volveria a procesar la solicitud. Por eso se
// agrega `reencolarExportacionesConLeaseVencido()`
// (exportacionMantenimiento.ts) -- un barrido de mantenimiento que
// reencola (vuelve a llamar encolarGeneracionExportacion(), seguro
// gracias a singletonKey=solicitudId) cualquier fila PROCESANDO cuyo
// lease ya supero LEASE_TTL_MS, para que una ejecucion colgada/perdida
// sea recuperable sin depender de que alguien vuelva a pedir la
// exportacion manualmente.
//
// Secuencia completa:
//   1.     Reclamo: PENDIENTE->PROCESANDO (incondicional, atomico) o,
//          si ya esta PROCESANDO, reclamo del lease SOLO si vencio
//          (comparacion optimista de `iniciadoEn`). El valor escrito en
//          `iniciadoEn` en cualquiera de los dos casos se recuerda como
//          `leasePropio` -- el token de fencing de TODA esta ejecucion.
//   2.     Si el reclamo no aplica (estado terminal o no existe): no-op
//          seguro (`NO_OP`).
//   3.     Si hay un lease vigente de otro intento, o se perdio la
//          carrera por el lease vencido: `RECLAMADA_POR_OTRO_WORKER`,
//          nunca toca almacenamiento.
//   4.     Revalidar solicitud + dataset (debe seguir PUBLICADO) +
//          formato soportado -- CUALQUIER transicion de aqui en
//          adelante exige `iniciadoEn=leasePropio` ademas de
//          `estado=PROCESANDO`.
//   5.     Generar todo el contenido en memoria (celdas ya
//          re-evaluadas/generalizadas) -- si CUALQUIER celda no es
//          publicable, falla TODA la generacion (ver punto 2 arriba).
//   6.     Subir a clave determinista -- nunca GetObject, nunca URL
//          firmada (alcance explicito del PR siguiente).
//   7+8.   Transicion condicional (fenced) a COMPLETADA -- expiraEn =
//          finalizadoEn + 24h (PR7).
//   9.     Si el fencing de la transicion final pierde: averiguar que
//          goberno la fila mientras tanto y actuar en consecuencia (ver
//          arriba).
//   10.    Por construccion, COMPLETADA nunca se alcanza sin que el
//          objeto ya este confirmado (subido()) Y la transicion fenced
//          haya tenido exito.
//
// Cada paso que toca BD usa una sentencia condicional atomica propia
// (updateMany con WHERE sobre el estado/lease esperado) en vez de
// depender de una unica transaccion Prisma que abarque toda la funcion.
// Cualquier error TRANSITORIO (fallo de BD, fallo de red a R2) libera el
// lease condicionalmente -- fenced por `iniciadoEn=leasePropio`, nunca
// pisa un lease que ya paso a otro worker -- para que el reintento de
// pg-boss (o el barrido de reencolado) pueda reclamarlo, y se deja
// propagar tal cual -- el llamador (exportacionDatasetJob.ts) decide,
// segun si este es el ultimo intento permitido, si marcar FALLIDA
// (tambien fenced) o dejar que el proximo reintento lo retome. Un error
// TERMINAL (`ExportacionFallidaTerminalError`) ya marco FALLIDA el mismo
// aqui dentro (fenced) -- nunca libera el lease (la fila ya no esta en
// PROCESANDO bajo este worker) y el llamador debe completar el job sin
// reintentar.
import { logError } from "../log";
import { sanitizarMensajeError } from "./construccionDataset";
import {
  construirCeldasExportables,
  generarCsvExportacion,
  generarJsonExportacion,
  MAX_BYTES_ARCHIVO_EXPORTACION,
  MAX_FILAS_EXPORTACION,
  type ContribucionParaExportar,
} from "../../domain/investigacion/exportacionDataset";
import {
  construirClaveExportacion,
  contentTypeExportacion,
  type ClienteAlmacenamientoExportacion,
} from "./almacenamientoExportacion";
import {
  construirWhereFiltrosExportacion,
  type FiltrosExportacionInvestigador,
} from "../../domain/investigacion/solicitudExportacion";

/** 24 horas desde finalizadoEn -- decision de producto fijada por Alex
 * para PR7 ("Retencion del archivo terminado: 24 horas"). */
export const VENTANA_RETENCION_MS = 24 * 60 * 60 * 1000;

/** TTL del lease de PROCESANDO -- coherente con `maxDuration=60`
 * (/api/internal/jobs/run, el limite real de una sola invocacion) mas un
 * margen de seguridad: nunca se quiere reclamar el lease de un worker que
 * TODAVIA puede estar corriendo legitimamente dentro de su propio
 * maxDuration. 90s = 60s (maxDuration) + 30s de margen (el mismo orden de
 * magnitud que `retryDelay=30` de encolarGeneracionExportacion). Un
 * worker cuyo lease supera este TTL se considera abandonado (crash,
 * timeout de la plataforma) y puede recuperarse -- tanto por un reclamo
 * directo (otro intento del mismo job) como por el barrido de
 * mantenimiento `reencolarExportacionesConLeaseVencido()`
 * (exportacionMantenimiento.ts), que usa esta MISMA constante para
 * decidir que filas reencolar. */
export const LEASE_TTL_MS = 90_000;

/** Sentinela de "lease liberado explicitamente" en un intento
 * INTERMEDIO -- NUNCA `null` (el CHECK `estado<>'PROCESANDO' OR
 * iniciadoEn IS NOT NULL` de PR5b prohibe que una fila PROCESANDO tenga
 * `iniciadoEn` nulo). Una fecha muy antigua garantiza que la proxima
 * lectura del lease lo trate como vencido de inmediato (la diferencia
 * contra "ahora" siempre superara LEASE_TTL_MS por muchos ordenes de
 * magnitud).
 *
 * CORRECCION 3 (tercera ronda, 2026-12-06): es un valor COMPARTIDO --
 * cualquier worker que libere un lease en un intento intermedio escribe
 * este MISMO valor -- asi que NUNCA debe usarse como base de un fencing
 * POSTERIOR e independiente para decidir si una escritura especifica es
 * "todavia mia" (ver el contraejemplo de Alex en la cabecera del
 * archivo). Sigue siendo seguro usarlo para el PROPOSITO original
 * (marcar un lease como "siempre vencido" para que el proximo reclamo lo
 * recoja): ese reclamo siempre fencea contra el `iniciadoEn` que observa
 * EN ESE MOMENTO, nunca contra esta constante. Exportado solo para que
 * las pruebas puedan verificarlo -- el wrapper (exportacionDatasetJob.ts)
 * YA NO lo usa como token de fencing (ver "CORRECCION 3" en la cabecera
 * del archivo). */
export const FECHA_LEASE_LIBERADO = new Date(0);

const FORMATOS_VALIDOS = new Set(["CSV", "JSON"]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion (construccionDataset.ts): engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxGeneracionExportacion = any;

/** `mensajeYaSanitizado` debe llegar ya truncado/seguro (ver
 * sanitizarMensajeError, construccionDataset.ts) -- este helper solo
 * persiste, nunca vuelve a interpretar el mensaje.
 *
 * CORRECCION (segunda ronda, 2026-12-06): ahora exige
 * `opciones.iniciadoEnEsperado` -- el token de fencing del lease que el
 * llamador cree tener. Antes esta funcion aceptaba
 * `estado IN (PENDIENTE, PROCESANDO)` sin verificar el lease -- eso
 * permitia marcar FALLIDA una ejecucion que ya pertenecia a otro worker
 * con un lease mas nuevo. Ahora SIEMPRE exige
 * `estado=PROCESANDO AND iniciadoEn=<token>`; devuelve `{marcada:false}`
 * (nunca lanza ni asume exito) cuando el fencing no coincide -- el
 * llamador decide que hacer (los tres casos terminales internos de este
 * archivo, y el caso "ultimo intento transitorio" en el catch final,
 * ceden con `RECLAMADA_POR_OTRO_WORKER` o simplemente no marcan nada).
 *
 * CORRECCION 3 (tercera ronda, 2026-12-06): `opciones.iniciadoEnEsperado`
 * DEBE ser siempre el `leasePropio` EXACTO de quien llama -- nunca un
 * sentinela compartido como `FECHA_LEASE_LIBERADO` (ver el contraejemplo
 * de Alex en la cabecera del archivo: ese sentinela lo escribe
 * CUALQUIER liberacion, de CUALQUIER worker, asi que fencear contra el
 * NUNCA demuestra que la fila sigue siendo "mia"). Por eso el wrapper
 * (exportacionDatasetJob.ts) ya no llama a esta funcion directamente --
 * delega en `generarExportacionSolicitud()`, la UNICA que conoce su
 * propio `leasePropio` real, pasandole `opciones.esUltimoIntento`. */
export async function marcarExportacionFallida(
  tx: TxGeneracionExportacion,
  solicitudId: string,
  mensajeYaSanitizado: string,
  ahora: Date,
  opciones: { readonly iniciadoEnEsperado: Date },
): Promise<{ readonly marcada: boolean }> {
  const actualizada = await tx.solicitudExportacionInvestigador.updateMany({
    where: { id: solicitudId, estado: "PROCESANDO", iniciadoEn: opciones.iniciadoEnEsperado },
    data: { estado: "FALLIDA", finalizadoEn: ahora, errorSanitizado: mensajeYaSanitizado.slice(0, 200) },
  });
  return { marcada: actualizada.count === 1 };
}

/** Se LANZA (nunca se devuelve como valor) cuando la solicitud YA quedo
 * marcada FALLIDA dentro de esta misma funcion porque el fallo es
 * SIEMPRE terminal -- reintentar nunca cambiaria el resultado: formato
 * corrupto, contenido que excede el limite de tamano/filas, o al menos
 * una celda que no alcanza el umbral de anonimato ni siquiera al nivel
 * mas general (correccion 2026-12-06: antes esto ultimo se resolvia
 * suprimiendo solo esa celda, ver cabecera del archivo). El llamador (el
 * wrapper del job) debe completar el job SIN reintentar -- nunca
 * necesita volver a marcar nada ni llamar boss.fail(). Solo se lanza
 * cuando el marcado FALLIDA fenced tuvo exito (`marcada:true`) -- si el
 * fencing se perdio (otro worker ya tiene el lease), la funcion cede con
 * `RECLAMADA_POR_OTRO_WORKER` en vez de lanzar (ver cabecera). */
export class ExportacionFallidaTerminalError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ExportacionFallidaTerminalError";
  }
}

export type ResultadoGeneracionExportacion =
  | { readonly ok: true; readonly accion: "COMPLETADA" }
  | { readonly ok: true; readonly accion: "NO_OP" }
  | { readonly ok: true; readonly accion: "RECLAMADA_POR_OTRO_WORKER" }
  | { readonly ok: true; readonly accion: "COMPLETADA_POR_OTRO_WORKER" }
  | { readonly ok: true; readonly accion: "CANCELADA_POR_RETIRO" }
  | { readonly ok: true; readonly accion: "CANCELACION_GANO_CARRERA" }
  | { readonly ok: true; readonly accion: "FALLIDA_GANO_CARRERA" };

/**
 * Se invoca SOLO cuando la transicion final a COMPLETADA perdio su
 * fencing (`iniciadoEn=leasePropio` ya no coincidia) -- averigua QUE
 * goberno la fila mientras tanto para decidir que hacer con el objeto
 * que este worker acaba de subir a la clave determinista:
 *   - COMPLETADA (otro worker ya completo): la clave determinista es la
 *     MISMA (datasetVersionId+solicitudId+formato) -- esa fila YA la
 *     referencia. Nunca se toca ni se elimina el objeto.
 *   - PROCESANDO (otro worker reclamo el lease vencido y sigue activo):
 *     podria necesitar este mismo objeto para completar el suyo. Nunca
 *     se toca nada.
 *   - CANCELADA o FALLIDA (estado terminal que nunca llego a referenciar
 *     nuestro objeto): se delega en liberarObjetoTrasCarreraPerdida()
 *     (persistir-antes-de-eliminar).
 *   - fila inexistente (no deberia ocurrir): NO_OP defensivo.
 */
async function resolverPerdidaDeCarreraFinal(
  tx: TxGeneracionExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  solicitudId: string,
  clave: string,
): Promise<ResultadoGeneracionExportacion> {
  const actual: { estado: string } | null = await tx.solicitudExportacionInvestigador.findUnique({
    where: { id: solicitudId },
    select: { estado: true },
  });

  if (!actual) {
    return { ok: true, accion: "NO_OP" };
  }

  if (actual.estado === "COMPLETADA") {
    return { ok: true, accion: "COMPLETADA_POR_OTRO_WORKER" };
  }

  if (actual.estado === "PROCESANDO") {
    return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
  }

  if (actual.estado === "CANCELADA" || actual.estado === "FALLIDA") {
    return await liberarObjetoTrasCarreraPerdida(tx, almacenamiento, solicitudId, clave, actual.estado);
  }

  // Estado inesperado (EXPIRADA no deberia alcanzarse tan rapido desde
  // PROCESANDO) -- defensivo: nunca tocar nada sin entender el caso.
  return { ok: true, accion: "NO_OP" };
}

/**
 * Cuando la transicion final a COMPLETADA pierde la carrera contra un
 * estado terminal (CANCELADA o FALLIDA) que nunca referencio nuestro
 * objeto recien subido: persiste la clave en esa fila terminal ANTES de
 * intentar eliminar el objeto -- si la eliminacion falla, la referencia
 * queda recuperable para limpiarObjetosExportacionCancelada()
 * (exportacionMantenimiento.ts); si tiene exito, se limpia de inmediato.
 * El persistido mismo es condicional (`estado=<observado> AND
 * objetoStorageKey IS NULL`) -- si pierde (otra corrida ya cambio la
 * fila de nuevo), NUNCA se asume que el objeto es responsabilidad de
 * este worker y no se intenta eliminar nada. Nunca lanza -- un fallo de
 * eliminacion aqui es, por diseno, recuperable despues, nunca un error
 * que deba propagarse ni reintentarse como job.
 */
async function liberarObjetoTrasCarreraPerdida(
  tx: TxGeneracionExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  solicitudId: string,
  clave: string,
  estadoTerminalObservado: "CANCELADA" | "FALLIDA",
): Promise<ResultadoGeneracionExportacion> {
  const accionSiGanaLaCarreraElTerminal: ResultadoGeneracionExportacion["accion"] =
    estadoTerminalObservado === "CANCELADA" ? "CANCELACION_GANO_CARRERA" : "FALLIDA_GANO_CARRERA";

  const persistida = await tx.solicitudExportacionInvestigador.updateMany({
    where: { id: solicitudId, estado: estadoTerminalObservado, objetoStorageKey: null },
    data: { objetoStorageKey: clave },
  });

  if (persistida.count !== 1) {
    // La fila ya cambio de nuevo (otra corrida de mantenimiento, u otra
    // transicion) desde que la leimos -- nunca se asume que el objeto es
    // responsabilidad de este worker si no se pudo persistir primero.
    return { ok: true, accion: accionSiGanaLaCarreraElTerminal };
  }

  try {
    await almacenamiento.eliminar(clave);
  } catch (err) {
    logError("infra/investigacion/generacionExportacion eliminar-tras-carrera", err);
    // No se pudo confirmar la eliminacion -- la clave persistida arriba
    // queda como referencia recuperable; el mantenimiento la reintenta.
    return { ok: true, accion: accionSiGanaLaCarreraElTerminal };
  }

  // Eliminacion confirmada -- limpiar la referencia que se persistio
  // arriba (condicional: solo si todavia apunta a esta misma clave).
  await tx.solicitudExportacionInvestigador.updateMany({
    where: { id: solicitudId, objetoStorageKey: clave },
    data: { objetoStorageKey: null },
  });

  return { ok: true, accion: accionSiGanaLaCarreraElTerminal };
}

export async function generarExportacionSolicitud(
  tx: TxGeneracionExportacion,
  almacenamiento: ClienteAlmacenamientoExportacion,
  solicitudId: string,
  opciones: {
    readonly ahora?: () => Date;
    // Limites inyectables -- SOLO para pruebas (verificar la rama
    // "excede el limite" sin tener que generar 10MB/50000 filas reales
    // en cada corrida). En produccion siempre toman el valor por
    // defecto exportado de exportacionDataset.ts.
    readonly maxBytesArchivo?: number;
    readonly maxFilas?: number;
    // CORRECCION 3 (tercera ronda, 2026-12-06): provisto por el wrapper
    // (exportacionDatasetJob.ts), que es quien conoce retryCount/
    // retryLimit de pg-boss -- esta funcion NUNCA los infiere por su
    // cuenta. Determina, SOLO ante un error TRANSITORIO (nunca ante
    // ExportacionFallidaTerminalError, que ya se resuelve por su cuenta),
    // si se marca FALLIDA aqui mismo (fenced por `leasePropio`, ver
    // cabecera "CORRECCION 3") o si se libera el lease para un reintento
    // posterior.
    readonly esUltimoIntento?: boolean;
  } = {},
): Promise<ResultadoGeneracionExportacion> {
  const ahoraFn = opciones.ahora ?? (() => new Date());
  const maxBytes = opciones.maxBytesArchivo ?? MAX_BYTES_ARCHIVO_EXPORTACION;
  const maxFilas = opciones.maxFilas ?? MAX_FILAS_EXPORTACION;

  // --- Paso 1: reclamo basado en lease (ver cabecera del archivo). ---
  // `leasePropio` es el token de fencing de TODA esta ejecucion -- se
  // fija una sola vez, en el momento exacto en que este worker reclama
  // (directo o por lease vencido), y se reutiliza en CADA escritura
  // subsiguiente (CORRECCION segunda ronda, 2026-12-06).
  let leasePropio: Date;

  const ahoraClaim = ahoraFn();
  const reclamoDirecto = await tx.solicitudExportacionInvestigador.updateMany({
    where: { id: solicitudId, estado: "PENDIENTE" },
    data: { estado: "PROCESANDO", iniciadoEn: ahoraClaim },
  });

  if (reclamoDirecto.count === 1) {
    leasePropio = ahoraClaim;
  } else {
    const actual: { estado: string; iniciadoEn: Date | null } | null =
      await tx.solicitudExportacionInvestigador.findUnique({
        where: { id: solicitudId },
        select: { estado: true, iniciadoEn: true },
      });

    if (!actual) {
      return { ok: true, accion: "NO_OP" };
    }

    if (actual.estado !== "PROCESANDO") {
      // Estado terminal (CANCELADA/COMPLETADA/FALLIDA/EXPIRADA) -- no-op
      // seguro, nunca un error.
      return { ok: true, accion: "NO_OP" };
    }

    // PROCESANDO: `iniciadoEn` es el lease vigente (nunca null mientras
    // PROCESANDO, por el CHECK de BD). Solo se reclama si ya vencio, y
    // el reclamo mismo es un update condicional con comparacion
    // optimista del `iniciadoEn` observado -- si otro worker ya lo
    // reclamo (o el lease seguia vigente), esta llamada nunca toca
    // almacenamiento.
    const iniciadoEnObservado = actual.iniciadoEn as Date;
    const ahoraLease = ahoraFn();
    const leaseVencido = ahoraLease.getTime() - iniciadoEnObservado.getTime() >= LEASE_TTL_MS;

    if (!leaseVencido) {
      return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
    }

    const reclamoVencido = await tx.solicitudExportacionInvestigador.updateMany({
      where: { id: solicitudId, estado: "PROCESANDO", iniciadoEn: iniciadoEnObservado },
      data: { iniciadoEn: ahoraLease },
    });

    if (reclamoVencido.count !== 1) {
      // Perdio la carrera por el lease vencido contra otro worker.
      return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
    }

    leasePropio = ahoraLease;
  }

  // A partir de aqui, ESTE worker tiene el lease EN EL MOMENTO DEL
  // RECLAMO -- pero el tiempo sigue pasando (cada operacion de abajo es
  // un round-trip a BD/R2) y el lease puede vencer y ser reclamado por
  // otro worker en cualquier punto intermedio. Por eso CADA escritura
  // subsiguiente queda fenced por `iniciadoEn=leasePropio` ademas de
  // `estado=PROCESANDO` -- nunca se asume que seguimos siendo el dueno
  // solo porque lo eramos al reclamar.
  try {
    const solicitud: { id: string; formato: string; datasetVersionId: string; estado: string; filtros: unknown } | null =
      await tx.solicitudExportacionInvestigador.findUnique({
        where: { id: solicitudId },
        select: { id: true, formato: true, datasetVersionId: true, estado: true, filtros: true },
      });

    if (!solicitud || solicitud.estado !== "PROCESANDO") {
      // Defensivo -- otra transicion concurrente gano justo despues del
      // reclamo de arriba (muy improbable, pero nunca se asume).
      return { ok: true, accion: "NO_OP" };
    }

    const datasetVersion: { id: string; numero: number; estado: string; umbralOrganizaciones: number } | null =
      await tx.datasetVersion.findUnique({
        where: { id: solicitud.datasetVersionId },
        select: { id: true, numero: true, estado: true, umbralOrganizaciones: true },
      });

    if (!datasetVersion || datasetVersion.estado !== "PUBLICADO") {
      // El dataset se retiro (o desaparecio) entre la creacion de la
      // solicitud y este intento -- mismo tratamiento que el lote de
      // retiro (exportacionMantenimiento.ts): se cancela, nunca se marca
      // FALLIDA (no es un error del job, es una invalidacion legitima).
      // Fenced por leasePropio: si ya no somos el dueno, cedemos sin
      // afirmar nada.
      const canceladaPorRetiro = await tx.solicitudExportacionInvestigador.updateMany({
        where: { id: solicitudId, estado: "PROCESANDO", iniciadoEn: leasePropio },
        data: { estado: "CANCELADA", canceladoEn: ahoraFn(), motivoCancelacion: "DATASET_RETIRADO" },
      });
      if (canceladaPorRetiro.count !== 1) {
        return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
      }
      return { ok: true, accion: "CANCELADA_POR_RETIRO" };
    }

    if (!FORMATOS_VALIDOS.has(solicitud.formato)) {
      // Defensivo -- el enum de Prisma ya garantiza CSV|JSON; esto cubre
      // solo un valor corrupto a nivel de driver.
      const mensaje = "Formato de exportacion no soportado";
      const { marcada } = await marcarExportacionFallida(tx, solicitudId, mensaje, ahoraFn(), { iniciadoEnEsperado: leasePropio });
      if (!marcada) {
        // Perdimos el lease antes de poder registrar el fallo -- otro
        // worker ya tiene esta fila y encontrara el MISMO problema
        // deterministico por su cuenta. Cedemos sin afirmar nada.
        return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
      }
      throw new ExportacionFallidaTerminalError(mensaje);
    }
    const formato = solicitud.formato as "CSV" | "JSON";

    // I6-21: los filtros reales de la solicitud (pais/sector/subsector/
    // rangoTamano/rolParticipante/periodo) acotan QUE filas entran a la
    // agregacion -- nunca que columnas se leen (siguen siendo solo las
    // no identificables de abajo) ni como se decide generalizar/suprimir
    // una celda (exclusivo de construirCeldasExportables, sin cambios).
    // Defensivo: un valor corrupto en la columna JSONB nunca aborta todo
    // el job -- construirWhereFiltrosExportacion() solo usa las claves
    // reconocidas via normalizarFiltros() y descarta en silencio
    // cualquier forma inesperada, degradando a "sin filtro" (los
    // filtros no son una frontera de seguridad, ver su comentario de
    // cabecera en el dominio).
    const whereFiltros = construirWhereFiltrosExportacion(solicitud.filtros as FiltrosExportacionInvestigador | null);

    // Generar todo el contenido en memoria -- SOLO columnas no
    // identificables de DatasetContribution (nunca id, datasetVersionId,
    // createdAt).
    // Resolucion de reconciliacion (2026-12-15): combina I6-21 (whereFiltros
    // de la solicitud puntual) con i6-filtros-investigador (seleccion
    // ampliada de columnas no identificables, incluida tecnologia/periodo,
    // que alimenta tanto el mapeo a ContribucionParaExportar de abajo como
    // la cascada de generalizacion de k-anonimato en exportacionDataset.ts).
    // Los 5 campos nuevos se leen SIEMPRE, los use o no el whereFiltros de
    // esta solicitud en particular -- la cascada de anonimato los necesita
    // igual para poder generalizar/suprimir correctamente.
    const filasCrudas: {
      dimension: string;
      sector: string | null;
      pais: string;
      rangoTamano: string | null;
      rolParticipante: string | null;
      tecnologia: string | null;
      periodo: string | null;
      estadoCategoria: string | null;
      orgAnonimaId: string;
      ruleVersion: string;
    }[] = await tx.datasetContribution.findMany({
      where: { datasetVersionId: datasetVersion.id, ...whereFiltros },
      select: {
        dimension: true,
        sector: true,
        pais: true,
        rangoTamano: true,
        rolParticipante: true,
        tecnologia: true,
        periodo: true,
        estadoCategoria: true,
        orgAnonimaId: true,
        ruleVersion: true,
      },
    });

    const contribuciones: ContribucionParaExportar[] = filasCrudas.map((f) => ({
      dimension: f.dimension,
      sector: f.sector,
      pais: f.pais,
      rangoTamano: f.rangoTamano,
      rolParticipante: f.rolParticipante,
      tecnologia: f.tecnologia,
      periodo: f.periodo,
      estadoCategoria: f.estadoCategoria,
      ruleVersion: f.ruleVersion,
      orgAnonimaId: f.orgAnonimaId,
    }));

    const resultadoCeldas = construirCeldasExportables(contribuciones, datasetVersion.numero, datasetVersion.umbralOrganizaciones);

    if (!resultadoCeldas.ok) {
      // CORRECCION 2026-12-06: al menos una celda no es publicable ni
      // siquiera al nivel mas general -- falla TODA la generacion, nunca
      // se sube nada (ver cabecera del archivo, punto 2). El mensaje
      // NUNCA incluye claves, conteos ni detalles de la celda suprimida.
      const mensaje = "No fue posible generar una exportacion publicable para este dataset";
      const { marcada } = await marcarExportacionFallida(tx, solicitudId, mensaje, ahoraFn(), { iniciadoEnEsperado: leasePropio });
      if (!marcada) {
        return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
      }
      throw new ExportacionFallidaTerminalError(mensaje);
    }
    const celdas = resultadoCeldas.celdas;

    const contenidoTexto = formato === "CSV" ? generarCsvExportacion(celdas) : generarJsonExportacion(datasetVersion.numero, celdas);
    const buffer = Buffer.from(contenidoTexto, "utf8");

    if (buffer.byteLength > maxBytes || celdas.length > maxFilas) {
      // Limite excedido -- SIEMPRE terminal, nunca se sube nada parcial.
      const mensaje = "La exportacion generada excede el limite de tamano/filas permitido";
      const { marcada } = await marcarExportacionFallida(tx, solicitudId, mensaje, ahoraFn(), { iniciadoEnEsperado: leasePropio });
      if (!marcada) {
        return { ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" };
      }
      throw new ExportacionFallidaTerminalError(mensaje);
    }

    // Subir a clave determinista -- nunca GetObject, nunca URL firmada
    // (alcance explicito del PR siguiente).
    const clave = construirClaveExportacion(datasetVersion.id, solicitudId, formato);
    await almacenamiento.subir(clave, buffer, contentTypeExportacion(formato));

    // Transicion fenced a COMPLETADA -- SOLO si la solicitud sigue en
    // PROCESANDO *bajo EL MISMO lease que este worker reclamo*
    // (`iniciadoEn=leasePropio`). Gracias al fencing, perder esta
    // condicion significa, sin ambiguedad, que este worker YA NO es el
    // dueno legitimo de la fila (otro reclamo el lease vencido, o una
    // cancelacion/retiro concurrente gano) -- nunca se asume exito sin
    // el conteo. expiraEn = finalizadoEn + 24h (PR7).
    const ahoraFinal = ahoraFn();
    const expiraEn = new Date(ahoraFinal.getTime() + VENTANA_RETENCION_MS);
    const completada = await tx.solicitudExportacionInvestigador.updateMany({
      where: { id: solicitudId, estado: "PROCESANDO", iniciadoEn: leasePropio },
      data: {
        estado: "COMPLETADA",
        finalizadoEn: ahoraFinal,
        expiraEn,
        objetoStorageKey: clave,
        errorSanitizado: null,
      },
    });

    if (completada.count !== 1) {
      return await resolverPerdidaDeCarreraFinal(tx, almacenamiento, solicitudId, clave);
    }

    // Por construccion, nunca se llega aqui sin que el objeto ya este
    // confirmado (subido()) y la transicion fenced haya tenido exito.
    return { ok: true, accion: "COMPLETADA" };
  } catch (err) {
    if (err instanceof ExportacionFallidaTerminalError) {
      // Ya quedo FALLIDA (o resuelta) dentro de este mismo bloque -- la
      // fila ya NO esta en PROCESANDO bajo este worker, asi que nunca
      // hace falta (ni corresponde) liberar el lease.
      throw err;
    }

    // Fallo TRANSITORIO (BD/R2).
    if (opciones.esUltimoIntento) {
      // CORRECCION 3 (tercera ronda, 2026-12-06): este es el ULTIMO
      // intento permitido (segun el wrapper) -- se marca FALLIDA AQUI
      // MISMO, fenced por `leasePropio` (el token EXACTO de este
      // reclamo, nunca un sentinela compartido como `FECHA_LEASE_
      // LIBERADO`, que cualquier OTRO worker pudo haber escrito en su
      // propia liberacion -- ver cabecera del archivo, el contraejemplo
      // de Alex). Si el fencing no coincide (otro worker ya reclamo
      // mientras esta operacion estaba en vuelo), no se marca nada --
      // ese otro worker ya es el dueno legitimo y correra su propio
      // intento. Nunca se libera el lease en esta rama: si el marcado
      // tuvo exito, la fila ya salio de PROCESANDO; si no, no somos el
      // dueno y liberar seria pisar al worker que si lo es.
      await marcarExportacionFallida(tx, solicitudId, sanitizarMensajeError(err), ahoraFn(), {
        iniciadoEnEsperado: leasePropio,
      }).catch((errMarcar: unknown) => {
        logError("infra/investigacion/generacionExportacion marcar-fallida-ultimo-intento", errMarcar);
      });
      throw err;
    }

    // Intento INTERMEDIO -- libera el lease, fenced por
    // `iniciadoEn=leasePropio` (CORRECCION segunda ronda: antes solo
    // filtraba por estado=PROCESANDO, lo que podia pisar el lease de
    // otro worker que ya hubiera reclamado mientras esta operacion
    // estaba en vuelo). Si el fencing no coincide, este update es un
    // no-op seguro (count=0, nunca un error) -- ya no somos el dueno,
    // nada que liberar de nuestra parte. El valor escrito
    // (`FECHA_LEASE_LIBERADO`) SI es un sentinela compartido -- a
    // diferencia del caso de arriba, eso es seguro aqui: nada vuelve a
    // usar ese VALOR como base de un fencing posterior e independiente;
    // el proximo reclamo (de este mismo job reintentado, de otro worker,
    // o del barrido de mantenimiento) siempre fencea contra el
    // `iniciadoEn` que observa EN ESE MOMENTO, nunca contra la constante.
    await tx.solicitudExportacionInvestigador
      .updateMany({
        where: { id: solicitudId, estado: "PROCESANDO", iniciadoEn: leasePropio },
        data: { iniciadoEn: FECHA_LEASE_LIBERADO },
      })
      .catch((errLiberar: unknown) => {
        logError("infra/investigacion/generacionExportacion liberar-lease", errLiberar);
      });
    throw err;
  }
}
