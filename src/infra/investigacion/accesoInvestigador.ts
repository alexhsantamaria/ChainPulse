// Infraestructura — Incremento 6 (Investigacion), PR4/PR5: autorizacion de
// acceso a un DatasetVersion para el actor INVESTIGADOR + bitacora de
// acceso (MVP-DEFINITIVO.md Seccion 9, "Auditoria de acceso a datos de
// investigacion"; PLAN-DE-TRABAJO.md, bloque "Incremento 6").
//
// Reutiliza requireInvestigadorRuta() (src/infra/auth/sessionPlataforma.ts)
// para la capa de SESION/ROL (401/403) -- este archivo solo cubre la capa
// siguiente: dado un UsuarioPlataforma ya autenticado con rol
// INVESTIGADOR, decide si puede ver un DatasetVersion concreto (404
// generico si no existe o no esta PUBLICADO -- nunca distingue las dos
// cosas de cara afuera, para no dar un oraculo de enumeracion) y deja
// constancia de CADA intento (exito o rechazo) en
// BitacoraAccesoInvestigador.
//
// "Mantener separacion entre autorizacion y lectura del dataset" (Alex,
// PR4): este modulo devuelve SOLO metadatos agregados y no sensibles de
// la version (id/numero/totales/publicadoEn) para que una ruta confirme
// que puede proceder -- nunca lee ni devuelve DatasetContribution, ni el
// "manifiesto" interno (checkpoint/reclamo/metricas operativas del job de
// construccion, PR3 -- nunca para el investigador). Esa lectura de
// contribuciones es de un PR posterior (lectura agregada de datos, fuera
// de alcance).
//
// CORRECCION (Alex, PR5): "solicitar exportacion" NUNCA concede acceso
// todavia, ni siquiera cuando el dataset es elegible (PUBLICADO) --
// mientras no exista un modelo persistente/idempotente para el ESTADO
// de una solicitud de exportacion (pendiente de autorizacion, ver
// solicitudExportacion.ts), la funcionalidad en si NO esta disponible.
// Por eso accion=ACCION_SOLICITAR_EXPORTACION tiene una rama propia mas
// abajo (motivoInterno="NO_DISPONIBLE", 501) que NUNCA llega a
// "autorizado:true", aunque el dataset exista y este publicado -- "el
// dataset es elegible" y "la exportacion esta disponible" son dos
// preguntas distintas, y esta funcion nunca confunde la primera por la
// segunda.
//
// Nunca consulta hallazgos_expres_traza ni evaluaciones_expres_v2 --
// este modulo no tiene ninguna razon para tocarlas (opera enteramente
// sobre dataset_versiones/bitacora_acceso_investigador, ambas sin PII).
//
// PR5 -- cambio de clave de busqueda, de "id" (cuid interno) a "numero"
// (el entero secuencial publico de DatasetVersion.numero): la ruta
// GET /api/research/datasets/[version] (PR5) identifica la version por
// su "numero" humano ("version 3"), nunca por un identificador opaco de
// fila -- un investigador no tiene, ni deberia necesitar, el cuid interno.
// El contrato de autorizacion/auditoria/fail-closed es exactamente el
// mismo que en PR4, solo cambia la columna de busqueda.
import { logError } from "../log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxAccesoInvestigador = any;

/** Catalogo cerrado de acciones auditadas (PR4 dejaba el campo "accion" de
 * BitacoraAccesoInvestigador como String libre a proposito -- "no un enum
 * de Prisma todavia -- se cierra en el PR de endpoints si conviene",
 * comentario de schema.prisma -- PR5 es ese PR: cierra el catalogo aqui,
 * en dominio/infra, sin tocar el schema). */
export const ACCION_CONSULTAR_DATASET = "CONSULTAR_DATASET_INVESTIGADOR";
export const ACCION_SOLICITAR_EXPORTACION = "SOLICITAR_EXPORTACION_INVESTIGADOR";

/** Motivo interno (bitacora, nunca expuesto tal cual al llamador externo)
 * -- util para que un operador que revise la bitacora entienda que paso,
 * sin que la ruta HTTP distinga sus respuestas por esto (ver cabecera del
 * archivo: "sin filtrar informacion"). */
export type MotivoInternoAcceso =
  | "AUTORIZADO"
  // Cubre tanto "no existe ninguna fila con ese numero" como "el numero
  // no corresponde en absoluto a un DatasetVersion" (un recurso fuera del
  // contrato de este modulo, p.ej. un numero que nunca se publico o un
  // valor arbitrario) -- la unica consulta que este modulo sabe hacer es
  // "buscar un DatasetVersion por numero", asi que cualquier numero que
  // no resuelva a uno cae aca, sin distincion -- fail-closed, sin oraculo
  // de enumeracion.
  | "NO_ENCONTRADO"
  | "ESTADO_NO_PUBLICADO"
  | "FALLO_REGISTRO_AUDITORIA"
  // PR5 (correccion de Alex) -- el dataset ES elegible (PUBLICADO) pero
  // la FUNCIONALIDAD solicitada (exportacion) todavia no existe: nunca
  // se mezcla con ESTADO_NO_PUBLICADO (que es sobre el dataset, no sobre
  // la funcionalidad), ni con AUTORIZADO (que implicaria que algo se
  // concedio).
  | "NO_DISPONIBLE";

