// Infraestructura — Incremento 6 (Investigacion), PR4/PR5/PR6: autorizacion
// de acceso a un DatasetVersion para el actor INVESTIGADOR + bitacora de
// acceso (MVP-DEFINITIVO.md Seccion 9, "Auditoria de acceso a datos de
// investigacion"; PLAN-DE-TRABAJO.md, bloque "Incremento 6").
//
// Reutiliza requireInvestigadorRuta() (src/infra/auth/sessionPlataforma.ts)
// para la capa de SESION/ROL (401/403) -- este archivo solo cubre la capa
// siguiente: dado un UsuarioPlataforma ya autenticado con rol
// INVESTIGADOR, decide si puede operar sobre un DatasetVersion concreto
// (404 generico si no existe o no esta PUBLICADO -- nunca distingue las
// dos cosas de cara afuera, para no dar un oraculo de enumeracion) y deja
// constancia de CADA intento (exito o rechazo) en
// BitacoraAccesoInvestigador.
//
// REFACTOR PR6 (Alex): la rama que en PR5 forzaba 501/EXPORTACION_NO_
// DISPONIBLE para TODA solicitud de exportacion (aunque el dataset fuera
// PUBLICADO) queda ELIMINADA -- ya existe un modelo persistente/
// idempotente para el ESTADO de una solicitud de exportacion
// (SolicitudExportacionInvestigador, PR5b), asi que "el dataset es
// elegible" y "puedo crear una solicitud de exportacion" vuelven a ser la
// MISMA pregunta para esta funcion. La garantia de "no fingir que el
// archivo ya existe" YA NO vive aqui -- vive en solicitudExportacion.ts.
//
// CORRECCION PR6 (ronda de revision -- fallo de auditoria dentro de una
// transaccion de Postgres): la version anterior de esta funcion ATRAPABA
// el error del INSERT a bitacora_acceso_investigador y devolvia un VALOR
// {autorizado:false, codigoHttp:503, ...} desde DENTRO de la misma
// transaccion. Eso es incorrecto: un INSERT que falla por una razon SQL
// real deja la transaccion de Postgres en estado ABORTADO (current
// transaction is aborted, commands ignored until end of transaction
// block) -- atrapar el error en JS no deshace ese estado. Si la funcion
// devuelve normalmente despues de eso (en vez de lanzar),
// prisma.$transaction(...) intenta hacer COMMIT de una transaccion ya
// abortada, ese COMMIT falla, y el valor 503 que esta funcion devolvio se
// PIERDE -- la ruta llamadora solo ve un error generico al esperar
// prisma.$transaction(...) y termina respondiendo 500 en vez de 503. La
// correccion: LANZAR FalloRegistroAuditoriaError (nunca devolver un
// valor) ante un fallo real de auditoria, para que prisma.$transaction(...)
// haga ROLLBACK de forma limpia (lanzar DENTRO del callback es
// exactamente el mecanismo que Prisma espera para abortar una
// transaccion interactiva) y el llamador (la ruta HTTP, FUERA de la
// transaccion) reconozca este tipo de error especifico y traduzca a 503
// -- cualquier OTRO error se sigue tratando como 500 generico.
//
// Nunca consulta hallazgos_expres_traza ni evaluaciones_expres_v2.
//
// PR5 -- cambio de clave de busqueda, de "id" (cuid interno) a "numero".
import { logError } from "../log";
import type { FiltrosExportacionInvestigador } from "@/domain/investigacion/solicitudExportacion";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxAccesoInvestigador = any;

