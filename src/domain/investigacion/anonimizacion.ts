// Incremento 6 -- Investigacion (MVP-DEFINITIVO.md Seccion 6.5;
// PLAN-DE-TRABAJO.md, bloque "Incremento 6 -- Investigacion": "k-anonimato/
// generalizacion como job en cola, no como calculo sincrono"; referenciado
// tambien desde PLAN-DE-TRABAJO.md como el modulo que Incremento 7 (Market
// Signals) extiende para la regla de dominancia -- "extension directa de
// la logica de generalizacion ya escrita en domain/investigacion/
// anonimizacion.ts").
//
// Dominio PURO: sin Prisma, sin Next, sin I/O. Toma datos ya extraidos por
// la capa de infraestructura (el job de construccion, PR siguiente de este
// incremento) y decide, de forma deterministica y versionada, que se
// puede publicar y que se suprime. Nunca lee ni devuelve un identificador
// real de organizacion, fila de BD o cualquier dato identificable --
// unicamente orgAnonimaId (hash irreversible, ya anonimizado antes de
// llegar aqui) y los campos de segmentacion no identificables ya
// documentados en HallazgoExpres.contextoSnapshot / DatasetContribution
// (prisma/schema.prisma).
//
// "Fallar cerrado" (regla de Alex, tambien aplicada en Incremento 7): toda
// funcion de este archivo que no alcance el umbral de organizaciones
// devuelve publicable=false SIN el conteo exacto -- un conteo bajo el
// umbral es en si mismo informacion sensible (permite ataques de
// diferenciacion entre consultas superpuestas), asi que nunca se expone.

/** Version de las reglas de este archivo -- subir este valor cuando
 * cambie cualquier formula de aqui (mismo criterio que RULE_VERSION de
 * src/engine/constantes.ts). Se persiste junto a cada DatasetVersion/
 * DatasetContribution que este archivo ayudo a construir. */
export const ANONIMIZACION_RULE_VERSION = "investigacion-anonimizacion-v1" as const;

/** Umbral minimo de organizaciones independientes para publicar cualquier
 * agregado -- confirmado por Alex: 20, igual para Investigacion
 * (Incremento 6) y Market Signals (Incremento 7). */
export const UMBRAL_K_ANONIMATO_DEFAULT = 20;

/** Sentinela usado para normalizar un campo de segmentacion ausente
 * (null/undefined/vacio) a una clave de agrupacion estable -- nunca se
 * agrupa "silenciosamente mal" un valor faltante, y nunca se lanza una
 * excepcion por un campo opcional vacio. */
const CLAVE_SEGMENTO_SIN_DATO = "∅"; // "∅" -- nunca coincide con un valor real de dominio

/** Cualquier unidad que participe en un conteo de k-anonimato debe traer,
 * como minimo, su organizacion anonimizada (hash HMAC irreversible --
 * ver DatasetContribution.orgAnonimaId). Nunca un id de fila real, nunca
 * un empresaId en claro. */
export interface UnidadAnonimizable {
  readonly orgAnonimaId: string;
}

/** Normaliza un campo de segmentacion opcional (string | null | undefined)
 * a una clave de agrupacion determinista. Pura, sin dependencias. */
export function normalizarClaveSegmento(valor: string | null | undefined): string {
  if (valor === null || valor === undefined) return CLAVE_SEGMENTO_SIN_DATO;
  const recortado = valor.trim();
  return recortado.length === 0 ? CLAVE_SEGMENTO_SIN_DATO : recortado;
}

/** Cuenta organizaciones unicas (por orgAnonimaId) dentro de un conjunto
 * de unidades ya anonimizadas. Determinista: mismo input, mismo
 * resultado -- Set en V8 itera por orden de insercion, pero aqui solo se
 * usa `.size`, que no depende del orden en absoluto. */
export function contarOrganizacionesUnicas<T extends UnidadAnonimizable>(
  unidades: readonly T[]
): number {
  const vistas = new Set<string>();
  for (const unidad of unidades) {
    vistas.add(unidad.orgAnonimaId);
  }
  return vistas.size;
}

/** Resultado de evaluar un segmento contra el umbral de k-anonimato.
 * Deliberadamente NO incluye el conteo exacto cuando publicable=false --
 * ver nota de cabecera del archivo ("fallar cerrado"). */
export type ResultadoEvaluacionSegmento =
  | {
      readonly publicable: true;
      readonly totalOrganizaciones: number;
      readonly totalContribuciones: number;
    }
  | {
      readonly publicable: false;
      readonly motivo: "BAJO_UMBRAL_K_ANONIMATO";
    };

/** Evalua un conjunto YA FILTRADO (un segmento concreto) contra el
 * umbral. No agrupa ni generaliza -- ver generalizarHastaUmbral() para
 * eso. */
