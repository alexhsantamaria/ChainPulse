// Infraestructura — Incremento 6 (Investigacion), PR6: capa persistente de
// solicitudes de exportacion (SolicitudExportacionInvestigador, PR5b) --
// creacion idempotente, consulta y cancelacion para el actor
// INVESTIGADOR.
//
// IMPORTANTE: aunque este modulo persista una solicitud y responda
// 202/200, NUNCA afirma que el archivo ya existe. No genera exportacion,
// no crea URL, no llama a R2. El estado creado/devuelto es SIEMPRE
// PENDIENTE (salvo cancelacion explicita).
//
// CORRECCION (ronda de revision -- limite real de transaccion de
// Postgres): la version anterior de esta funcion atrapaba un P2002 del
// INSERT y luego intentaba RELEER con el MISMO `tx` para decidir
// deterministicamente entre "repeticion idempotente" (200) y los dos
// conflictos (409). Eso es incorrecto en Postgres real: un P2002
// (violacion de restriccion unica) deja la transaccion ABORTADA (current
// transaction is aborted, commands ignored until end of transaction
// block) -- cualquier comando posterior en el MISMO `tx`, incluida la
// relectura, fallaria (los tests con un `tx` simulado por mocks no
// reproducen esta semantica, por eso el error no se detecto antes).
//
// La correccion: esta funcion ya NO atrapa el P2002 para releer -- lo
// detecta (esViolacionUnica), registra el error y LANZA
// ReintentarSolicitudExportacionError, dejando que prisma.$transaction(...)
// haga ROLLBACK completo. El LLAMADOR (la ruta HTTP, ver route.ts) es
// quien, al capturar ese error especifico FUERA de la transaccion,
// abre una transaccion NUEVA y vuelve a ejecutar esta misma funcion UNA
// sola vez mas -- para ese segundo intento, la fila que gano la carrera
// ya esta comiteada, asi que los chequeos iniciales (clave de
// idempotencia, luego "activa existente") la encuentran y resuelven
// deterministicamente sin necesitar ningun manejo especial de P2002.
// Nunca hay un tercer intento -- ver route.ts.
import { logError } from "../log";
import { esViolacionUnica } from "../prisma/errores";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_SOLICITAR_EXPORTACION,
  type TxAccesoInvestigador,
} from "./accesoInvestigador";
import { filtrosIguales, normalizarFiltros, type FiltrosExportacionInvestigador, type FormatoExportacion } from "@/domain/investigacion/solicitudExportacion";

// Mismo tx (tipado `any`) que TxAccesoInvestigador -- ver su propio
// comentario de cabecera (ADR-0003: engineType="client" tipa
// PrismaClient/Tx como any en este entorno).
export type TxSolicitudExportacion = TxAccesoInvestigador;

/** Se LANZA (nunca se devuelve como valor) cuando el INSERT de la
 * solicitud choca con una restriccion unica (P2002) -- ver la cabecera
 * del archivo. El llamador (la ruta HTTP) debe capturar este error
 * especifico FUERA de la transaccion que lo produjo y reintentar la
 * operacion completa EXACTAMENTE UNA VEZ, en una transaccion nueva. */
export class ReintentarSolicitudExportacionError extends Error {
  constructor() {
    super("Violacion unica (P2002) en SolicitudExportacionInvestigador -- reintentar en una transaccion nueva");
    this.name = "ReintentarSolicitudExportacionError";
  }
}

const ESTADOS_ACTIVOS = ["PENDIENTE", "PROCESANDO"] as const;
const ESTADOS_CANCELABLES = ["PENDIENTE", "PROCESANDO"] as const;

/** Shape PUBLICO -- lo unico que las rutas de PR6 devuelven al
 * investigador. Deliberadamente NO incluye datasetVersionId,
 * usuarioPlataformaId, proposito, claveIdempotencia, objetoStorageKey,
 * errorSanitizado, iniciadoEn/finalizadoEn/expiraEn ni ningun campo de
 * cancelacion. */
export interface SolicitudExportacionParaInvestigador {
  readonly id: string;
  readonly estado: string;
  readonly formato: string;
  readonly createdAt: Date;
}

interface FilaSolicitudExportacionInterna extends SolicitudExportacionParaInvestigador {
  readonly datasetVersionId: string;
  readonly proposito: string;
  // I6-21 -- Prisma.JsonValue en runtime real; se trata como unknown
  // hasta normalizarFiltros()/filtrosIguales(), nunca se confia en la
  // forma cruda que vuelve de la columna JSONB.
  readonly filtros: unknown;
}

const SELECCION_PUBLICA = { id: true, estado: true, formato: true, createdAt: true } as const;
const SELECCION_INTERNA = { ...SELECCION_PUBLICA, datasetVersionId: true, proposito: true, filtros: true } as const;

function aPublica(fila: FilaSolicitudExportacionInterna): SolicitudExportacionParaInvestigador {
  return { id: fila.id, estado: fila.estado, formato: fila.formato, createdAt: fila.createdAt };
}