/** Catalogo cerrado de acciones auditadas. */
export const ACCION_CONSULTAR_DATASET = "CONSULTAR_DATASET_INVESTIGADOR";
export const ACCION_SOLICITAR_EXPORTACION = "SOLICITAR_EXPORTACION_INVESTIGADOR";
// I6-24/I6-25 (capa 4) -- asignar un codigo a una CitaCualitativa es una
// escritura propia del investigador, distinta de "consultar" el
// dataset; se audita con su propia accion en vez de reusar
// ACCION_CONSULTAR_DATASET, para que la bitacora distinga "vio el
// dataset" de "codifico una cita" cuando se revise mas adelante.
export const ACCION_CODIFICAR_CITA = "CODIFICAR_CITA_INVESTIGADOR";
// I6-25 ("casos negativos") -- marcar explícitamente que ningún código
// del catálogo aplica a una cita es, igual que CODIFICAR_CITA, una
// escritura propia y distinta de "consultar": su propia acción en la
// bitácora, para no confundirla con una asignación real de código.
export const ACCION_MARCAR_SIN_CODIGO_CITA = "MARCAR_SIN_CODIGO_CITA_INVESTIGADOR";

/** Error de dominio -- se LANZA (nunca se devuelve como valor) cuando el
 * INSERT de auditoria falla dentro de la transaccion. Ver el comentario
 * de cabecera del archivo para el porque. Las rutas HTTP capturan este
 * error FUERA de prisma.$transaction(...) y responden 503
 * FALLO_REGISTRO_AUDITORIA explicitamente; cualquier otro error que
 * llegue hasta ahi se trata como 500 inesperado. */
export class FalloRegistroAuditoriaError extends Error {
  constructor() {
    super("No se pudo registrar el intento en BitacoraAccesoInvestigador");
    this.name = "FalloRegistroAuditoriaError";
  }
}

/** Motivo interno (bitacora, nunca expuesto tal cual al llamador externo). */
export type MotivoInternoAcceso = "AUTORIZADO" | "NO_ENCONTRADO" | "ESTADO_NO_PUBLICADO";

export interface DatasetVersionParaInvestigador {
  readonly id: string;
  readonly numero: number;
  readonly totalOrganizaciones: number;
  readonly totalContribuciones: number;
  readonly publicadoEn: Date | null;
}

// PR6 (correccion de auditoria): ya NO incluye el miembro 503 -- ese caso
// ahora se comunica lanzando FalloRegistroAuditoriaError, nunca
// devolviendo un valor (ver cabecera del archivo).
export type ResultadoAccesoDatasetInvestigador =
  | { readonly autorizado: true; readonly datasetVersion: DatasetVersionParaInvestigador }
  | { readonly autorizado: false; readonly codigoHttp: 404; readonly motivo: "DATASET_NO_DISPONIBLE" };

interface FilaDatasetVersion {
  readonly id: string;
  readonly numero: number;
  readonly estado: string;
  readonly totalOrganizaciones: number;
  readonly totalContribuciones: number;
  readonly publicadoEn: Date | null;
}

/**
 * Registro de auditoria -- SIEMPRE INSERT, nunca UPDATE/DELETE. Deja que
 * cualquier error de este INSERT se propague tal cual a su llamador
 * (autorizarAccesoDatasetInvestigador), que es quien decide como
 * traducirlo (ver FalloRegistroAuditoriaError).
 */
async function registrarIntento(
  tx: TxAccesoInvestigador,
  datos: {
    usuarioPlataformaId: string;
    datasetVersionId: string | null;
    numeroSolicitado: number;
    accion: string;
    motivoInterno: MotivoInternoAcceso;
    exito: boolean;
    // I6-21 -- SOLO presente para ACCION_SOLICITAR_EXPORTACION; nunca se
    // confunde con el proposito de este campo historico (metadata de
    // CADA intento de acceso, exito o no) -- los filtros reales de
    // exportacion se agregan como una clave adicional, nunca reemplazan
    // exito/motivo/numeroSolicitado.
    filtrosExportacion?: FiltrosExportacionInvestigador;
  },
): Promise<void> {
  await tx.bitacoraAccesoInvestigador.create({
    data: {
      usuarioPlataformaId: datos.usuarioPlataformaId,
      datasetVersionId: datos.datasetVersionId,
      accion: datos.accion,
      filtrosUsados: {
        exito: datos.exito,
        motivo: datos.motivoInterno,
        numeroSolicitado: datos.numeroSolicitado,
        ...(datos.filtrosExportacion ? { filtrosExportacion: datos.filtrosExportacion } : {}),
      },
    },
  });
}