export function evaluarUmbralSegmento<T extends UnidadAnonimizable>(
  unidades: readonly T[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT
): ResultadoEvaluacionSegmento {
  const totalOrganizaciones = contarOrganizacionesUnicas(unidades);
  if (totalOrganizaciones >= umbral) {
    return {
      publicable: true,
      totalOrganizaciones,
      totalContribuciones: unidades.length,
    };
  }
  return { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" };
}

/** Agrupa un conjunto de unidades por una clave arbitraria. Pura,
 * generica, sin dependencia de ningun campo concreto del dominio -- el
 * llamador decide la clave (p.ej. "pais+sector", o un solo campo). El
 * orden de los grupos en el Map resultante es el orden de PRIMERA
 * aparicion de cada clave en `unidades` -- determinista para un mismo
 * array de entrada. */
export function agruparPorClave<T>(
  unidades: readonly T[],
  clave: (unidad: T) => string
): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const unidad of unidades) {
    const k = clave(unidad);
    const existente = grupos.get(k);
    if (existente) {
      existente.push(unidad);
    } else {
      grupos.set(k, [unidad]);
    }
  }
  return grupos;
}

/** Evalua CADA grupo de `agruparPorClave` contra el umbral, sin
 * generalizacion -- los grupos bajo el umbral quedan suprimidos
 * (publicable=false, sin conteo) en el mismo resultado, nunca omitidos
 * silenciosamente: el investigador puede ver "este grupo existe pero no
 * se puede publicar" en vez de que el grupo simplemente desaparezca sin
 * explicacion. */
export function evaluarGruposPorUmbral<T extends UnidadAnonimizable>(
  unidades: readonly T[],
  clave: (unidad: T) => string,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT
): ReadonlyMap<string, ResultadoEvaluacionSegmento> {
  const grupos = agruparPorClave(unidades, clave);
  const resultado = new Map<string, ResultadoEvaluacionSegmento>();
  for (const [k, miembros] of grupos) {
    resultado.set(k, evaluarUmbralSegmento(miembros, umbral));
  }
  return resultado;
}

/** Un nivel de la jerarquia de generalizacion: de mas especifico (nombre
 * descriptivo + funcion de clave que usa mas dimensiones) a menos
 * especifico (menos dimensiones, agrupa mas unidades por clave). El
 * ULTIMO nivel de la lista deberia ser lo bastante amplio para, en la
 * practica, superar el umbral con datos reales -- pero esta funcion no
 * lo asume: si ni el nivel mas general alcanza el umbral, falla
 * cerrado. */
export interface NivelGeneralizacion<T> {
  readonly nombre: string;
  readonly clave: (unidad: T) => string;
}

/** Resultado de generalizarHastaUmbral(): ademas de si el segmento es
 * publicable, informa EN QUE NIVEL de la jerarquia se resolvio -- util
 * para el manifiesto de transformaciones que el investigador ve
 * (MVP-DEFINITIVO.md Seccion 6.5, "espacio del investigador... manifiesto
 * de versiones y transformaciones"). Nunca incluye el conteo cuando
 * publicable=false. */
export type ResultadoGeneralizacion =
  | {
      readonly publicable: true;
      readonly nivelUsado: string;
      readonly totalOrganizaciones: number;
      readonly totalContribuciones: number;
    }
  | {
      readonly publicable: false;
      readonly motivo: "BAJO_UMBRAL_K_ANONIMATO_EN_TODOS_LOS_NIVELES";
    };

/**
 * Generalizacion de k-anonimato: dado un `objetivo` (la combinacion
 * exacta de dimensiones que pidio el investigador) y una jerarquia de
 * niveles ordenada de mas especifico a menos especifico, prueba cada
 * nivel en orden sobre el dataset completo y se queda con el PRIMERO
 * que alcance el umbral. Si ninguno lo alcanza (ni el mas general),
 * falla cerrado -- nunca relaja el umbral, nunca inventa un nivel
 * adicional.
 *
 * Determinista: para el mismo `dataset`, `objetivo`, `niveles` y
 * `umbral`, siempre devuelve el mismo resultado -- no depende de
 * Date.now(), Math.random() ni de ningun estado externo.
 */
export function generalizarHastaUmbral<T extends UnidadAnonimizable>(
  dataset: readonly T[],
  objetivo: T,
  niveles: readonly NivelGeneralizacion<T>[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT
): ResultadoGeneralizacion {
  for (const nivel of niveles) {
    const claveObjetivo = nivel.clave(objetivo);
    const coincidencias = dataset.filter((unidad) => nivel.clave(unidad) === claveObjetivo);
    const totalOrganizaciones = contarOrganizacionesUnicas(coincidencias);
    if (totalOrganizaciones >= umbral) {
      return {
        publicable: true,
        nivelUsado: nivel.nombre,
        totalOrganizaciones,
        totalContribuciones: coincidencias.length,
      };
    }
  }
  return { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO_EN_TODOS_LOS_NIVELES" };
}
