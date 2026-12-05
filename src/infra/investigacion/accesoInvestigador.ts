// Infraestructura — Incremento 6 (Investigacion), PR4: autorizacion de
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
// PR4): este modulo devuelve SOLO la identidad minima de la version
// (id/numero/manifiesto) para que una ruta confirme que puede proceder --
// nunca lee ni devuelve DatasetContribution. Esa lectura es del PR
// siguiente (PR5, endpoints).
//
// Nunca consulta hallazgos_expres_traza ni evaluaciones_expres_v2 --
// este modulo no tiene ninguna razon para tocarlas (opera enteramente
// sobre dataset_versiones/bitacora_acceso_investigador, ambas sin PII).
import { logError } from "../log";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxAccesoInvestigador = any;

export const ACCION_CONSULTAR_DATASET = "CONSULTAR_DATASET_INVESTIGADOR";

/** Motivo interno (bitacora, nunca expuesto tal cual al llamador externo)
 * -- util para que un operador que revise la bitacora entienda que paso,
 * sin que la ruta HTTP distinga sus respuestas por esto (ver cabecera del
 * archivo: "sin filtrar informacion"). */
export type MotivoInternoAcceso =
  | "AUTORIZADO"
  // Cubre tanto "no existe ninguna fila con ese id" como "el id no
  // corresponde en absoluto a un DatasetVersion" (un recurso fuera del
  // contrato de este modulo, p.ej. un id de otra entidad o un valor
  // arbitrario) -- la unica consulta que este modulo sabe hacer es
  // "buscar un DatasetVersion por id", asi que cualquier id que no
  // resuelva a uno cae aca, sin distincion -- fail-closed, sin oraculo
  // de enumeracion.
  | "NO_ENCONTRADO"
  | "ESTADO_NO_PUBLICADO"
  | "FALLO_REGISTRO_AUDITORIA";

export interface DatasetVersionParaInvestigador {
  readonly id: string;
  readonly numero: number;
  readonly manifiesto: unknown;
}

export type ResultadoAccesoDatasetInvestigador =
  | { readonly autorizado: true; readonly datasetVersion: DatasetVersionParaInvestigador }
  | { readonly autorizado: false; readonly codigoHttp: 404; readonly motivo: "DATASET_NO_DISPONIBLE" }
  | { readonly autorizado: false; readonly codigoHttp: 503; readonly motivo: "FALLO_REGISTRO_AUDITORIA" };

interface FilaDatasetVersion {
  readonly id: string;
  readonly numero: number;
  readonly estado: string;
  readonly manifiesto: unknown;
}

/**
 * Registro de auditoria -- SIEMPRE INSERT, nunca UPDATE/DELETE (append-
 * only, mismo criterio que ConsultaLog/Incremento 5). "filtrosUsados"
 * lleva solo metadatos de la decision (motivo interno, el id solicitado
 * truncado) -- NUNCA contenido del dataset, tokens, cookies ni secretos.
 * El id solicitado se guarda truncado/recortado deliberadamente: no es
 * PII, pero tampoco hace falta mas que un prefijo para que un operador
 * identifique el patron de un intento (p.ej. "recurso-fuera-de-contrato"
 * vs un cuid real).
 */
async function registrarIntento(
  tx: TxAccesoInvestigador,
  datos: {
    usuarioPlataformaId: string;
    datasetVersionId: string | null;
    datasetVersionIdSolicitado: string;
    motivoInterno: MotivoInternoAcceso;
    exito: boolean;
  },
): Promise<void> {
  await tx.bitacoraAccesoInvestigador.create({
    data: {
      usuarioPlataformaId: datos.usuarioPlataformaId,
      datasetVersionId: datos.datasetVersionId,
      accion: ACCION_CONSULTAR_DATASET,
      filtrosUsados: {
        exito: datos.exito,
        motivo: datos.motivoInterno,
        datasetVersionIdSolicitado: datos.datasetVersionIdSolicitado.slice(0, 64),
      },
    },
  });
}

async function buscarDatasetVersion(
  tx: TxAccesoInvestigador,
  datasetVersionId: string,
): Promise<FilaDatasetVersion | null> {
  return tx.datasetVersion.findUnique({
    where: { id: datasetVersionId },
    select: { id: true, numero: true, estado: true, manifiesto: true },
  });
}

/**
 * Punto de entrada principal para PR5: dado un usuarioPlataformaId YA
 * autenticado y autorizado por rol (ver requireInvestigadorRuta()), y el
 * id de DatasetVersion solicitado, decide acceso y deja constancia del
 * intento. Fail-closed en DOS sentidos: (1) cualquier estado que no sea
 * exactamente PUBLICADO (inexistente, BORRADOR, RETIRADO, o cualquier
 * otra cosa) deniega con el MISMO codigo/motivo externo, nunca distingue;
 * (2) si el registro de auditoria de un acceso QUE SERIA autorizado
 * falla, el resultado se convierte en denegado -- nunca se concede
 * acceso sin dejar constancia.
 */
export async function autorizarAccesoDatasetInvestigador(
  tx: TxAccesoInvestigador,
  usuarioPlataformaId: string,
  datasetVersionIdSolicitado: string,
): Promise<ResultadoAccesoDatasetInvestigador> {
  let fila: FilaDatasetVersion | null;
  try {
    fila = await buscarDatasetVersion(tx, datasetVersionIdSolicitado);
  } catch {
    // Un id con formato invalido (p.ej. no-cuid) puede hacer que la
    // consulta misma lance en vez de devolver null, segun el driver --
    // se trata exactamente igual que "no encontrado": fail-closed, sin
    // distinguir de cara afuera.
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
      datasetVersionIdSolicitado,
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
    // (ruta HTTP, PR5) decide si reintentar la solicitud completa.
    logError("infra/investigacion/accesoInvestigador", err);
    return { autorizado: false, codigoHttp: 503, motivo: "FALLO_REGISTRO_AUDITORIA" };
  }

  if (!disponible) {
    return { autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" };
  }

  return {
    autorizado: true,
    datasetVersion: { id: fila!.id, numero: fila!.numero, manifiesto: fila!.manifiesto },
  };
}
