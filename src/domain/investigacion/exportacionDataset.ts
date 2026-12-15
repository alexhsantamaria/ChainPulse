// Dominio puro -- Incremento 6 (Investigacion), PR7: forma segura y
// deterministica del archivo de exportacion de un DatasetVersion
// PUBLICADO. Sin Prisma, sin Next, sin I/O -- mismo criterio que
// anonimizacion.ts (PR2): toma filas ya extraidas por la capa de
// infraestructura (exportacionDatasetJob.ts) y decide que celda se
// publica, en que nivel de generalizacion, y como se serializa a
// CSV/JSON. Reutiliza contarOrganizacionesUnicas/agruparPorClave de
// anonimizacion.ts para TODA aritmetica de umbral -- este archivo nunca
// reimplementa esa cuenta, solo la orquesta a nivel de celda exportable y
// arma el archivo de salida.
//
// Alcance deliberado (instruccion explicita de Alex, PR7): nunca exporta
// filas crudas de DatasetContribution. Vuelve a evaluar/validar la
// generalizacion k>=umbral aqui mismo (nunca confia ciegamente en el
// manifiesto JSON ya persistido en DatasetVersion -- ese JSON podria
// estar corrupto o desactualizado) a partir de las filas de
// DatasetContribution que la capa de infraestructura ya leyo.
//
// Identidad de una celda = (dimension, estadoCategoria, ruleVersion) --
// estos tres campos NUNCA se generalizan ni se mezclan entre si (serian
// columnas semanticamente distintas si se agruparan).
//
// AMPLIACION 2026-12-15 (I6-14/I6-21/I6-23, requerimiento ampliado de
// Alex: "agregar los filtros... debemos ser mas exactos con la
// informacion"): ademas de `sector`, ahora tambien se generalizan/
// suprimen `pais`, `rangoTamano`, `rolParticipante`, `tecnologia` y
// `periodo` -- las 5 dimensiones nuevas que el investigador puede pedir
// como filtro (MVP-DEFINITIVO.md Seccion 13 §7.1.1). El riesgo real de
// agregar 6 dimensiones generalizables de una vez es combinatorio: con
// mas dimensiones, muchas mas celdas finas no alcanzan el umbral de 20
// por si solas, y con la regla de "fallar cerrado" (nunca exportacion
// parcial) eso podria vaciar exportaciones completas que hoy SI
// publican. Para evitar esa regresion, la cascada de generalizacion es
// una extension estricta de la de 2 niveles que ya existia: el ULTIMO
// nivel (identidad sola, sin ninguna dimension de filtro) es EXACTAMENTE
// el mismo nivel "dimension" que ya existia antes de este cambio, asi
// que nada que publicaba antes deja de publicar ahora -- las dimensiones
// nuevas solo pueden agregar niveles MAS finos, nunca quitar el nivel
// mas general que ya funcionaba.
//
// Algoritmo (generalizacion jerarquica, 6 niveles, de mas especifico a
// menos especifico -- mismo principio que la version de 2 niveles, solo
// con mas escalones):
//   Nivel 0 "sector+pais+tamano+rol+tecnologia+periodo": las 6
//     dimensiones de filtro con su valor real.
//   Nivel 1 "sector+pais+tamano+rol": se sueltan tecnologia y periodo
//     juntas (son las mas nuevas/narrow -- dato de contexto puntual, no
//     estructural de la organizacion).
//   Nivel 2 "sector+pais+tamano": se suelta rolParticipante.
//   Nivel 3 "sector+pais": se suelta rangoTamano.
//   Nivel 4 "pais": se suelta sector.
//   Nivel 5 "dimension" (identidad sola): se suelta pais tambien -- el
//     mismo nivel final que ya existia, nunca se agrega un nivel "menos
//     general" que este.
//
// En cada nivel: se re-agrupan SOLO las contribuciones que no alcanzaron
// el umbral en el nivel anterior (nunca las que ya se publicaron mas
// arriba), por la clave real de ese nivel (p.ej. a nivel "pais" dos
// contribuciones con el mismo pais real pero distinto sector/tamano/rol
// ya suprimidos se agrupan juntas). Si un grupo alcanza el umbral, se
// exporta con nivelGeneralizacion=ese nivel y los campos generalizados
// en null. Si ni siquiera el nivel 5 (identidad sola) alcanza el umbral
// para lo que quede -- "fallar cerrado": TODA la exportacion falla
// (construirCeldasExportables() devuelve `{ ok: false }`, nunca una
// exportacion parcial; ver CORRECCION 2026-12-06 mas abajo, sigue
// aplicando igual con 6 niveles que con 2).
//
// "nunca escribir una exportacion parcial" (instruccion de Alex) cubre
// AMBOS niveles: la atomicidad del archivo final (generarlo completo en
// memoria y subirlo una sola vez, responsabilidad de la capa de
// infraestructura) Y la decision de que celdas incluye (si una sola
// celda no es publicable ni siquiera al nivel "dimension", el archivo
// entero no se genera).
import Papa from "papaparse";
import {
  agruparPorClave,
  contarOrganizacionesUnicas,
  normalizarClaveSegmento,
  UMBRAL_K_ANONIMATO_DEFAULT,
  type UnidadAnonimizable,
} from "./anonimizacion";
import { neutralizarCeldaParaHojaDeCalculo } from "../sanitizacionCsv";