async function buscarDatasetVersionPorNumero(
  tx: TxAccesoInvestigador,
  numero: number,
): Promise<FilaDatasetVersion | null> {
  return tx.datasetVersion.findUnique({
    where: { numero },
    select: {
      id: true,
      numero: true,
      estado: true,
      totalOrganizaciones: true,
      totalContribuciones: true,
      publicadoEn: true,
    },
  });
}

/**
 * Punto de entrada principal para las rutas de investigador (PR5/PR6).
 * `tx` debe venir de prisma.$transaction(...). Fail-closed en DOS
 * sentidos: (1) cualquier estado que no sea exactamente PUBLICADO deniega
 * con el MISMO codigo/motivo externo, nunca distingue; (2) si el registro
 * de auditoria de un acceso QUE SERIA autorizado falla, esta funcion
 * LANZA FalloRegistroAuditoriaError -- nunca concede acceso sin dejar
 * constancia, y nunca intenta devolver un valor despues de un fallo real
 * de escritura (ver cabecera del archivo).
 */
export async function autorizarAccesoDatasetInvestigador(
  tx: TxAccesoInvestigador,
  usuarioPlataformaId: string,
  numeroSolicitado: number,
  accion: string = ACCION_CONSULTAR_DATASET,
  // I6-21 -- solo el llamador de SOLICITAR_EXPORTACION lo pasa
  // (solicitudExportacion.ts); CONSULTAR_DATASET nunca lo necesita.
  filtrosExportacion?: FiltrosExportacionInvestigador,
): Promise<ResultadoAccesoDatasetInvestigador> {
  let fila: FilaDatasetVersion | null;
  try {
    fila = await buscarDatasetVersionPorNumero(tx, numeroSolicitado);
  } catch {
    // Un numero con formato invalido a nivel de driver (infrecuente, Zod
    // ya valida "entero positivo" antes de llegar aca) puede hacer que la
    // consulta misma lance en vez de devolver null -- se trata
    // exactamente igual que "no encontrado": fail-closed, sin distinguir
    // de cara afuera. (Si el error de lectura fue en realidad uno que
    // aborto la transaccion de Postgres, el INSERT de auditoria que sigue
    // fallara tambien y esta funcion lanzara FalloRegistroAuditoriaError
    // de todas formas -- fail-closed en cascada, nunca una falsa
    // "autorizacion".)
    fila = null;
  }

  const disponible = fila !== null && fila.estado === "PUBLICADO";

  const motivoInterno: MotivoInternoAcceso = disponible
    ? "AUTORIZADO"
    : fila === null
      ? "NO_ENCONTRADO"
      : "ESTADO_NO_PUBLICADO";

  try {
    await registrarIntento(tx, {
      usuarioPlataformaId,
      datasetVersionId: fila?.id ?? null,
      numeroSolicitado,
      accion,
      motivoInterno,
      exito: disponible,
      filtrosExportacion,
    });
  } catch (err) {
    // Fail-closed: si la escritura de auditoria de un intento FALLA, se
    // LANZA (nunca se devuelve un valor) -- ver cabecera del archivo
    // para el porque. El llamador (la ruta HTTP, FUERA de la
    // transaccion) traduce este error especifico a 503.
    logError("infra/investigacion/accesoInvestigador", err);
    throw new FalloRegistroAuditoriaError();
  }

  if (!disponible) {
    return { autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" };
  }

  return {
    autorizado: true,
    datasetVersion: {
      id: fila!.id,
      numero: fila!.numero,
      totalOrganizaciones: fila!.totalOrganizaciones,
      totalContribuciones: fila!.totalContribuciones,
      publicadoEn: fila!.publicadoEn,
    },
  };
}
