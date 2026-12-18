// Infraestructura -- Incremento 6 (Investigacion), PR9 (UI del
// investigador): dos lecturas de LISTADO (mas dos de I6-19, agregadas
// 2026-12-16, ver su propio comentario mas abajo), puramente aditivas, que NO
// existian en ningun PR anterior (PR1-PR8 solo exponen "consultar UNA
// fila por clave ya conocida" -- GET /api/research/datasets/[version] por
// numero, GET /api/research/exports/[id] por id -- nunca un listado).
//
// Auditoria antes de escribir este archivo (PR9): grep de "listar"/
// "Listar" en src/infra/investigacion y src/domain/investigacion no
// encontro ninguna funcion existente. Sin un listado, la pantalla de
// datasets (alcance #2 de PR9) y la de "mis solicitudes" (#5) no tienen
// forma de mostrar NADA la primera vez que el investigador entra (antes
// de conocer un numero de dataset o un id de solicitud) -- un hueco real
// de alcance, no un contrato roto.
//
// Decision de diseño (documentada en el informe de entrega de PR9, no
// una decision unilateral silenciosa): estas funciones NO son una ruta
// HTTP nueva ni modifican ninguna de las ya fusionadas -- son el MISMO
// patron ya establecido por listarCuestionarios() (src/infra/rf20/
// consultas.ts): una funcion de lectura pura, sin autorizacion propia,
// que un Server Component llama DIRECTO (nunca por fetch a su propia
// API) porque la pagina que lo envuelve ya aplico el guard de rol
// (requireInvestigadorOrRedirect(), sessionPlataforma.ts) ANTES de
// llamarla. Ninguna via para otro rol invocarla sin pasar por ese guard.
//
// Ninguna de las dos escribe en BitacoraAccesoInvestigador: un LISTADO de
// metadatos ya publicos (numero/totales/fecha de un DatasetVersion
// PUBLICADO; estado/formato/fecha de las PROPIAS solicitudes del
// investigador) no es "consultar el contenido de un dataset" (esa accion
// SI se audita, sin cambios, en accesoInvestigador.ts/
// autorizarAccesoDatasetInvestigador -- PR4/PR5/PR6, invocada por la
// pagina de detalle de PR9, nunca por este archivo). Mismo criterio que
// listarCuestionarios(), que tampoco audita.
//
// DatasetVersion/SolicitudExportacionInvestigador no estan en
// TENANT_SCOPED_MODELS (grep confirmado, PR1/PR5b) -- no tienen RLS de
// tenant, asi que el cliente `prisma` normal (sin SECURITY DEFINER) ya
// puede leerlas; no hay necesidad de una funcion SQL nueva para esto.
import { prisma } from "../prisma/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxAccesoInvestigador (accesoInvestigador.ts): engineType="client" (ADR-0003) tipa PrismaClient como any en este entorno.
type ClienteLecturaInvestigador = any;

export interface DatasetVersionPublicadoListado {
  readonly numero: number;
  readonly totalOrganizaciones: number;
  readonly totalContribuciones: number;
  readonly publicadoEn: Date | null;
}

/**
 * Lista TODOS los DatasetVersion en estado PUBLICADO, mas recientes
 * primero. Shape cerrado -- nunca id interno (cuid), manifiesto,
 * construidoPorJobId ni retiradoEn (mismo criterio de "shape publico
 * explicito" que el resto de Investigacion). Usado SOLO por
 * src/app/plataforma/investigador/datasets/page.tsx, detras de
 * requireInvestigadorOrRedirect().
 */
export async function listarDatasetVersionesPublicadas(
  cliente: ClienteLecturaInvestigador = prisma,
): Promise<DatasetVersionPublicadoListado[]> {
  return cliente.datasetVersion.findMany({
    where: { estado: "PUBLICADO" },
    select: {
      numero: true,
      totalOrganizaciones: true,
      totalContribuciones: true,
      publicadoEn: true,
    },
    orderBy: { numero: "desc" },
  });
}

export interface SolicitudExportacionListada {
  readonly id: string;
  readonly estado: string;
  readonly formato: string;
  readonly createdAt: Date;
  readonly datasetVersionNumero: number;
}

/**
 * Lista las solicitudes de exportacion PROPIAS de un investigador (nunca
 * de otro -- `usuarioPlataformaId` es un filtro `where`, no un parametro
 * de confianza del cliente), mas recientes primero. Shape cerrado --
 * mismo criterio que SolicitudExportacionParaInvestigador
 * (solicitudExportacion.ts): nunca datasetVersionId interno,
 * objetoStorageKey, errorSanitizado ni proposito (el investigador ya
 * conoce su propio proposito; no hace falta reenviarlo en el listado).
 * Usado SOLO por src/app/plataforma/investigador/solicitudes/page.tsx,
 * detras de requireInvestigadorOrRedirect().
 */
