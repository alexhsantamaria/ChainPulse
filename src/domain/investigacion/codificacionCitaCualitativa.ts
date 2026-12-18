// Dominio — I6-24/I6-25, capa 4 (endpoints de investigador): contrato de
// entrada de GET /api/research/datasets/[version]/citas (listado de
// CitaCualitativa PUBLICADA), GET .../citas/[citaId] (detalle +
// sugerencia del motor deterministico, sugerenciaCodigoCualitativo.ts,
// capa 2) y POST .../citas/[citaId]/codigos (asignar codigo). Dominio
// PURO: sin Prisma, sin Next, sin I/O.
//
// Mismos limites de paginacion (20/100) que curaduriaCitaCualitativa.ts
// y curaduriaPreguntaSugerida.ts -- mismo criterio de no devolver una
// tabla sin limite.
import { z } from "zod";

export const LIMITE_LISTADO_CITAS_PUBLICADAS_PREDETERMINADO = 20;
export const LIMITE_LISTADO_CITAS_PUBLICADAS_MAXIMO = 100;

export const listarCitasPublicadasQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).optional().default(1),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(LIMITE_LISTADO_CITAS_PUBLICADAS_MAXIMO)
      .optional()
      .default(LIMITE_LISTADO_CITAS_PUBLICADAS_PREDETERMINADO),
  })
  .strict();

export type ListarCitasPublicadasQuery = z.infer<typeof listarCitasPublicadasQuerySchema>;

/** `etiqueta` es texto libre (taxonomia ABIERTA, decision de Alex --
 * ver comentario de schema.prisma sobre CodigoCualitativo) pero
 * acotado: min 1 (nunca una cadena vacia tras trim) y max 80 (una
 * categoria analitica corta, nunca una cita ni un parrafo). El
 * endpoint nunca acepta `citaId`, `investigadorId` ni `origen` desde el
 * cliente -- `citaId` viene de la URL, `investigadorId` de la sesion, y
 * `origen` se recalcula SIEMPRE en el servidor comparando contra la
 * sugerencia recalculada en el momento del envio (ver
 * asignarCodigoCitaCualitativa, infra) -- nunca se confia en el
 * `origen` que el cliente podria afirmar haber visto en pantalla. */
// I6-25 (2026-12-16, matriz v12 S14.2 "Notas, casos negativos y citas
// anonimizadas", sub-parte "notas"): campo opcional, nunca obligatorio
// -- un investigador puede codificar sin escribir nada. `.trim()` sin
// `.min(1)` (a diferencia de `etiqueta`) porque una cadena vacia tras
// trim es un valor VALIDO aqui (equivale a "no escribio nada"); la capa
// de infra decide si persistir esa cadena vacia como `null` o como "" --
// este schema solo acota el tamaño maximo (2000, mismo limite que
// SeguimientoPreguntaSugerida.nota) y nunca confunde "ausente" con
// "vacio" mas alla de eso.
export const codificarCitaCualitativaSchema = z
  .object({
    etiqueta: z.string().trim().min(1).max(80),
    notas: z.string().trim().max(2000).optional(),
  })
  .strict();

export type CodificarCitaCualitativaInput = z.infer<typeof codificarCitaCualitativaSchema>;

/** Normalizacion de `etiqueta` antes de buscar/crear un
 * CodigoCualitativo -- decision de este PR (la nota de schema.prisma
 * sobre CodigoCualitativo la dejaba pendiente explicitamente): trim +
 * minusculas + colapso de espacios repetidos, para que "Retraso por
 * aduanas", "retraso por aduanas " y "retraso  por  aduanas" resuelvan
 * al MISMO codigo en vez de crear tres filas distintas por variacion de
 * mayusculas/espacios. Nunca cambia el ORDEN de las palabras ni elimina
 * acentos -- es una normalizacion de forma, no de contenido. */
export function normalizarEtiquetaCodigoCualitativo(etiqueta: string): string {
  return etiqueta.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Contrato de entrada de POST .../citas/[citaId]/sin-codigo-aplicable
 * (I6-25 "casos negativos"): sin `etiqueta` -- a diferencia de
 * codificarCitaCualitativaSchema, esta accion NUNCA asigna un codigo,
 * asi que no tiene sentido pedir uno. `notas` es el unico campo,
 * opcional, mismo criterio que en AsignacionCodigoCita.notas (I6-25
 * "notas"): una cadena vacia tras trim es valida (equivale a "no
 * escribio nada"), la capa de infra decide si persistirla como null. */
export const marcarAusenciaCodigoCitaSchema = z
  .object({
    notas: z.string().trim().max(2000).optional(),
  })
  .strict();

export type MarcarAusenciaCodigoCitaInput = z.infer<typeof marcarAusenciaCodigoCitaSchema>;
