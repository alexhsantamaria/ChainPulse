// I6-24/I6-25 -- capa 2 del plan de construccion (chainpulse/diseno-i6-24-
// i6-25-citas-cualitativas-2026-12-16.md, en el Proyecto). Dominio PURO:
// sin Prisma, sin Next, sin I/O.
//
// Valida el par dimensionSegmento/valorSegmento de una CitaCualitativa
// ANTES de escribir en BD -- refuerzo en TypeScript de los mismos 2 CHECK
// ya declarados en la migracion
// (prisma/migrations/20261216000000_incremento6_i6_24_i6_25_citas_cualitativas/
// migration.sql: chk_cita_cualitativa_segmento_par_completo y
// chk_cita_cualitativa_segmento_catalogo_cerrado) -- nunca el UNICO lugar
// donde se aplica la regla ("fallar cerrado", mismo criterio que
// anonimizacion.ts): si este modulo y el CHECK de BD alguna vez
// discreparan, gana el CHECK -- este modulo solo evita que una fila
// invalida llegue a intentarlo.
//
// Riesgo que motiva el limite (ver comentario de diseno en
// prisma/schema.prisma, modelo CitaCualitativa): el k-anonimato protege
// AGREGADOS, no una cita de una sola organizacion -- por eso una cita
// nunca combina mas de UNA dimension de segmentacion amplia a la vez, a
// diferencia de DatasetContribution (que si combina 7).
import { z } from "zod";

export const SEGMENTO_CITA_RULE_VERSION = "investigacion-segmento-cita-v1" as const;

/** Catalogo cerrado -- EXACTAMENTE igual a la lista del CHECK
 * chk_cita_cualitativa_segmento_catalogo_cerrado de la migracion.
 * Cualquier cambio aca exige la misma migracion en la BD; de lo
 * contrario domino y BD quedarian desincronizados. */
export const DIMENSIONES_SEGMENTO_CITA = ["pais", "sector", "tecnologia", "periodo"] as const;

export type DimensionSegmentoCita = (typeof DIMENSIONES_SEGMENTO_CITA)[number];

export const segmentoCitaCualitativaSchema = z
  .object({
    dimensionSegmento: z.enum(DIMENSIONES_SEGMENTO_CITA).nullable(),
    valorSegmento: z.string().trim().min(1).max(120).nullable(),
  })
  .strict()
  .refine((datos) => (datos.dimensionSegmento === null) === (datos.valorSegmento === null), {
    message:
      "dimensionSegmento y valorSegmento deben estar ambos presentes o ambos ausentes -- una " +
      "cita individual (n=1) nunca combina mas de una dimension de segmentacion a la vez, a " +
      "diferencia de DatasetContribution (ver riesgo de reidentificacion documentado en el " +
      "diseno de I6-24/I6-25).",
    path: ["valorSegmento"],
  });

export type SegmentoCitaCualitativaInput = z.infer<typeof segmentoCitaCualitativaSchema>;

/** Por defecto, ninguna dimension adjunta -- el curador la agrega
 * explicitamente caso por caso, nunca es el valor por omision. */
export const SEGMENTO_CITA_VACIO: SegmentoCitaCualitativaInput = {
  dimensionSegmento: null,
  valorSegmento: null,
};
