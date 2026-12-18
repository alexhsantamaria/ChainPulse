// Incremento 6 -- Investigacion, dato investigable I6-13 (MVP-DEFINITIVO.md
// §14.2, "'No lo sé' y cambios de respuesta"), mitad "cambios de
// respuesta". Dominio PURO: sin Prisma, sin Next, sin I/O -- mismo
// patron exacto que tasaNoSe.ts (la mitad "no lo sé", ya construida).
//
// Definicion de "cambio de respuesta" (decision de Alex via
// AskUserQuestion, 2026-12-16): CUALQUIER escritura posterior a la
// primera sobre la misma (evaluacion, pregunta) cuenta como un cambio,
// sin importar si el valor nuevo coincide con el anterior o no. Eso ya
// se cuenta en `Respuesta.vecesModificada` (incrementado SOLO en la
// rama `update` del upsert de POST .../answers, nunca en `create` --
// ver esa ruta) -- este archivo solo agrega lo que ya viene contado,
// exactamente igual que tasaNoSe.ts agrega `Respuesta.noSabe`.
import { contarOrganizacionesUnicas, UMBRAL_K_ANONIMATO_DEFAULT, type UnidadAnonimizable } from "./anonimizacion";

export const TASA_CAMBIO_RESPUESTA_RULE_VERSION = "investigacion-tasa-cambio-respuesta-v1" as const;

export interface RegistroRespuestaCambio extends UnidadAnonimizable {
  /** Codigo estable de la pregunta ("Q1".."Q7", ver PreguntaVersion.codigo
   * -- NUNCA el id de PreguntaVersion, que cambia entre versiones del
   * cuestionario. */
  readonly preguntaCodigo: string;
  /** true si `vecesModificada > 0` para esta fila -- ver definicion de
   * "cambio de respuesta" arriba. */
  readonly cambiada: boolean;
}

export type MetricaAgregada =
  | { readonly publicable: true; readonly valor: number }
  | { readonly publicable: false };

export interface ResultadoTasaCambioRespuesta {
  readonly ruleVersion: typeof TASA_CAMBIO_RESPUESTA_RULE_VERSION;
  /** Tasa de "cambio de respuesta" por codigo de pregunta, cada una
   * evaluada de forma INDEPENDIENTE contra el umbral de k-anonimato
   * (misma regla "fallar cerrado" que tasaNoSe.ts) -- una pregunta con
   * pocas respuestas de orgs distintas no se publica, aunque otra
   * pregunta del mismo cuestionario si alcance el umbral. */
  readonly tasaPorPregunta: ReadonlyMap<string, MetricaAgregada>;
  readonly totalRespuestasPorPregunta: ReadonlyMap<string, number>;
}

/**
 * Calcula la tasa de "cambio de respuesta" por pregunta a partir de
 * respuestas YA filtradas por consentimiento vigente de INVESTIGACION
 * (mismo criterio que calcularTasaNoSe: el filtro de consentimiento es
 * responsabilidad de la capa de infraestructura que llama a esta
 * funcion).
 */
export function calcularTasaCambioRespuesta(
  registros: readonly RegistroRespuestaCambio[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoTasaCambioRespuesta {
  const porPregunta = new Map<string, RegistroRespuestaCambio[]>();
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
    const totalCambiadas = respuestas.filter((r) => r.cambiada).length;
    tasaPorPregunta.set(preguntaCodigo, { publicable: true, valor: totalCambiadas / respuestas.length });
  }

  return { ruleVersion: TASA_CAMBIO_RESPUESTA_RULE_VERSION, tasaPorPregunta, totalRespuestasPorPregunta };
}