/** Encabezado fijo, orden fijo -- igual en CSV y en la forma de cada
 * objeto JSON (JSON.stringify respeta el orden de insercion de claves de
 * un objeto literal, ver construirFilaPlana()). */
export const COLUMNAS_EXPORTACION = [
  "datasetVersion",
  "dimension",
  "sector",
  "pais",
  "rangoTamano",
  "rolParticipante",
  "tecnologia",
  "periodo",
  "nivelGeneralizacion",
  "estadoCategoria",
  "totalContribuciones",
  "totalOrganizaciones",
  "ruleVersion",
] as const;

export type NivelGeneralizacionExportacion =
  | "sector+pais+tamano+rol+tecnologia+periodo"
  | "sector+pais+tamano+rol"
  | "sector+pais+tamano"
  | "sector+pais"
  | "pais"
  | "dimension";

/** Fila de entrada -- exactamente los campos no identificables de
 * DatasetContribution que esta exportacion necesita (nunca id,
 * datasetVersionId, orgAnonimaId en claro mas alla de contarlo, ni
 * createdAt). `orgAnonimaId` se usa SOLO para contar organizaciones
 * unicas -- nunca se expone en la celda exportable resultante. */
export interface ContribucionParaExportar extends UnidadAnonimizable {
  readonly dimension: string;
  readonly sector: string | null;
  readonly pais: string;
  readonly rangoTamano: string | null;
  readonly rolParticipante: string | null;
  readonly tecnologia: string | null;
  readonly periodo: string | null;
  readonly estadoCategoria: string | null;
  readonly ruleVersion: string;
}

/** Una celda ya evaluada y lista para exportar -- forma CERRADA (ningun
 * campo adicional, ver generarJsonExportacion). */
export interface CeldaExportable {
  readonly datasetVersion: number;
  readonly dimension: string;
  readonly sector: string | null;
  readonly pais: string | null;
  readonly rangoTamano: string | null;
  readonly rolParticipante: string | null;
  readonly tecnologia: string | null;
  readonly periodo: string | null;
  readonly nivelGeneralizacion: NivelGeneralizacionExportacion;
  readonly estadoCategoria: string | null;
  readonly totalContribuciones: number;
  readonly totalOrganizaciones: number;
  readonly ruleVersion: string;
}

const CLAVE_AUSENTE = "∅"; // mismo sentinela que anonimizacion.ts -- nunca coincide con un valor real.

function claveIdentidad(c: { dimension: string; estadoCategoria: string | null; ruleVersion: string }): string {
  return `${c.dimension}\u0000${c.estadoCategoria ?? CLAVE_AUSENTE}\u0000${c.ruleVersion}`;
}

/** Un nivel de la cascada de generalizacion de esta exportacion --
 * distinto de (pero con el mismo espiritu que) NivelGeneralizacion de
 * anonimizacion.ts: aqui cada nivel tambien sabe que campos de
 * CeldaExportable completa (generalizarA) con el valor real vs. con
 * null, porque el nombre del nivel y la forma de la celda exportada
 * estan acoplados 1:1. */