function mismoContenido(
  fila: FilaSolicitudExportacionInterna,
  esperado: { datasetVersionId: string; formato: string; proposito: string; filtros: FiltrosExportacionInvestigador | undefined },
): boolean {
  return (
    fila.datasetVersionId === esperado.datasetVersionId &&
    fila.formato === esperado.formato &&
    fila.proposito === esperado.proposito &&
    // I6-21 -- compara formas NORMALIZADAS (ver filtrosIguales()), nunca
    // el JSON crudo: {} y undefined, o el mismo array en otro orden,
    // deben tratarse como la misma solicitud.
    filtrosIguales(fila.filtros as FiltrosExportacionInvestigador | null | undefined, esperado.filtros)
  );
}

function claveCompuesta(usuarioPlataformaId: string, claveIdempotencia: string) {
  return { usuarioPlataformaId_claveIdempotencia: { usuarioPlataformaId, claveIdempotencia } };
}

// PR6 (correccion): ya NO incluye un miembro 503 -- el fallo de auditoria
// ahora se comunica lanzando FalloRegistroAuditoriaError (propagada sin
// atrapar desde autorizarAccesoDatasetInvestigador), nunca devolviendo un
// valor. Ver accesoInvestigador.ts.
export type ResultadoSolicitudExportacion =
  | { readonly ok: true; readonly creada: boolean; readonly solicitud: SolicitudExportacionParaInvestigador }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "DATASET_NO_DISPONIBLE" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "IDEMPOTENCY_KEY_REUSED" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "SOLICITUD_EXPORTACION_ACTIVA" };

/**
 * Crea (o reutiliza idempotentemente) una solicitud de exportacion.
 * `tx` debe venir de prisma.$transaction(...). Reutiliza
 * autorizarAccesoDatasetInvestigador() -- MISMA funcion, MISMA
 * autorizacion/bitacora/fail-closed que el GET de dataset -- en CADA
 * invocacion, incluidas las repeticiones idempotentes y el reintento
 * tras P2002: el dataset podria haberse retirado entre el intento
 * original y un reintento, y ese chequeo nunca se salta.
 *
 * Puede LANZAR (nunca atrapa para convertir en un valor): (1)
 * FalloRegistroAuditoriaError, propagada tal cual desde
 * autorizarAccesoDatasetInvestigador; (2)
 * ReintentarSolicitudExportacionError, si el INSERT final choca con una
 * restriccion unica (P2002) -- ver cabecera del archivo. En ambos casos
 * el llamador (la ruta HTTP) decide que hacer FUERA de la transaccion.
 */
export async function solicitarExportacionInvestigador(
  tx: TxSolicitudExportacion,
  params: {
    usuarioPlataformaId: string;
    numeroSolicitado: number;
    formato: FormatoExportacion;
    proposito: string;
    claveIdempotencia: string;
    // I6-21 -- opcional; ausente = sin filtro, mismo comportamiento que
    // toda solicitud creada antes de este campo.
    filtros?: FiltrosExportacionInvestigador;
  },
): Promise<ResultadoSolicitudExportacion> {
  // Normalizado UNA sola vez aqui -- lo que se compara (mismoContenido),
  // lo que se persiste (create.data.filtros) y lo que registra la
  // bitacora (filtrosExportacion) son todos la MISMA forma canonica.
  const filtrosNormalizados = normalizarFiltros(params.filtros);

  const autorizacion = await autorizarAccesoDatasetInvestigador(
    tx,
    params.usuarioPlataformaId,
    params.numeroSolicitado,
    ACCION_SOLICITAR_EXPORTACION,
    filtrosNormalizados,
  );

  if (!autorizacion.autorizado) {
    return { ok: false, codigoHttp: 404, motivo: autorizacion.motivo };
  }

  const datasetVersionId = autorizacion.datasetVersion.id;
  const contenidoEsperado = {
    datasetVersionId,
    formato: params.formato,
    proposito: params.proposito,
    filtros: filtrosNormalizados,
  };

  const existentePorClave: FilaSolicitudExportacionInterna | null = await tx.solicitudExportacionInvestigador.findUnique(
    {
      where: claveCompuesta(params.usuarioPlataformaId, params.claveIdempotencia),
      select: SELECCION_INTERNA,
    },
  );

  if (existentePorClave) {
    if (mismoContenido(existentePorClave, contenidoEsperado)) {
      // "Mismo investigador + misma clave: si el contenido semantico
      // coincide, devolver la solicitud existente" -- 200, nunca crea
      // una segunda fila.
      return { ok: true, creada: false, solicitud: aPublica(existentePorClave) };
    }
    // "Si la misma clave intenta representar otro dataset/formato/
    // proposito, devolver 409 IDEMPOTENCY_KEY_REUSED".
    return { ok: false, codigoHttp: 409, motivo: "IDEMPOTENCY_KEY_REUSED" };
  }

  const activaExistente = await tx.solicitudExportacionInvestigador.findFirst({
    where: { usuarioPlataformaId: params.usuarioPlataformaId, datasetVersionId, estado: { in: ESTADOS_ACTIVOS } },
    select: { id: true },
  });

  if (activaExistente) {
    // "Una segunda solicitud activa con otra clave para el mismo
    // dataset/investigador debe devolver 409 SOLICITUD_EXPORTACION_
    // ACTIVA" -- chequeo optimista; la garantia real es el indice unico
    // parcial ya aplicado en Neon (PR5b).
    return { ok: false, codigoHttp: 409, motivo: "SOLICITUD_EXPORTACION_ACTIVA" };
  }

  try {
    const creada: FilaSolicitudExportacionInterna = await tx.solicitudExportacionInvestigador.create({
      data: {
        datasetVersionId,
        usuarioPlataformaId: params.usuarioPlataformaId,
        formato: params.formato,
        proposito: params.proposito,
        claveIdempotencia: params.claveIdempotencia,
        // I6-21 -- Prisma acepta `undefined` como "no establecer la
        // columna" (queda NULL por default); nunca se persiste `{}`.
        filtros: filtrosNormalizados,
      },
      select: SELECCION_INTERNA,
    });

    return { ok: true, creada: true, solicitud: aPublica(creada) };
  } catch (err) {
    if (!esViolacionUnica(err)) {
      logError("infra/investigacion/solicitudExportacion crear", err);
      throw err;
    }

    // Carrera real -- NUNCA se relee con este mismo `tx` (la transaccion
    // de Postgres ya quedo abortada por este error, ver cabecera del
    // archivo). Se registra y se lanza para que el llamador reintente en
    // una transaccion nueva.
    logError("infra/investigacion/solicitudExportacion carrera P2002", err);
    throw new ReintentarSolicitudExportacionError();
  }
}

