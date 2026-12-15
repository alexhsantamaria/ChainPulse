// Infraestructura publica -- Incremento 6, ampliacion de filtros de
// Investigacion (I6-14/I6-21/I6-23, requerimiento ampliado 2026-12-15).
// Funcion pura sobre datos ya leidos de Prisma (mismo criterio que
// construirRespuestasV2.ts): resuelve el valor de la subpregunta
// Q5-fuente (tecnologia/fuente de datos declarada, MVP-DEFINITIVO.md
// Seccion 13 principio 7 de V2: "SAP/ERP/Excel/WMS/TMS/APS son contexto
// declarado -- subpregunta no puntuable de Q5, Incremento 2") a partir
// de la lista de PreguntaVersion de la CuestionarioVersion vigente y las
// Respuesta ya guardadas de esta evaluacion.
//
// Deliberadamente usa opcionSeleccionada (codigo cerrado, ver
// prisma/seedCuestionarioV2.ts: sap_erp/excel/wms_tms_aps/
// correo_mensajeria/varios_sistemas/sin_fuente_definida) y NUNCA
// contextoLibre -- ese es texto libre de otra subpregunta de Q5, fuera
// del alcance de este filtro (dato no identificable solo en la medida en
// que sea un codigo cerrado, el mismo criterio que ya aplica a sector/
// rangoTamano/rolParticipante en este pipeline).
import type { PreguntaVersionDb, RespuestaDb } from "./construirRespuestasV2";

export const CODIGO_PREGUNTA_TECNOLOGIA = "Q5-fuente" as const;

export function extraerTecnologia(
  preguntasVersion: readonly PreguntaVersionDb[],
  respuestas: readonly RespuestaDb[],
): string | null {
  const pregunta = preguntasVersion.find((p) => p.codigo === CODIGO_PREGUNTA_TECNOLOGIA);
  if (!pregunta) return null;
  const respuesta = respuestas.find((r) => r.preguntaVersionId === pregunta.id);
  return respuesta?.opcionSeleccionada ?? null;
}