interface NivelCascadaExportacion {
  readonly nombre: NivelGeneralizacionExportacion;
  /** Clave de agrupacion a este nivel -- SIEMPRE incluye la identidad
   * (dimension+estadoCategoria+ruleVersion) ademas de las dimensiones de
   * filtro que este nivel todavia conserva. */
  readonly clave: (c: ContribucionParaExportar) => string;
  /** Campos de filtro que este nivel conserva con su valor real -- el
   * resto (sector/pais/rangoTamano/rolParticipante/tecnologia/periodo)
   * sale null en la celda exportada. */
  readonly celdaDesde: (c: ContribucionParaExportar) => Pick<
    CeldaExportable,
    "sector" | "pais" | "rangoTamano" | "rolParticipante" | "tecnologia" | "periodo"
  >;
}

const NULOS_FILTRO = {
  sector: null,
  pais: null,
  rangoTamano: null,
  rolParticipante: null,
  tecnologia: null,
  periodo: null,
} as const;

const NIVELES_CASCADA_EXPORTACION: readonly NivelCascadaExportacion[] = [
  {
    nombre: "sector+pais+tamano+rol+tecnologia+periodo",
    clave: (c) =>
      `${claveIdentidad(c)}\u0000${normalizarClaveSegmento(c.sector)}\u0000${c.pais}\u0000${normalizarClaveSegmento(c.rangoTamano)}\u0000${normalizarClaveSegmento(c.rolParticipante)}\u0000${normalizarClaveSegmento(c.tecnologia)}\u0000${normalizarClaveSegmento(c.periodo)}`,
    celdaDesde: (c) => ({
      sector: c.sector,
      pais: c.pais,
      rangoTamano: c.rangoTamano,
      rolParticipante: c.rolParticipante,
      tecnologia: c.tecnologia,
      periodo: c.periodo,
    }),
  },
  {
    nombre: "sector+pais+tamano+rol",
    clave: (c) =>
      `${claveIdentidad(c)}\u0000${normalizarClaveSegmento(c.sector)}\u0000${c.pais}\u0000${normalizarClaveSegmento(c.rangoTamano)}\u0000${normalizarClaveSegmento(c.rolParticipante)}`,
    celdaDesde: (c) => ({
      ...NULOS_FILTRO,
      sector: c.sector,
      pais: c.pais,
      rangoTamano: c.rangoTamano,
      rolParticipante: c.rolParticipante,
    }),
  },
  {
    nombre: "sector+pais+tamano",
    clave: (c) => `${claveIdentidad(c)}\u0000${normalizarClaveSegmento(c.sector)}\u0000${c.pais}\u0000${normalizarClaveSegmento(c.rangoTamano)}`,
    celdaDesde: (c) => ({ ...NULOS_FILTRO, sector: c.sector, pais: c.pais, rangoTamano: c.rangoTamano }),
  },
  {
    nombre: "sector+pais",
    clave: (c) => `${claveIdentidad(c)}\u0000${normalizarClaveSegmento(c.sector)}\u0000${c.pais}`,
    celdaDesde: (c) => ({ ...NULOS_FILTRO, sector: c.sector, pais: c.pais }),
  },
  {
    nombre: "pais",
    clave: (c) => `${claveIdentidad(c)}\u0000${c.pais}`,
    celdaDesde: (c) => ({ ...NULOS_FILTRO, pais: c.pais }),
  },
  {
    nombre: "dimension",
    clave: (c) => claveIdentidad(c),
    celdaDesde: () => NULOS_FILTRO,
  },
];

interface GrupoIdentidad {
  readonly dimension: string;
  readonly estadoCategoria: string | null;
  readonly ruleVersion: string;
  readonly miembros: ContribucionParaExportar[];
}

/** Resultado discriminado de construirCeldasExportables() -- ver
 * cabecera del archivo (correccion 2026-12-06). El caso `ok: false` NUNCA
 * lleva informacion de que identidad especifica no fue publicable (ni
 * claves, ni conteos) -- el llamador (generacionExportacion.ts) solo
 * necesita saber que la exportacion entera debe fallar. */
export type ResultadoCeldasExportables =
  | { readonly ok: true; readonly celdas: readonly CeldaExportable[] }
  | { readonly ok: false };

/**
 * Re-evalua k-anonimato por celda y arma la lista de celdas publicables,
 * ya ordenada deterministicamente -- o determina que al menos una
 * identidad no es publicable ni siquiera al nivel mas general
 * ("dimension"), en cuyo caso devuelve `{ ok: false }` y el llamador
 * nunca debe serializar ni subir ninguna fila (fail-closed de TODO el
 * archivo, no celda por celda). Pura -- mismo dataset de entrada, mismo
 * resultado siempre (no depende de Date.now/Math.random ni del orden de
 * iteracion de ningun Map/Set salvo donde ese orden ya es el de primera
 * aparicion, documentado en anonimizacion.ts).
 */
