// Infraestructura de cliente -- helpers puros para el formulario de
// captura de PreguntaSugerida posterior al resultado (Incremento 6,
// I6-01/I6-02, matriz v11). Reutiliza el contrato YA VIGENTE de
// POST /api/question-suggestions (./schema, Incremento 6 PR5) como
// UNICA fuente del catalogo de razones y de los limites de longitud --
// nunca redefine ninguno de los dos por separado, para que el cliente y
// el servidor jamas puedan desincronizarse.
import {
  crearSugerenciaPreguntaSchema,
  type CrearSugerenciaPreguntaInput,
} from "@/app/api/question-suggestions/schema";

export const RAZONES_PREGUNTA_SUGERIDA = crearSugerenciaPreguntaSchema.shape.razon.options;

export type RazonPreguntaSugerida = (typeof RAZONES_PREGUNTA_SUGERIDA)[number];

// Los "??" de abajo son un respaldo defensivo, nunca la fuente real: si
// la introspeccion de zod alguna vez dejara de exponer estos limites,
// el formulario seguiria funcionando con el limite HOY vigente en
// ./schema.ts en vez de reventar -- pero mientras la introspeccion siga
// disponible (confirmado en esta ronda con la version de zod instalada,
// 4.6.7), la fuente real sigue siendo el propio esquema.
export const LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA =
  crearSugerenciaPreguntaSchema.shape.texto.maxLength ?? 500;
export const LONGITUD_MAXIMA_ROL_SUGERIDO =
  crearSugerenciaPreguntaSchema.shape.rolSugerido.unwrap().maxLength ?? 200;
export const LONGITUD_MAXIMA_DECISION_AYUDA =
  crearSugerenciaPreguntaSchema.shape.decisionAyuda.unwrap().maxLength ?? 1000;

export interface CamposFormularioPreguntaSugerida {
  texto: string;
  razon: RazonPreguntaSugerida;
  rolSugerido: string;
  decisionAyuda: string;
  // Nunca se muestra como dato editable: siempre viene del resultado ya
  // cargado (evaluacionId de la URL), nunca de un input del formulario.
  evaluacionExpresV2Id?: string;
}

/**
 * Construye el payload EXACTO a enviar al servidor -- recorta espacios
 * en los 4 campos de texto y omite por completo cualquier campo
 * opcional que quede vacio tras recortar (nunca lo envia como cadena
 * vacia: el esquema del servidor lo rechazaria con 400 por .min(1)).
 * Devuelve null si el texto obligatorio queda vacio tras recortar
 * espacios -- el llamador nunca debe hacer fetch en ese caso
 * (validacion local, sin red).
 *
 * El tipo de retorno es CrearSugerenciaPreguntaInput (inferido del
 * MISMO esquema Zod que valida en el servidor) -- estructuralmente no
 * puede incluir estado/curadorId/contextoSnapshot/tenantId ni ningun
 * otro campo: TypeScript rechazaria agregar una clave que el tipo no
 * declara.
 */
export function construirPayloadPreguntaSugerida(
  campos: CamposFormularioPreguntaSugerida,
): CrearSugerenciaPreguntaInput | null {
  const texto = campos.texto.trim();
  if (texto.length === 0) return null;

  const rolSugerido = campos.rolSugerido.trim();
  const decisionAyuda = campos.decisionAyuda.trim();
  const evaluacionExpresV2Id = campos.evaluacionExpresV2Id?.trim();

  return {
    texto,
    razon: campos.razon,
    ...(rolSugerido.length > 0 ? { rolSugerido } : {}),
    ...(decisionAyuda.length > 0 ? { decisionAyuda } : {}),
    ...(evaluacionExpresV2Id && evaluacionExpresV2Id.length > 0 ? { evaluacionExpresV2Id } : {}),
  };
}
