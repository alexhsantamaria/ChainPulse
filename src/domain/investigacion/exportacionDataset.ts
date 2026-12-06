// Dominio puro -- Incremento 6 (Investigacion), PR7: forma segura y
// deterministica del archivo de exportacion de un DatasetVersion
// PUBLICADO. Sin Prisma, sin Next, sin I/O -- mismo criterio que
// anonimizacion.ts (PR2): toma filas ya extraidas por la capa de
// infraestructura (exportacionDatasetJob.ts) y decide que celda se
// publica, en que nivel de generalizacion, y como se serializa a
// CSV/JSON. Reutiliza generalizarHastaUmbral/contarOrganizacionesUnicas
// de anonimizacion.ts para TODA decision de umbral -- este archivo nunca
// reimplementa esa aritmetica, solo la orquesta a nivel de celda
// exportable y arma el archivo de salida.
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
// columnas semanticamente distintas si se agruparan). El UNICO campo
// sujeto a generalizacion/supresion es `sector`, tal como especifica la
// lista de columnas de Alex ("sector nullable cuando el nivel
// generalizado lo suprima" -- ningun otro campo se describe como
// nullable/generalizable).
//
// Algoritmo (generalizacion jerarquica, 2 niveles, igual vocabulario que
// NIVELES_GENERALIZACION de construccionDataset.ts: "sector+dimension" ->
// "dimension"):
//   1. Agrupar las contribuciones por (dimension, estadoCategoria,
//      ruleVersion, sector) -- la clave MAS especifica.
//   2. Si ese grupo ya alcanza el umbral de organizaciones unicas por si
//      solo, se exporta tal cual: nivelGeneralizacion="sector+dimension",
//      sector = el valor real.
//   3. Los grupos que NO alcanzan el umbral en el paso 2 se agrupan de
//      nuevo, esta vez SOLO por (dimension, estadoCategoria,
//      ruleVersion) -- el sector se generaliza (se descarta, nunca se
//      "adivina" un valor intermedio) y TODAS sus contribuciones se
//      combinan en un unico grupo pool mas amplio.
//   4. Si ese grupo combinado alcanza el umbral, se exporta UNA sola fila
//      con sector=null, nivelGeneralizacion="dimension".
//   5. Si ni siquiera el grupo combinado alcanza el umbral -- "fallar
//      cerrado": TODA la exportacion falla. CORRECCION (ronda de
//      revision de Alex, 2026-12-06): la version anterior de este
//      archivo suprimia SOLO esa combinacion (dimension, estadoCategoria,
//      ruleVersion) y seguia exportando las demas celdas publicables --
//      eso es exactamente la "exportacion parcial" que Alex prohibio
//      explicitamente ("si UNA celda no alcanza k ni siquiera al nivel
//      mas general, falla toda la exportacion; nunca producir un archivo
//      parcial"). Ahora construirCeldasExportables() devuelve un
//      resultado discriminado: si CUALQUIER identidad no es publicable
//      ni siquiera al nivel "dimension", el resultado completo es
//      `{ ok: false }` -- nunca se serializa ni se sube ninguna fila,
//      aunque el resto de las celdas SI fueran publicables por separado.
//      El resultado de fallo nunca incluye claves, conteos ni ningun
//      detalle de que identidad especifica fallo (evita filtrar
//      informacion de una celda con muestra insuficiente en logs/
//      errores).
//
// "nunca escribir una exportacion parcial" (instruccion de Alex) cubre
// AMBOS niveles: la atomicidad del archivo final (generarlo completo en
// memoria y subirlo una sola vez, responsabilidad de la capa de
// infraestructura) Y la decision de que celdas incluye (si una sola
// celda no es publicable, el archivo entero no se genera).
import Papa from "papaparse";
import {
  contarOrganizacionesUnicas,
  generalizarHastaUmbral,
  UMBRAL_K_ANONIMATO_DEFAULT,
  type NivelGeneralizacion,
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
  "nivelGeneralizacion",
  "estadoCategoria",
  "totalContribuciones",
  "totalOrganizaciones",
  "ruleVersion",
] as const;

export type NivelGeneralizacionExportacion = "sector+dimension" | "dimension";

/** Fila de entrada -- exactamente los campos no identificables de
 * DatasetContribution que esta exportacion necesita (nunca id,
 * datasetVersionId, orgAnonimaId en claro mas alla de contarlo, ni
 * createdAt). `orgAnonimaId` se usa SOLO para contar organizaciones
 * unicas -- nunca se expone en la celda exportable resultante. */
export interface ContribucionParaExportar extends UnidadAnonimizable {
  readonly dimension: string;
  readonly sector: string | null;
  readonly estadoCategoria: string | null;
  readonly ruleVersion: string;
}

/** Una celda ya evaluada y lista para exportar -- forma CERRADA (ningun
 * campo adicional, ver generarJsonExportacion). */