export function construirCeldasExportables(
  contribuciones: readonly ContribucionParaExportar[],
  numeroVersion: number,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): ResultadoCeldasExportables {
  // Paso 1: agrupar por identidad (dimension, estadoCategoria, ruleVersion).
  const gruposPorIdentidad = new Map<string, GrupoIdentidad>();
  for (const c of contribuciones) {
    const clave = claveIdentidad(c);
    const existente = gruposPorIdentidad.get(clave);
    if (existente) {
      existente.miembros.push(c);
    } else {
      gruposPorIdentidad.set(clave, { dimension: c.dimension, estadoCategoria: c.estadoCategoria, ruleVersion: c.ruleVersion, miembros: [c] });
    }
  }

  const celdas: CeldaExportable[] = [];
  // Se seguro iterando TODOS los grupos (nunca cortar apenas se detecta
  // el primer fallo) para que el resultado sea deterministico y nunca
  // dependa de en que orden el Map itera los grupos -- pero ninguna fila
  // se considera valida para subir si CUALQUIER grupo fallo.
  let huboIdentidadNoPublicable = false;

  for (const grupo of gruposPorIdentidad.values()) {
    // Cascada de 6 niveles (ver cabecera): en cada nivel se re-agrupan
    // SOLO las contribuciones que no alcanzaron el umbral en el nivel
    // anterior, nunca las que ya se publicaron mas arriba. El ultimo
    // nivel ("dimension") agrupa todo lo que quede en un unico grupo
    // (clave constante) -- equivalente al "pool combinado" que el codigo
    // de 2 niveles anterior hacia a mano.
    let pendientes: ContribucionParaExportar[] = grupo.miembros;

    for (const nivel of NIVELES_CASCADA_EXPORTACION) {
      if (pendientes.length === 0) break;

      const porClave = agruparPorClave(pendientes, nivel.clave);
      const siguientesPendientes: ContribucionParaExportar[] = [];

      for (const miembros of porClave.values()) {
        const totalOrganizaciones = contarOrganizacionesUnicas(miembros);
        if (totalOrganizaciones >= umbral) {
          celdas.push({
            datasetVersion: numeroVersion,
            dimension: grupo.dimension,
            ...nivel.celdaDesde(miembros[0]!),
            nivelGeneralizacion: nivel.nombre,
            estadoCategoria: grupo.estadoCategoria,
            totalContribuciones: miembros.length,
            totalOrganizaciones,
            ruleVersion: grupo.ruleVersion,
          });
        } else {
          siguientesPendientes.push(...miembros);
        }
      }

      pendientes = siguientesPendientes;
    }

    if (pendientes.length > 0) {
      // CORRECCION 2026-12-06 (sigue aplicando con 6 niveles): ya NO se
      // suprime solo esta identidad -- se marca que TODA la exportacion
      // debe fallar (fail-closed de archivo completo, ver cabecera). Se
      // sigue iterando el resto de los grupos (nunca `break`) solo para
      // mantener el resultado deterministico frente al orden de
      // iteracion del Map, nunca porque el resto de `celdas` vaya a
      // usarse.
      huboIdentidadNoPublicable = true;
    }
  }

  if (huboIdentidadNoPublicable) {
    return { ok: false };
  }

  // Orden determinista: dimension, luego estadoCategoria (vacio
  // primero), luego ruleVersion, luego sector/pais/rangoTamano/
  // rolParticipante/tecnologia/periodo (vacio primero) -- nunca depende
  // del orden de iteracion de los Map usados arriba.
  const celdasOrdenadas = celdas.sort((a, b) => {
    if (a.dimension !== b.dimension) return a.dimension < b.dimension ? -1 : 1;
    const eaA = a.estadoCategoria ?? "";
    const eaB = b.estadoCategoria ?? "";
    if (eaA !== eaB) return eaA < eaB ? -1 : 1;
    if (a.ruleVersion !== b.ruleVersion) return a.ruleVersion < b.ruleVersion ? -1 : 1;
    const camposOrden: (keyof CeldaExportable)[] = ["sector", "pais", "rangoTamano", "rolParticipante", "tecnologia", "periodo"];
    for (const campo of camposOrden) {
      const vA = (a[campo] as string | null) ?? "";
      const vB = (b[campo] as string | null) ?? "";
      if (vA !== vB) return vA < vB ? -1 : 1;
    }
    return 0;
  });

  return { ok: true, celdas: celdasOrdenadas };
}
// Serializacion -- CSV (RFC4180 via PapaParse.unparse, ya dependencia
// del proyecto -- ver sanitizacionCsv.ts) y JSON (forma cerrada,
// versionada).
// ============================================================

