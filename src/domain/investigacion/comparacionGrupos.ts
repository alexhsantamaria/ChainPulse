// Incremento 6 -- Investigacion, datos investigables I6-14 ("diferencias
// entre roles", MVP-DEFINITIVO.md Seccion 14.2) e I6-23 ("comparaciones
// entre grupos", Seccion 14.3, espacio del investigador). Dominio PURO:
// sin Prisma, sin Next, sin I/O -- mismo patron que mapaConexiones.ts/
// tasaNoSe.ts.
//
// Decision de producto (consultada con Alex, 2026-12-15): I6-14 ("por
// rol") es el caso particular de I6-23 ("por cualquier grupo") donde la
// dimension elegida es rolParticipante -- una sola funcion sirve a las
// dos filas de la matriz. Por cada una de las 6 dimensiones de filtro ya
// existentes (I6-21: pais/sector/rangoTamano/rolParticipante/tecnologia/
// periodo), se agrupan las contribuciones por el valor de ESA dimension
// SOLA (nunca cruzada con las otras 5, a diferencia de la cascada de
// generalizacion de exportacionDataset.ts) y se evalua cada grupo contra
// el umbral de k-anonimato de forma INDEPENDIENTE (evaluarGruposPorUmbral,
// mismo criterio "fallar cerrado POR GRUPO" que mapaConexiones.ts/
// accionesElegidas.ts, nunca "fallar cerrado de todo el dataset" como
// exportacionDataset.ts) -- un grupo que no alcanza el umbral queda
// suprimido (publicable=false, sin conteo exacto) en el mismo resultado,
// nunca omitido en silencio: el investigador ve "este grupo existe pero
// no se puede publicar" en vez de que el grupo desaparezca sin
// explicacion.
//
// Arquitectura (regla de cabecera de anonimizacion.ts, "k-anonimato/
// generalizacion como job en cola, no como calculo sincrono"): este
// calculo se hace UNA VEZ, dentro del job de construccion del dataset
// (construccionDataset.ts), y se persiste en ManifiestoConstruccion --
// nunca se recalcula en cada request del investigador (ver
// comparacionGruposAgregado.ts para la capa de infraestructura que lee
// DatasetContribution y llama a este archivo).
import {
  agruparPorClave,
  evaluarGruposPorUmbral,
  normalizarClaveSegmento,
  UMBRAL_K_ANONIMATO_DEFAULT,
  type ResultadoEvaluacionSegmento,
  type UnidadAnonimizable,
} from "./anonimizacion";

export const COMPARACION_GRUPOS_RULE_VERSION = "investigacion-comparacion-grupos-v1" as const;

// Catalogo DISTINTO (a proposito) del de FiltrosExportacionInvestigador
// (solicitudExportacion.ts, DIMENSIONES_FILTRO_EXPORTACION) -- repetido
// aqui como arreglo de string propio (dominio puro, sin depender de ese
// modulo) porque las dos listas evolucionan por razones distintas: una
// es "que puede filtrar una solicitud de exportacion" (incluye
// `subsector`, que esta comparacion no usa), la otra es "por que
// dimension puede comparar el investigador en pantalla". Comparten
// pais/sector/rangoTamano/rolParticipante/tecnologia/periodo; nada
// obliga a que sigan coincidiendo en algo mas que eso en el futuro.
export const DIMENSIONES_COMPARACION_GRUPOS = [
  "pais",
  "sector",
  "rangoTamano",
  "rolParticipante",
  "tecnologia",
  "periodo",
] as const;

export type DimensionComparacionGrupos = (typeof DIMENSIONES_COMPARACION_GRUPOS)[number];

/** Fila de entrada -- exactamente los campos no identificables de
 * DatasetContribution que esta comparacion necesita (nunca id,
 * datasetVersionId, dimension, estadoCategoria, ruleVersion, createdAt
 * -- a diferencia de ContribucionParaExportar de exportacionDataset.ts,
 * esta comparacion nunca cruza con la identidad de la pregunta/
 * dimension, solo con el grupo elegido). `pais` es NOT NULL en el
 * schema (DatasetContribution.pais); las otras 5 son opcionales. */
export interface RegistroComparacionGrupos extends UnidadAnonimizable {
  readonly pais: string;
  readonly sector: string | null;
  readonly rangoTamano: string | null;
  readonly rolParticipante: string | null;
  readonly tecnologia: string | null;
  readonly periodo: string | null;
}

export interface ResultadoComparacionGrupos {
  readonly ruleVersion: typeof COMPARACION_GRUPOS_RULE_VERSION;
  /** Una entrada por cada una de las 6 dimensiones. El valor de cada
   * entrada es, a su vez, un mapa clave=valor del grupo (normalizado via
   * normalizarClaveSegmento -- "∅" para ausente/vacio) -> resultado de
   * evaluarlo contra el umbral. */
  readonly porDimension: ReadonlyMap<DimensionComparacionGrupos, ReadonlyMap<string, ResultadoEvaluacionSegmento>>;
}

/**
 * Calcula, para CADA una de las 6 dimensiones, la prevalencia por grupo
 * (cuantas organizaciones distintas tienen ese valor de esa dimension),
 * publicable solo si alcanza `umbral` -- evaluado de forma independiente
 * por dimension y por grupo dentro de cada dimension (ver cabecera).
 * Determinista: mismo input, mismo resultado.
 */
export function calcularComparacionPorGrupos(
  registros: readonly RegistroComparacionGrupos[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoComparacionGrupos {
  const porDimension = new Map<DimensionComparacionGrupos, ReadonlyMap<string, ResultadoEvaluacionSegmento>>();
  for (const dimension of DIMENSIONES_COMPARACION_GRUPOS) {
    const prevalenciaPorValor = evaluarGruposPorUmbral(
      registros,
      (registro) => normalizarClaveSegmento(registro[dimension]),
      umbral,
    );
    porDimension.set(dimension, prevalenciaPorValor);
  }
  return { ruleVersion: COMPARACION_GRUPOS_RULE_VERSION, porDimension };
}

// Reexportado por el mismo motivo que mapaConexiones.ts: permite a la
// capa de infraestructura agrupar/depurar sin duplicar la logica de
// clave.
export { agruparPorClave };
