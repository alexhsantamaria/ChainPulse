// Infraestructura publica -- I6-24/I6-25 (2026-12-16, chainpulse/diseno-
// i6-24-i6-25-citas-cualitativas-2026-12-16.md, en el Proyecto). Funcion
// pura sobre datos ya leidos de Prisma (mismo criterio que
// extraerTecnologia.ts): resuelve el texto libre de la pregunta no
// puntuable de citas cualitativas (Q8-cualitativo, creada por un curador
// desde la UI de RF20 -- no existe todavia en el cuestionario inicial,
// esta funcion simplemente no encuentra nada hasta que se cree) a partir
// de la lista de PreguntaVersion de la CuestionarioVersion vigente y las
// Respuesta ya guardadas de esta evaluacion.
//
// Deliberadamente usa contextoLibre (texto libre) -- a diferencia de
// extraerTecnologia.ts, que deliberadamente NUNCA lo usa para esa otra
// pregunta. Aqui es exactamente lo que se quiere capturar (la decision
// de producto de I6-24/I6-25 es justamente exponer texto libre,
// redactado, con revision humana obligatoria -- ver el modulo que llama
// a esta funcion para el resto del pipeline de seguridad).
//
// Tipos propios y minimos (NO PreguntaVersionDb/RespuestaDb de
// construirRespuestasV2.ts) -- esta funcion no le importa nada del
// scoring del motor v2 (dimension/esNoPuntuable/opciones/noSabe), solo
// dos columnas que esos tipos compartidos no declaran (RespuestaDb no
// incluye contextoLibre, a proposito: extraerTecnologia.ts nunca lo
// necesita). Los objetos reales que Prisma devuelve ya tienen estas
// columnas de sobra -- esto es un subconjunto, nunca un tipo
// incompatible.
export interface PreguntaVersionConCodigo {
  id: string;
  codigo: string;
}

export interface RespuestaConContextoLibre {
  preguntaVersionId: string;
  contextoLibre: string | null;
}

export const CODIGO_PREGUNTA_CITA_CUALITATIVA = "Q8-cualitativo" as const;

/**
 * Devuelve el texto libre (sin redactar) de la respuesta a la pregunta de
 * citas cualitativas, o null si esa pregunta no existe en esta version
 * del cuestionario, o si esta evaluacion no la respondio con texto libre
 * (opcionSeleccionada/noSabe tambien son respuestas validas para una
 * pregunta no puntuable -- solo contextoLibre cuenta aqui).
 */
export function extraerCitaCualitativaPendiente(
  preguntasVersion: readonly PreguntaVersionConCodigo[],
  respuestas: readonly RespuestaConContextoLibre[],
): string | null {
  const pregunta = preguntasVersion.find((p) => p.codigo === CODIGO_PREGUNTA_CITA_CUALITATIVA);
  if (!pregunta) return null;
  const respuesta = respuestas.find((r) => r.preguntaVersionId === pregunta.id);
  return respuesta?.contextoLibre ?? null;
}