export type ResultadoConsultaSolicitudExportacion =
  | { readonly ok: true; readonly solicitud: SolicitudExportacionParaInvestigador }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "SOLICITUD_NO_DISPONIBLE" };

/**
 * GET /api/research/exports/[id] (PR6): solo el DUEÑO puede verla --
 * `usuarioPlataformaId` va DENTRO del mismo `where` que `id`, nunca como
 * un chequeo posterior, para que "no existe", "existe pero es de otro
 * investigador" y "id con formato invalido" devuelvan el MISMO 404
 * generico sin oraculo de enumeracion.
 */
export async function consultarSolicitudExportacionInvestigador(
  tx: TxSolicitudExportacion,
  params: { usuarioPlataformaId: string; solicitudId: string },
): Promise<ResultadoConsultaSolicitudExportacion> {
  let fila: SolicitudExportacionParaInvestigador | null;
  try {
    fila = await tx.solicitudExportacionInvestigador.findFirst({
      where: { id: params.solicitudId, usuarioPlataformaId: params.usuarioPlataformaId },
      select: SELECCION_PUBLICA,
    });
  } catch {
    fila = null;
  }

  if (!fila) {
    return { ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" };
  }

  return { ok: true, solicitud: fila };
}

export type ResultadoCancelacionSolicitudExportacion =
  | { readonly ok: true; readonly solicitud: SolicitudExportacionParaInvestigador }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "SOLICITUD_NO_DISPONIBLE" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "SOLICITUD_ESTADO_TERMINAL" };

/**
 * POST /api/research/exports/[id]/cancel (PR6): transicion atomica a
 * CANCELADA, solo desde PENDIENTE/PROCESANDO, solo para el dueño. Nunca
 * borra filas.
 */
export async function cancelarSolicitudExportacionInvestigador(
  tx: TxSolicitudExportacion,
  params: { usuarioPlataformaId: string; solicitudId: string },
): Promise<ResultadoCancelacionSolicitudExportacion> {
  let filaActual: { id: string; estado: string } | null;
  try {
    filaActual = await tx.solicitudExportacionInvestigador.findFirst({
      where: { id: params.solicitudId, usuarioPlataformaId: params.usuarioPlataformaId },
      select: { id: true, estado: true },
    });
  } catch {
    filaActual = null;
  }

  if (!filaActual) {
    return { ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" };
  }

  if (!(ESTADOS_CANCELABLES as readonly string[]).includes(filaActual.estado)) {
    return { ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" };
  }

  const actualizada = await tx.solicitudExportacionInvestigador.updateMany({
    where: {
      id: params.solicitudId,
      usuarioPlataformaId: params.usuarioPlataformaId,
      estado: filaActual.estado,
    },
    data: {
      estado: "CANCELADA",
      canceladoEn: new Date(),
      motivoCancelacion: "SOLICITADA_POR_INVESTIGADOR",
    },
  });

  if (actualizada.count !== 1) {
    return { ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" };
  }

  const solicitudFinal: SolicitudExportacionParaInvestigador | null =
    await tx.solicitudExportacionInvestigador.findUnique({
      where: { id: params.solicitudId },
      select: SELECCION_PUBLICA,
    });

  return { ok: true, solicitud: solicitudFinal! };
}