function celdaComoFilaCsv(c: CeldaExportable): Record<(typeof COLUMNAS_EXPORTACION)[number], string> {
  // Proteccion de inyeccion de formulas (OWASP CSV Injection) -- se
  // aplica SOLO aqui, al construir el archivo de salida, nunca sobre un
  // valor que se vaya a comparar/deduplicar (mismo principio que
  // sanitizacionCsv.ts). dimension/sector/pais/rangoTamano/rolParticipante/tecnologia/estadoCategoria vienen en
  // ultima instancia de texto libre del cuestionario (Q5 y similares) --
  // podrian empezar con `=`/`+`/`-`/`@`/tab/CR.
  return {
    datasetVersion: String(c.datasetVersion),
    dimension: neutralizarCeldaParaHojaDeCalculo(c.dimension),
    sector: c.sector === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.sector),
    pais: c.pais === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.pais),
    rangoTamano: c.rangoTamano === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.rangoTamano),
    rolParticipante: c.rolParticipante === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.rolParticipante),
    tecnologia: c.tecnologia === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.tecnologia),
    periodo: c.periodo === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.periodo),
    nivelGeneralizacion: c.nivelGeneralizacion,
    estadoCategoria: c.estadoCategoria === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.estadoCategoria),
    totalContribuciones: String(c.totalContribuciones),
    totalOrganizaciones: String(c.totalOrganizaciones),
    ruleVersion: neutralizarCeldaParaHojaDeCalculo(c.ruleVersion),
  };
}

/**
 * CSV UTF-8, encabezado fijo, escape RFC4180 (PapaParse.unparse ya cita/
 * escapa cualquier campo con delimitador/comilla/salto de linea -- ver
 * sanitizacionCsv.ts cabecera), proteccion de formula CSV, saltos de
 * linea deterministas (LF fijo, nunca el separador del SO).
 */
export function generarCsvExportacion(celdas: readonly CeldaExportable[]): string {
  return Papa.unparse(
    { fields: [...COLUMNAS_EXPORTACION], data: celdas.map(celdaComoFilaCsv) },
    { newline: "\n" },
  );
}

/** Forma JSON versionada y CERRADA -- ningun campo adicional mas alla de
 * los listados aqui (TypeScript ya lo garantiza por tipo; el orden de
 * `filas` es el que ya dejo determinista construirCeldasExportables). */
export interface ExportacionJsonV1 {
  readonly version: 1;
  readonly datasetVersion: number;
  readonly filas: readonly CeldaExportable[];
}

export function generarJsonExportacion(numeroVersion: number, celdas: readonly CeldaExportable[]): string {
  const payload: ExportacionJsonV1 = { version: 1, datasetVersion: numeroVersion, filas: celdas };
  return JSON.stringify(payload);
}

// ============================================================
// Limites de tamano -- aplicados por la capa de infraestructura
// (exportacionDatasetJob.ts) DESPUES de generar el contenido completo en
// memoria, antes de subir nada.
// ============================================================

/** 10 MB -- limite fijado por Alex para el archivo generado (CSV o
 * JSON). */
export const MAX_BYTES_ARCHIVO_EXPORTACION = 10 * 1024 * 1024;

/** Limite explicito de FILAS AGREGADAS (celdas ya generalizadas, nunca
 * contribuciones crudas) -- Alex pidio "un maximo explicito" sin fijar
 * el numero; se elige 50 000 por ser un orden de magnitud muy por
 * encima de cualquier combinacion real de (dimension, estadoCategoria,
 * ruleVersion, sector) dado el catalogo cerrado y acotado de dimensiones/
 * categorias del cuestionario -- sujeto a confirmacion/ajuste de Alex,
 * documentado explicitamente en el reporte de entrega de este PR. */
export const MAX_FILAS_EXPORTACION = 50_000;
