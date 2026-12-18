// Incremento 6 -- Investigacion, dato investigable I6-15 (MVP-DEFINITIVO.md
// Seccion 14.2, "Mapas reducidos a tipos de nodos y conexiones, nunca
// nombres reales"). Dominio PURO: sin Prisma, sin Next, sin I/O -- mismo
// patron de anonimizacion.ts/tasaNoSe.ts.
//
// Ver chainpulse/diseno-i6-15-mapas-anonimizados-2026-12-15.md -- Opcion A
// (aprobada por Alex, 2026-12-15): por cada PAR ORDENADO de tipos de nodo
// (origen->destino), se publica solo el CONTEO de organizaciones distintas
// que tienen AL MENOS UNA conexion de ese par -- nunca el grafo real, nunca
// cuantas conexiones tiene cada organizacion, nunca sus nodos. Evaluado de
// forma INDEPENDIENTE por par contra el umbral de k-anonimato (misma regla
// "fallar cerrado" que tasaNoSe.ts/tiemposAbandono.ts): un par con pocas
// organizaciones no se publica, aunque otro par del mismo mapa si alcance
// el umbral.
//
// La capa de infraestructura (agregadosOperativos.ts o modulo hermano,
// todavia no escrito) es responsable de: (1) llamar a la funcion SQL
// SECURITY DEFINER `obtener_pares_mapa_para_investigacion` -- unica forma
// de leer entre tenants "cadenas"/"nodos"/"conexiones_cadena", que SI
// llevan RLS real de Postgres, a diferencia de las tablas Expres V2 que
// usan I6-12/13/21 (ver prisma/rls.sql); (2) filtrar ya alli por
// consentimiento vigente (el parametro de prefijo de textoVersion vive en
// esa funcion SQL, no aqui); y (3) hashear cada empresaId a orgAnonimaId
// via calcularOrgAnonimaIdCuentaCompleta() ANTES de construir los
// RegistroConexionMapa que recibe este archivo -- este archivo nunca ve
// un empresaId en claro.
import {
  agruparPorClave,
  evaluarGruposPorUmbral,
  UMBRAL_K_ANONIMATO_DEFAULT,
  type ResultadoEvaluacionSegmento,
  type UnidadAnonimizable,
} from "./anonimizacion";

export const MAPA_CONEXIONES_RULE_VERSION = "investigacion-mapa-conexiones-v1" as const;

// Valores del enum TipoNodo (prisma/schema.prisma) repetidos aqui como
// union de strings, no importados de "@prisma/client" -- mismo criterio ya
// usado en src/infra/mapa/crearCadenaCompleta.ts (el cliente generado en
// este entorno puede quedar desactualizado respecto del schema hasta que
// se corra `prisma generate` con red real). Ademas, el dominio nunca debe
// depender de Prisma (ver cabecera de archivo).
export type TipoNodoMapa = "ORGANIZACION" | "AREA" | "INSTALACION" | "PROCESO" | "PERSONA_DECISORA" | "SISTEMA";

/** Separador legible usado en la clave "tipoOrigen->tipoDestino" -- a
 * diferencia de otras claves internas de Investigacion que usan un
 * separador de byte nulo (nunca visible), esta clave se serializa tal
 * cual dentro de ManifiestoConstruccion para que el investigador la lea
 * directamente. */
const SEPARADOR_PAR = "->";

export function construirClaveParTipos(tipoOrigen: TipoNodoMapa, tipoDestino: TipoNodoMapa): string {
  return `${tipoOrigen}${SEPARADOR_PAR}${tipoDestino}`;
}

export interface RegistroConexionMapa extends UnidadAnonimizable {
  /** Un registro = "esta organizacion tiene al menos una ConexionCadena de
   * este par ordenado de tipos" -- la capa de infraestructura DEBE
   * deduplicar por (orgAnonimaId, tipoOrigen, tipoDestino) antes de
   * pasar los registros aqui (la propia funcion SQL ya lo hace con
   * SELECT DISTINCT), para que nunca se cuente dos veces a la misma
   * organizacion dentro de un mismo par por tener varias conexiones de
   * ese tipo. */
  readonly tipoOrigen: TipoNodoMapa;
  readonly tipoDestino: TipoNodoMapa;
}

export interface ResultadoPrevalenciaMapaConexiones {
  readonly ruleVersion: typeof MAPA_CONEXIONES_RULE_VERSION;
  /** Clave = construirClaveParTipos(tipoOrigen, tipoDestino). Cada par
   * evaluado de forma independiente -- ver cabecera de archivo. */
  readonly prevalenciaPorPar: ReadonlyMap<string, ResultadoEvaluacionSegmento>;
}

/**
 * Calcula, por cada par ordenado de tipos de nodo presente en `registros`,
 * cuantas organizaciones distintas tienen al menos una conexion de ese
 * par -- publicable solo si alcanza `umbral` (Opcion A del diseno, ver
 * cabecera). Determinista: mismo input, mismo resultado.
 */
export function calcularPrevalenciaMapaConexiones(
  registros: readonly RegistroConexionMapa[],
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoPrevalenciaMapaConexiones {
  const prevalenciaPorPar = evaluarGruposPorUmbral(
    registros,
    (registro) => construirClaveParTipos(registro.tipoOrigen, registro.tipoDestino),
    umbral,
  );
  return { ruleVersion: MAPA_CONEXIONES_RULE_VERSION, prevalenciaPorPar };
}

// La serializacion (Map -> Record, para persistir en ManifiestoConstruccion,
// una columna JSONB) vive en la capa de infraestructura
// (src/infra/investigacion/mapaConexionesAgregado.ts), nunca aqui -- mismo
// criterio que tasaNoSe.ts/tiemposAbandono.ts: este archivo es dominio
// puro y no sabe nada de persistencia.

// Reexportado para que la capa de infraestructura pueda agrupar registros
// crudos por par sin duplicar la logica de clave (p.ej. para validar o
// depurar antes de llamar a calcularPrevalenciaMapaConexiones).
export { agruparPorClave };