export async function listarSolicitudesExportacionInvestigador(
  usuarioPlataformaId: string,
  cliente: ClienteLecturaInvestigador = prisma,
): Promise<SolicitudExportacionListada[]> {
  const filas = await cliente.solicitudExportacionInvestigador.findMany({
    where: { usuarioPlataformaId },
    select: {
      id: true,
      estado: true,
      formato: true,
      createdAt: true,
      datasetVersion: { select: { numero: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return filas.map((fila: { id: string; estado: string; formato: string; createdAt: Date; datasetVersion: { numero: number } }) => ({
    id: fila.id,
    estado: fila.estado,
    formato: fila.formato,
    createdAt: fila.createdAt,
    datasetVersionNumero: fila.datasetVersion.numero,
  }));
}


// I6-19 (2026-12-16, matriz v12 S14.2 "Confirmacion o contradiccion
// posterior"): tercera lectura de este archivo, mismo patron que las dos
// de arriba -- PreguntaSugerida tampoco esta en TENANT_SCOPED_MODELS
// (UsuarioPlataforma/PreguntaSugerida son actores/datos de plataforma,
// no de tenant), asi que el cliente `prisma` normal es correcto aqui
// tambien. El backend de I6-19 (veredicto CONFIRMA/CONTRADICE, POST
// /api/follow-ups) ya existia desde antes de esta sesion; lo que
// faltaba era una pantalla para que el investigador llegue a una
// PreguntaSugerida concreta antes de poder enviarle un seguimiento --
// estas dos funciones son esa lectura, usadas SOLO por
// src/app/plataforma/investigador/preguntas-sugeridas/{page,[id]/page}.tsx,
// detras del mismo guard de layout.tsx que el resto de esta subrama.
//
// SIEMPRE filtran por estado=APROBADA -- un investigador nunca debe ver
// el trabajo en progreso del curador (RECIBIDA/AGRUPADA/CANDIDATA/
// EN_PRUEBA) ni sugerencias ya descartadas (RECHAZADA/ESPECIALIZADA); a
// diferencia de listarPreguntasSugeridasCurador
// (curaduriaPreguntaSugerida.ts), que SI acepta `estado` desde la query
// porque ese es trabajo exclusivo de CURADOR_METODOLOGICO. Ninguna de
// las dos funciones de abajo acepta un parametro de estado -- el filtro
// esta fijo en la consulta, nunca en una validacion aparte que se pueda
// olvidar.
//
// Shape cerrado propio (PreguntaSugeridaAprobadaListada), nunca
// reutilizando PreguntaSugeridaListadaCurador de
// curaduriaPreguntaSugerida.ts -- mismo criterio de separacion por actor
// que el resto de este archivo (cada rol tiene su propio modulo de
// lectura, nunca un shape compartido entre curador e investigador aunque
// los campos coincidan hoy).
export interface PreguntaSugeridaAprobadaListada {
  readonly id: string;
  readonly texto: string;
  readonly razon: string;
  readonly rolSugerido: string | null;
  readonly decisionAyuda: string | null;
  readonly createdAt: Date;
  readonly estadoCambiadoEn: Date | null;
}

const SELECT_PREGUNTA_SUGERIDA_APROBADA_INVESTIGADOR = {
  id: true,
  texto: true,
  razon: true,
  rolSugerido: true,
  decisionAyuda: true,
  createdAt: true,
  estadoCambiadoEn: true,
} as const;

/**
 * Lista TODAS las PreguntaSugerida en estado APROBADA, mas recientes
 * primero -- mismo criterio de "sin paginar" que
 * listarDatasetVersionesPublicadas (volumen esperado bajo; si crece,
 * paginar es un cambio aislado a esta funcion). Usado SOLO por
 * preguntas-sugeridas/page.tsx.
 */
export async function listarPreguntasSugeridasAprobadas(
  cliente: ClienteLecturaInvestigador = prisma,
): Promise<PreguntaSugeridaAprobadaListada[]> {
  return cliente.preguntaSugerida.findMany({
    where: { estado: "APROBADA" },
    select: SELECT_PREGUNTA_SUGERIDA_APROBADA_INVESTIGADOR,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

/**
 * Detalle de UNA PreguntaSugerida, solo si esta en estado APROBADA --
 * `null` si no existe, si esta en otro estado, o si el id tiene formato
 * invalido a nivel de driver (mismo fail-closed "sin oraculo de
 * enumeracion" que obtenerCitaCualitativaCuradorPorId/
 * obtenerPreguntaSugeridaCuradorPorId): un investigador que adivina el
 * id de una sugerencia RECHAZADA o todavia EN_PRUEBA recibe el mismo
 * 404/notFound() que un id que no existe, nunca una pista de que la
 * fila existe en otro estado. Usado SOLO por preguntas-sugeridas/[id]/
 * page.tsx.
 */
export async function obtenerPreguntaSugeridaAprobadaPorId(
  id: string,
  cliente: ClienteLecturaInvestigador = prisma,
): Promise<PreguntaSugeridaAprobadaListada | null> {
  try {
    return await cliente.preguntaSugerida.findUnique({
      where: { id, estado: "APROBADA" },
      select: SELECT_PREGUNTA_SUGERIDA_APROBADA_INVESTIGADOR,
    });
  } catch {
    return null;
  }
}