export interface DatasetVersionParaInvestigador {
  readonly id: string;
  readonly numero: number;
  readonly totalOrganizaciones: number;
  readonly totalContribuciones: number;
  readonly publicadoEn: Date | null;
}

export type ResultadoAccesoDatasetInvestigador =
  | { readonly autorizado: true; readonly datasetVersion: DatasetVersionParaInvestigador }
  | { readonly autorizado: false; readonly codigoHttp: 404; readonly motivo: "DATASET_NO_DISPONIBLE" }
  // PR5 (correccion de Alex): "solicitar exportacion" sobre un dataset
  // elegible nunca concede nada todavia -- 501, nunca 202/200, y el
  // cuerpo nunca afirma que la solicitud fue aceptada, encolada o
  // persistida (ver research/datasets/[version]/export/route.ts).
  | { readonly autorizado: false; readonly codigoHttp: 501; readonly motivo: "EXPORTACION_NO_DISPONIBLE" }
  | { readonly autorizado: false; readonly codigoHttp: 503; readonly motivo: "FALLO_REGISTRO_AUDITORIA" };

interface FilaDatasetVersion {
  readonly id: string;
  readonly numero: number;
  readonly estado: string;
  readonly totalOrganizaciones: number;
  readonly totalContribuciones: number;
  readonly publicadoEn: Date | null;
}

/**
 * Registro de auditoria -- SIEMPRE INSERT, nunca UPDATE/DELETE (append-
 * only, mismo criterio que ConsultaLog/Incremento 5). "filtrosUsados"
 * lleva solo metadatos de la decision (motivo interno, el numero
 * solicitado) -- NUNCA contenido del dataset, tokens, cookies ni
 * secretos.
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
 * Punto de entrada principal para las rutas de investigador (PR5): dado
 * un usuarioPlataformaId YA autenticado y autorizado por rol (ver
 * requireInvestigadorRuta()), y el "numero" de DatasetVersion solicitado,
 * decide acceso y deja constancia del intento. `accion` identifica QUE
 * tipo de intento es (consulta de lectura vs. solicitud de exportacion,
 * PR5) para que la bitacora distinga ambos catalogos sin duplicar esta
 * funcion -- por defecto, una consulta de lectura simple.
 *
 * Fail-closed en DOS sentidos: (1) cualquier estado que no sea
 * exactamente PUBLICADO (inexistente, BORRADOR, RETIRADO, o cualquier
 * otra cosa) deniega con el MISMO codigo/motivo externo, nunca distingue;
 * (2) si el registro de auditoria de un acceso QUE SERIA autorizado
 * falla, el resultado se convierte en denegado -- nunca se concede
 * acceso sin dejar constancia.
 */
export async function autorizarAccesoDatasetInvestigador(
  tx: TxAccesoInvestigador,
  usuarioPlataformaId: string,
  numeroSolicitado: number,
  accion: string = ACCION_CONSULTAR_DATASET,
): Promise<ResultadoAccesoDatasetInvestigador> {
  let fila: FilaDatasetVersion | null;
  try {
    fila = await buscarDatasetVersionPorNumero(tx, numeroSolicitado);
  } catch {
    // Un numero con formato invalido a nivel de driver (infrecuente, Zod
    // ya valida "entero positivo" antes de llegar aca) puede hacer que la
    // consulta misma lance en vez de devolver null -- se trata
    // exactamente igual que "no encontrado": fail-closed, sin distinguir
    // de cara afuera.
    fila = null;
  }

  const datasetElegible = fila !== null && fila.estado === "PUBLICADO";

  // PR5 (correccion de Alex): SOLICITAR_EXPORTACION nunca llega a
  // "disponible" aunque el dataset sea elegible -- la funcionalidad de
  // exportacion en si no existe todavia (sin modelo persistente/
  // idempotente de estado, ver solicitudExportacion.ts).
  const funcionalidadNoDisponible = datasetElegible && accion === ACCION_SOLICITAR_EXPORTACION;

  const disponible = datasetElegible && !funcionalidadNoDisponible;

  const motivoInterno: MotivoInternoAcceso = disponible
    ? "AUTORIZADO"
    : funcionalidadNoDisponible
      ? "NO_DISPONIBLE"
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
    });
  } catch (err) {
    // Fail-closed (regla explicita de Alex, PR4): si la escritura de
    // auditoria de un intento FALLA, el acceso se deniega sin importar
    // lo que la decision de arriba hubiera sido -- nunca se concede
    // acceso sin poder confirmar que quedo registrado. Se registra el
    // error via logError (sanitizado, sin volcar el error crudo a
    // ningun dato persistido) pero no se reintenta aca -- el llamador
    // (ruta HTTP) decide si reintentar la solicitud completa.
    logError("infra/investigacion/accesoInvestigador", err);
    return { autorizado: false, codigoHttp: 503, motivo: "FALLO_REGISTRO_AUDITORIA" };
  }

  if (funcionalidadNoDisponible) {
    return { autorizado: false, codigoHttp: 501, motivo: "EXPORTACION_NO_DISPONIBLE" };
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
