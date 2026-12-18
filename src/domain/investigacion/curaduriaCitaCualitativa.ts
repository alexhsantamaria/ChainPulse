// Dominio — I6-24/I6-25, capa 4 (infra/endpoints de curaduria):
// contrato de entrada de GET /api/plataforma/citas-cualitativas
// (listado), PATCH /api/plataforma/citas-cualitativas/[id] (editar) y
// POST /api/plataforma/citas-cualitativas/[id]/transicion (aprobar/
// rechazar). Mismo criterio exacto que
// curaduriaPreguntaSugerida.ts (P1): .strict() en toda query/body,
// nunca un campo adicional silenciado.
//
// ESTADOS_CITA_CUALITATIVA refleja EXACTAMENTE el enum
// EstadoCitaCualitativa de prisma/schema.prisma (capa 1, commit
// 5903365) -- un catalogo separado, nunca reutiliza
// ESTADOS_PREGUNTA_SUGERIDA (son dos maquinas de estado distintas, sin
// relacion entre si).
import { z } from "zod";
import { DIMENSIONES_SEGMENTO_CITA } from "./segmentoCitaCualitativa";

export const ESTADOS_CITA_CUALITATIVA = ["PENDIENTE_REVISION", "PUBLICADA", "RECHAZADA"] as const;

export type EstadoCitaCualitativa = (typeof ESTADOS_CITA_CUALITATIVA)[number];

/** 20/100 -- mismos limites que LIMITE_LISTADO_PREGUNTAS_SUGERIDAS_*
 * (curaduriaPreguntaSugerida.ts), mismo criterio de no devolver una
 * tabla sin limite. */
export const LIMITE_LISTADO_CITAS_CUALITATIVAS_PREDETERMINADO = 20;
export const LIMITE_LISTADO_CITAS_CUALITATIVAS_MAXIMO = 100;

export const listarCitasCualitativasQuerySchema = z
  .object({
    estado: z.enum(ESTADOS_CITA_CUALITATIVA).optional(),
    page: z.coerce.number().int().min(1).max(1_000_000).optional().default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(LIMITE_LISTADO_CITAS_CUALITATIVAS_MAXIMO)
      .optional()
      .default(LIMITE_LISTADO_CITAS_CUALITATIVAS_PREDETERMINADO),
  })
  .strict();

export type ListarCitasCualitativasQuery = z.infer<typeof listarCitasCualitativasQuerySchema>;

/** PATCH completo -- el curador reenvia el estado editado completo
 * (texto + segmento) en cada llamada, nunca un merge parcial silencioso
 * sobre lo que ya existe (mismo criterio "fallar cerrado" que el resto
 * del dominio: un cliente que solo quiere cambiar el texto igual debe
 * reafirmar el segmento tal como esta, o null si no tiene). Mismo
 * .refine() de segmentoCitaCualitativaSchema, inlineado aqui porque zod
 * no compone dos `.strict()` con `.refine()` propios via `.extend()`
 * sin perder el refine original.
 *
 * SOLO permitido mientras la cita sigue en PENDIENTE_REVISION -- la capa
 * de infra (editarCitaCualitativaCurador) lo exige con el mismo
 * mecanismo de concurrencia optimista que transicionarCitaCualitativa
 * Curador, nunca confiando solo en este schema. */
export const editarCitaCualitativaSchema = z
  .object({
    textoRedactado: z.string().trim().min(1).max(2_000),
    dimensionSegmento: z.enum(DIMENSIONES_SEGMENTO_CITA).nullable(),
    valorSegmento: z.string().trim().min(1).max(120).nullable(),
  })
  .strict()
  .refine((datos) => (datos.dimensionSegmento === null) === (datos.valorSegmento === null), {
    message:
      "dimensionSegmento y valorSegmento deben estar ambos presentes o ambos ausentes -- mismo " +
      "criterio de segmentoCitaCualitativaSchema (dominio puro, capa 2).",
    path: ["valorSegmento"],
  });

export type EditarCitaCualitativaInput = z.infer<typeof editarCitaCualitativaSchema>;

/** `estadoNuevo` obligatorio -- unico proposito del endpoint, mismo
 * criterio que transicionarPreguntaSugeridaSchema: nunca acepta
 * curadorId, revisadaEn ni ningun metadato interno desde el cliente. */
export const transicionarCitaCualitativaSchema = z
  .object({
    estadoNuevo: z.enum(ESTADOS_CITA_CUALITATIVA),
  })
  .strict();

export type TransicionarCitaCualitativaInput = z.infer<typeof transicionarCitaCualitativaSchema>;