export interface CeldaExportable {
  readonly datasetVersion: number;
  readonly dimension: string;
  readonly sector: string | null;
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

function claveSectorDimension(c: ContribucionParaExportar): string {
  return `${claveIdentidad(c)}\u0000${c.sector ?? CLAVE_AUSENTE}`;
}

const NIVELES_GENERALIZACION_EXPORTACION: readonly NivelGeneralizacion<ContribucionParaExportar>[] = [
  { nombre: "sector+dimension", clave: claveSectorDimension },
  { nombre: "dimension", clave: claveIdentidad },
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
 * identidad no es publicable ni siquiera al nivel mas general, en cuyo
 * caso devuelve `{ ok: false }` y el llamador nunca debe serializar ni
 * subir ninguna fila (fail-closed de TODO el archivo, no celda por
 * celda). Pura -- mismo dataset de entrada, mismo resultado siempre (no
 * depende de Date.now/Math.random ni del orden de iteracion de ningun
 * Map/Set salvo donde ese orden ya es el de primera aparicion,
 * documentado en anonimizacion.ts).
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
    // Paso 1b: dentro de esta identidad, sub-agrupar por sector real --
    // cada sub-grupo que alcance el umbral por si solo se exporta ya
    // (nivel "sector+dimension"); el resto se combina en el paso 2.
    const porSector = new Map<string, ContribucionParaExportar[]>();
    for (const m of grupo.miembros) {
      const claveSector = m.sector ?? CLAVE_AUSENTE;
      const lista = porSector.get(claveSector);
      if (lista) lista.push(m);
      else porSector.set(claveSector, [m]);
    }

    const pendientesDeGeneralizar: ContribucionParaExportar[] = [];

    for (const [claveSector, miembrosSector] of porSector) {
      const totalOrganizaciones = contarOrganizacionesUnicas(miembrosSector);
      if (totalOrganizaciones >= umbral) {
        celdas.push({
          datasetVersion: numeroVersion,
          dimension: grupo.dimension,
          sector: claveSector === CLAVE_AUSENTE ? null : claveSector,
          nivelGeneralizacion: "sector+dimension",
          estadoCategoria: grupo.estadoCategoria,
          totalContribuciones: miembrosSector.length,
          totalOrganizaciones,
          ruleVersion: grupo.ruleVersion,
        });
      } else {
        pendientesDeGeneralizar.push(...miembrosSector);
      }
    }

    if (pendientesDeGeneralizar.length === 0) continue;

    // Paso 2: generalizar -- combinar TODO lo pendiente de esta
    // identidad (sin importar su sector original) y re-evaluar al nivel
    // "dimension" (sector descartado). generalizarHastaUmbral() ya
    // implementa exactamente "probar el nivel y, si no alcanza, fallar
    // cerrado" -- aqui se le pasa solo el nivel "dimension" (el
    // "sector+dimension" ya se resolvio arriba, por sub-grupo real, no
    // tiene sentido volver a probarlo sobre el pool combinado).
    const resultado = generalizarHastaUmbral(
      pendientesDeGeneralizar,
      pendientesDeGeneralizar[0]!,
      [NIVELES_GENERALIZACION_EXPORTACION[1]!], // solo el nivel "dimension"
      umbral,
    );

    if (resultado.publicable) {
      celdas.push({
        datasetVersion: numeroVersion,
        dimension: grupo.dimension,
        sector: null,
        nivelGeneralizacion: "dimension",
        estadoCategoria: grupo.estadoCategoria,
        totalContribuciones: resultado.totalContribuciones,
        totalOrganizaciones: resultado.totalOrganizaciones,
        ruleVersion: grupo.ruleVersion,
      });
    } else {
      // CORRECCION 2026-12-06: ya NO se suprime solo esta identidad --
      // se marca que TODA la exportacion debe fallar (fail-closed de
      // archivo completo, ver cabecera). Se sigue iterando el resto de
      // los grupos (nunca `break`) solo para mantener el resultado
      // deterministico frente al orden de iteracion del Map, nunca
      // porque el resto de `celdas` vaya a usarse.
      huboIdentidadNoPublicable = true;
    }
  }

  if (huboIdentidadNoPublicable) {
    return { ok: false };
  }

  // Orden determinista: dimension, luego estadoCategoria (vacio
  // primero), luego ruleVersion, luego sector (vacio primero) -- nunca
  // depende del orden de iteracion de los Map usados arriba.
  const celdasOrdenadas = celdas.sort((a, b) => {
    if (a.dimension !== b.dimension) return a.dimension < b.dimension ? -1 : 1;
    const eaA = a.estadoCategoria ?? "";
    const eaB = b.estadoCategoria ?? "";
    if (eaA !== eaB) return eaA < eaB ? -1 : 1;
    if (a.ruleVersion !== b.ruleVersion) return a.ruleVersion < b.ruleVersion ? -1 : 1;
    const sA = a.sector ?? "";
    const sB = b.sector ?? "";
    if (sA !== sB) return sA < sB ? -1 : 1;
    return 0;
  });

  return { ok: true, celdas: celdasOrdenadas };
}

// ============================================================
// Serializacion -- CSV (RFC4180 via PapaParse.unparse, ya dependencia
// del proyecto -- ver sanitizacionCsv.ts) y JSON (forma cerrada,
// versionada).
// ============================================================

function celdaComoFilaCsv(c: CeldaExportable): Record<(typeof COLUMNAS_EXPORTACION)[number], string> {
  // Proteccion de inyeccion de formulas (OWASP CSV Injection) -- se
  // aplica SOLO aqui, al construir el archivo de salida, nunca sobre un
  // valor que se vaya a comparar/deduplicar (mismo principio que
  // sanitizacionCsv.ts). dimension/sector/estadoCategoria vienen en
  // ultima instancia de texto libre del cuestionario (Q5 y similares) --
  // podrian empezar con `=`/`+`/`-`/`@`/tab/CR.
  return {
    datasetVersion: String(c.datasetVersion),
    dimension: neutralizarCeldaParaHojaDeCalculo(c.dimension),
    sector: c.sector === null ? "" : neutralizarCeldaParaHojaDeCalculo(c.sector),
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
