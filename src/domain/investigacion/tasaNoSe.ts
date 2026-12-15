// Incremento 6 -- Investigacion, dato investigable I6-13 (MVP-DEFINITIVO.md
// §14.2, "'No lo sé' y cambios de respuesta"). Dominio PURO: sin Prisma,
// sin Next, sin I/O -- mismo patron de anonimizacion.ts/tiemposAbandono.ts.
//
// Alcance deliberadamente PARCIAL, documentado aca (misma disciplina que
// tiemposAbandono.ts para "abandono"): este archivo cubre SOLO la mitad
// de "no lo sé" -- la tasa de respuestas `noSabe: true` por pregunta,
// porque `Respuesta.noSabe` ya existe en el schema y es directamente
// agregable. La otra mitad del literal, "cambios de respuesta", NO esta
// cubierta: `Respuesta` es unica por `[evaluacionExpresV2Id,
// preguntaVersionId]` (ver prisma/schema.prisma) y no guarda historial de
// revisiones -- cuando alguien cambia su respuesta, la fila se sobrescribe
// y el valor anterior se pierde para siempre. No hay nada que extraer de
// la fuente de datos actual; igual que con "abandono" en I6-12, esto no
// se resuelve agregando codigo aca, necesita una decision de producto
// (p.ej. una tabla de historial de respuestas) que no esta autorizada en
// este corte.
import { contarOrganizacionesUnicas, UMBRAL_K_ANONIMATO_DEFAULT, type UnidadAnonimizable } from "./anonimizacion";

export const TASA_NO_SE_RULE_VERSION = "investigacion-tasa-no-se-v1" as const;

export interface RegistroRespuestaNoSe extends UnidadAnonimizable {
  /** Codigo estable de la pregunta ("Q1".."Q7", ver PreguntaVersion.codigo
   * -- NUNCA el id de PreguntaVersion, que cambia entre versiones del
   * cuestionario; el codigo es lo unico comparable entre versiones. */
  readonly preguntaCodigo: string;
  readonly noSabe: boolean;
}

export type MetricaAgregada =
  | { readonly publicable: true; readonly valor: number }
  | { readonly publicable: false };

export interface ResultadoTasaNoSe {
  readonly ruleVersion: typeof TASA_NO_SE_RULE_VERSION;
  /** Tasa de "no sé" por codigo de pregunta, cada una evaluada de forma
   * INDEPENDIENTE contra el umbral de k-anonimato (misma regla "fallar
   * cerrado" que tiemposAbandono.ts) -- una pregunta con pocas respuestas
   * de orgs distintas no se publica, aunque otra pregunta del mismo
   * cuestionario si alcance el umbral. */
  readonly tasaPorPregunta: ReadonlyMap<string, MetricaAgregada>;
  readonly totalRespuestasPorPregunta: ReadonlyMap<string, number>;
}

/**
 * Calcula la tasa de "no sé" por pregunta a partir de respuestas YA
 * filtradas por consentimiento vigente de INVESTIGACION (mismo criterio
 * que calcularTiemposYAbandono: el filtro de consentimiento es
 * responsabilidad de la capa de infraestructura que llama a esta
 * funcion).
 */
export function calcularTasaNoSe(
  registros: readonly RegistroRespuestaNoSe[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoTasaNoSe {
  const porPregunta = new Map<string, RegistroRespuestaNoSe[]>();
  for (const registro of registros) {
    const lista = porPregunta.get(registro.preguntaCodigo);
    if (lista) lista.push(registro);
    else porPregunta.set(registro.preguntaCodigo, [registro]);
  }

  const tasaPorPregunta = new Map<string, MetricaAgregada>();
  const totalRespuestasPorPregunta = new Map<string, number>();

  for (const [preguntaCodigo, respuestas] of porPregunta) {
    totalRespuestasPorPregunta.set(preguntaCodigo, respuestas.length);
    const orgsUnicas = contarOrganizacionesUnicas(respuestas);
    if (orgsUnicas < umbral) {
      tasaPorPregunta.set(preguntaCodigo, { publicable: false });
      continue;
    }
    const totalNoSabe = respuestas.filter((r) => r.noSabe).length;
    tasaPorPregunta.set(preguntaCodigo, { publicable: true, valor: totalNoSabe / respuestas.length });
  }

  return { ruleVersion: TASA_NO_SE_RULE_VERSION, tasaPorPregunta, totalRespuestasPorPregunta };
}
