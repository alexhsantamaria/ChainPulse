// I6-24 (Codificacion cualitativa humana con sugerencias de IA) -- capa 2
// del plan de construccion (chainpulse/diseno-i6-24-i6-25-citas-
// cualitativas-2026-12-16.md, en el Proyecto). Dominio PURO: sin Prisma,
// sin Next, sin I/O.
//
// Motor DETERMINISTICO, SIN LLM -- decision de Alex (AskUserQuestion,
// 2026-12-16): mismo principio "la IA explica, el motor calcula" que ya
// usa el motor V2 (src/engine/v2/constantes.ts). "La IA sugiere" aca es
// una heuristica de similitud lexica, 100% reproducible: compara el
// texto de una cita nueva contra las citas YA codificadas y sugiere el
// codigo de la mas parecida, solo si supera un umbral minimo. Sin citas
// previas, o ninguna por encima del umbral, no sugiere nada -- el
// investigador codifica desde cero (principio 10: "la IA sugiere, el
// humano decide", nunca "la IA decide").

export const SUGERENCIA_CODIGO_RULE_VERSION = "investigacion-sugerencia-codigo-v1" as const;

/** Umbral minimo de similitud de Jaccard (0 a 1) para sugerir un codigo.
 * Deliberadamente bajo -- el coding abierto tiene vocabulario variado
 * entre citas que igual comparten tema -- a costa de alguna sugerencia
 * floja que el investigador simplemente ignora (nunca un codigo
 * auto-aplicado sin confirmacion humana). Re-evaluar con datos reales
 * de uso mas adelante, no es un numero derivado de ningun experimento. */
export const UMBRAL_SIMILITUD_SUGERENCIA_CODIGO = 0.2;

// Palabras funcionales en español que no aportan señal tematica -- se
// excluyen antes de comparar, para que dos citas no "parezcan" similares
// solo por compartir "el", "la", "que", etc.
const STOPWORDS_ES = new Set([
  "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "a", "en", "y", "o",
  "que", "es", "se", "no", "lo", "por", "con", "para", "su", "sus", "mas", "muy", "pero", "como",
  "si", "ya", "este", "esta", "esto", "son", "fue", "ser", "hay", "tiene", "tienen",
]);

/** Minusculas, sin tildes, solo tokens alfanumericos de 3+ caracteres,
 * sin stopwords -- normalizacion deliberadamente simple (sin stemming,
 * sin sinonimos): el objetivo es una heuristica barata y transparente,
 * no un modelo de lenguaje. */
function tokenizarCita(texto: string): ReadonlySet<string> {
  const normalizado = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const palabras = normalizado.match(/[a-z0-9]+/g) ?? [];
  return new Set(palabras.filter((palabra) => palabra.length > 2 && !STOPWORDS_ES.has(palabra)));
}

/** Coeficiente de Jaccard: |interseccion| / |union|, 0 si cualquiera de
 * los dos conjuntos esta vacio (sin señal, nunca division por cero). */
function similitudJaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let interseccion = 0;
  for (const token of a) {
    if (b.has(token)) interseccion += 1;
  }
  const union = a.size + b.size - interseccion;
  return union === 0 ? 0 : interseccion / union;
}

export interface CitaCodificadaParaSugerencia {
  citaId: string;
  texto: string;
  codigoId: string;
}

export interface SugerenciaCodigoCualitativo {
  codigoId: string;
  /** La cita ya codificada que motivo la sugerencia -- para que la UI
   * pueda mostrarsela al investigador como justificacion, nunca una
   * sugerencia "a ciegas". */
  citaIdMasParecida: string;
  similitud: number;
}

/**
 * Compara `textoNuevo` contra cada cita ya codificada en
 * `citasCodificadas` y devuelve el codigo de la mas parecida -- solo si
 * su similitud de Jaccard alcanza o supera
 * `UMBRAL_SIMILITUD_SUGERENCIA_CODIGO`. En caso de empate, se queda con
 * la PRIMERA encontrada (orden estable, resultado 100% determinista
 * frente a la misma entrada). Sin tokens en el texto nuevo, o sin
 * ninguna cita codificada todavia, devuelve null -- nunca inventa una
 * sugerencia sin señal real.
 */
export function sugerirCodigoCualitativo(
  textoNuevo: string,
  citasCodificadas: readonly CitaCodificadaParaSugerencia[],
): SugerenciaCodigoCualitativo | null {
  const tokensNuevo = tokenizarCita(textoNuevo);
  if (tokensNuevo.size === 0 || citasCodificadas.length === 0) return null;

  let mejor: SugerenciaCodigoCualitativo | null = null;
  for (const candidata of citasCodificadas) {
    const similitud = similitudJaccard(tokensNuevo, tokenizarCita(candidata.texto));
    if (similitud < UMBRAL_SIMILITUD_SUGERENCIA_CODIGO) continue;
    if (mejor === null || similitud > mejor.similitud) {
      mejor = { codigoId: candidata.codigoId, citaIdMasParecida: candidata.citaId, similitud };
    }
  }
  return mejor;
}
