// Dominio — P1 (flujo seguro de PreguntaSugerida para curador): contrato
// de entrada de GET /api/plataforma/preguntas-sugeridas (listado) y de
// POST /api/plataforma/preguntas-sugeridas/[id]/transicion.
//
// Reutiliza ESTADOS_PREGUNTA_SUGERIDA de ./seguimientoPregunta (PR6,
// Investigador) en vez de redefinirlo -- un solo catalogo de estados
// para todo el dominio de PreguntaSugerida, nunca dos arreglos que
// puedan desincronizarse.
//
// Mismo criterio de "rechazar campos adicionales" que
// crearSeguimientoPreguntaSchema (seguimientoPregunta.ts): ambos
// schemas de abajo usan .strict() -- un cliente que envia un campo que
// este contrato no declara (query o body) recibe 400, nunca una lectura
// o escritura silenciosa que lo ignora.
import { z } from "zod";
import { ESTADOS_PREGUNTA_SUGERIDA } from "./seguimientoPregunta";

/** 20 -- generoso para una pantalla de listado de curaduria sin devolver
 * una tabla sin limite (mismo criterio que
 * LIMITE_LISTADO_OTIF_PREDETERMINADO, src/app/api/kpis/otif/
 * observaciones/route.ts). */
export const LIMITE_LISTADO_PREGUNTAS_SUGERIDAS_PREDETERMINADO = 20;

/** 100 -- techo explicito para `?limit=`, para que un cliente no pueda
 * pedir una pagina arbitrariamente grande y saltarse el proposito de
 * paginar. */
export const LIMITE_LISTADO_PREGUNTAS_SUGERIDAS_MAXIMO = 100;

// .strict() aplica tambien a la query: un parametro desconocido en la
// URL (`?foo=bar`) se rechaza con 400 en vez de ignorarse en silencio.
export const listarPreguntasSugeridasQuerySchema = z
  .object({
    estado: z.enum(ESTADOS_PREGUNTA_SUGERIDA).optional(),
    page: z.coerce.number().int().min(1).max(1_000_000).optional().default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(LIMITE_LISTADO_PREGUNTAS_SUGERIDAS_MAXIMO)
      .optional()
      .default(LIMITE_LISTADO_PREGUNTAS_SUGERIDAS_PREDETERMINADO),
  })
  .strict();

export type ListarPreguntasSugeridasQuery = z.infer<typeof listarPreguntasSugeridasQuerySchema>;

// A diferencia de crearSeguimientoPreguntaSchema (estadoNuevo opcional,
// porque una nota de seguimiento puede no cambiar el estado),
// `estadoNuevo` aqui es OBLIGATORIO: el unico proposito de este
// endpoint es transicionar -- nunca acepta curadorId, estadoAnterior,
// createdAt ni ningun metadato interno desde el cliente (los fija
// siempre el servidor, igual que en follow-ups).
export const transicionarPreguntaSugeridaSchema = z
  .object({
    estadoNuevo: z.enum(ESTADOS_PREGUNTA_SUGERIDA),
  })
  .strict();

export type TransicionarPreguntaSugeridaInput = z.infer<typeof transicionarPreguntaSugeridaSchema>;
