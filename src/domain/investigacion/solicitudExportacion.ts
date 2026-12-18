// Dominio puro -- Incremento 6 (Investigacion), PR5: CONTRATO de una
// solicitud de exportacion de un DatasetVersion para el actor
// INVESTIGADOR. Sin Prisma, sin Next -- mismo criterio que
// src/domain/*.ts (funciones puras, testeables sin infraestructura).
//
// ALCANCE DELIBERADAMENTE LIMITADO (instruccion explicita de Alex, PR5):
// este modulo (y la ruta que lo usa, ../../app/api/research/datasets/
// [version]/export/route.ts) SOLO valida la forma de la solicitud y
// confirma que el dataset es elegible (PUBLICADO, no retirado) -- NUNCA
// genera una URL firmada, NUNCA toca el cliente R2, y NUNCA persiste el
// ESTADO de una solicitud de exportacion (pendiente/lista/fallida,
// reintentable de forma idempotente). Esa persistencia necesita un
// modelo Prisma nuevo (p.ej. "SolicitudExportacionInvestigador": estado,
// formato, datasetVersionId, usuarioPlataformaId, una clave de
// idempotencia, createdAt/completadaEn) que NO existe todavia en
// schema.prisma -- confirmado por auditoria antes de escribir este
// archivo (grep de "Exportacion"/"export" en prisma/schema.prisma, PR5).
// Crear esa tabla es una migracion nueva, fuera del alcance autorizado de
// PR5 ("si no existe una forma persistente/idempotente de representar el
// estado de exportacion, detente y reporta la necesidad de schema; no
// improvises almacenamiento en memoria") -- este archivo es exactamente
// ese reporte, en forma de contrato listo para cuando se autorice.
import { z } from "zod";

export const FORMATOS_EXPORTACION_SOPORTADOS = ["CSV", "JSON"] as const;
export type FormatoExportacion = (typeof FORMATOS_EXPORTACION_SOPORTADOS)[number];

// I6-21 (auditoria 2026-12-15, fila P de la matriz v12): filtros REALES
// de la solicitud de exportacion -- hasta aqui, las 6 dimensiones de
// DatasetContribution (schema.prisma) solo se usaban para la cascada de
// generalizacion k-anonima (exportacionDataset.ts, PR7: sector es el
// UNICO campo que se generaliza/suprime), nunca para restringir QUE
// filas crudas entran a esa agregacion. Este bloque agrega esa capa de
// restriccion -- los filtros narrowean la POBLACION de entrada antes de
// construirCeldasExportables(); nunca tocan como se decide
// generalizar/suprimir una celda (eso sigue siendo exclusivo de
// exportacionDataset.ts, sin cambios).
//
// CORRECCION A LA AUDITORIA DEL 2026-12-15 (vigente al escribir este
// archivo por primera vez): el texto original de I6-21 nombra 6
// dimensiones ("pais/sector/tamano/rol/tecnologia/periodo") y afirma
// "sin migracion nueva". Verificado contra el schema real en ese momento:
// "tecnologia" no existia en DatasetContribution ni en ningun otro lado
// del codigo, asi que se dejo deliberadamente fuera (no se inventa un
// campo nuevo sin autorizacion de schema explicita). Y "sin migracion
// nueva" tampoco era correcto: el job que arma el archivo corre ASINCRONO
// (pg-boss, potencialmente mucho despues del POST original, ver
// generacionExportacion.ts) -- los filtros tienen que persistir en alguna
// columna para que ese job, horas despues, sepa que filtrar. Decision
// explicita de Alex (2026-12-15): agregar una columna nueva
// (SolicitudExportacionInvestigador.filtros, Json? nullable, aditiva) en
// vez de reutilizar BitacoraAccesoInvestigador.filtrosUsados (que es
// auditoria append-only, no almacenamiento operativo) -- ver la
// migracion de PR-I6-21.
//
// FOLLOW-UP (2026-12-16): horas despues de lo anterior, ese mismo dia,
// una reconciliacion de ramas separada agrego las columnas reales
// `tecnologia` (codigo cerrado de PreguntaVersion.codigo="Q5-fuente",
// ver DatasetContribution en schema.prisma) y `periodo` (bucket
// trimestral fijo "AAAA-Tn", ej. "2026-T4") a DatasetContribution para
// I6-14/I6-23 (ver chainpulse/reconciliacion-i6-04-i6-21-filtros-
// tecnologia-real-2026-12-15.md y src/domain/investigacion/
// comparacionGrupos.ts). Este archivo quedo desactualizado respecto a
// esa migracion hasta este follow-up: ambas se agregan ahora como
// dimension de filtro mas, mismo patron `{in:[...]}` que las otras 5.
//
// Periodo = rango de dias CALENDARIO en UTC sobre
// DatasetContribution.createdAt ("desde" 00:00:00.000Z inclusive,
// "hasta" 23:59:59.999Z inclusive). Deliberadamente NO se reutiliza el
// patron de zona horaria configurable de src/domain/zonaHoraria.ts (ese
// resuelve el dia calendario LOCAL de una cadena/empresa tenant para
// KPIs operativos) -- Investigacion es explicitamente no-tenant y esta
// columna es "cuando se genero la contribucion anonima", no un evento de
// negocio de una empresa con zona horaria propia. UTC fijo, sin
// ambiguedad, documentado aqui para que una futura sesion no intente
// "arreglarlo" copiando ese otro patron sin necesidad.
//
// OJO -- nombre que puede confundir: lo de arriba es "desde"/"hasta"
// (rango de FECHAS sobre createdAt), un concepto distinto de la
// dimension `periodo` agregada abajo (DatasetContribution.periodo,
// bucket TRIMESTRAL fijo tipo "2026-T4" -- categorica, `{in:[...]}`,
// nunca un rango, igual que pais/sector/etc.). Un investigador puede
// combinar los dos (p.ej. periodo=["2026-T4"] Y desde/hasta acotando
// todavia mas); no son alternativas entre si.
export const DIMENSIONES_FILTRO_EXPORTACION = [
  "pais",
  "sector",
  "subsector",
  "rangoTamano",
  "rolParticipante",
  "tecnologia",
  "periodo",
] as const;
export type DimensionFiltroExportacion = (typeof DIMENSIONES_FILTRO_EXPORTACION)[number];

const FILTRO_MAX_VALORES_POR_DIMENSION = 10;
const FILTRO_LONGITUD_MAX_VALOR = 120;

const FECHA_CALENDARIO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD real (rechaza "2026-02-30": Date la "normaliza" a marzo,
 * asi que el round-trip a ISO deja de coincidir con el valor recibido --
 * mismo tipo de chequeo de forma+canonicalizacion que
 * esZonaHorariaIanaValida() en zonaHoraria.ts, aplicado aqui a fechas en
 * vez de zonas). */
function esFechaCalendarioValida(valor: string): boolean {
  if (!FECHA_CALENDARIO_REGEX.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime())) return false;
  return fecha.toISOString().slice(0, 10) === valor;
}

const fechaCalendarioSchema = z.string().trim().refine(esFechaCalendarioValida, {
  message: "Fecha calendario invalida (se espera YYYY-MM-DD)",
});

function listaFiltroSchema() {
  return z.array(z.string().trim().min(1).max(FILTRO_LONGITUD_MAX_VALOR)).min(1).max(FILTRO_MAX_VALORES_POR_DIMENSION);
}

// .strict(): un nombre de dimension no reconocido (un typo, o una
// dimension que todavia no exista en el schema -- ver el historial de
// cabecera de este bloque, el mismo caso que vivio "tecnologia" hasta el
// follow-up del 2026-12-16) debe rechazarse EXPLICITAMENTE con 400,
// nunca ignorarse en silencio como si el investigador hubiera filtrado
// por algo que en realidad nunca se aplico.
const filtrosExportacionObjetoSchema = z
  .object({
    pais: listaFiltroSchema().optional(),
    sector: listaFiltroSchema().optional(),
    subsector: listaFiltroSchema().optional(),
    rangoTamano: listaFiltroSchema().optional(),
    rolParticipante: listaFiltroSchema().optional(),
    // Agregadas en el follow-up del 2026-12-16 (ver historial de
    // cabecera): DatasetContribution.tecnologia/periodo ya existian en
    // el schema para I6-14/I6-23, pero esta solicitud de exportacion
    // (I6-21) todavia no las aceptaba como filtro.
    tecnologia: listaFiltroSchema().optional(),
    periodo: listaFiltroSchema().optional(),
    desde: fechaCalendarioSchema.optional(),
    hasta: fechaCalendarioSchema.optional(),
  })
  .strict()
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, {
    message: "desde no puede ser posterior a hasta",
    path: ["desde"],
  });

export const filtrosExportacionSchema = filtrosExportacionObjetoSchema.optional();

export type FiltrosExportacionInvestigador = z.infer<typeof filtrosExportacionObjetoSchema>;

export const solicitudExportacionSchema = z.object({
  formato: z.enum(FORMATOS_EXPORTACION_SOPORTADOS),
  // Declaracion breve del investigador sobre el uso previsto -- no es un
  // campo de auditoria tecnica (eso ya lo cubre BitacoraAccesoInvestigador,
  // PR4), es parte del contrato de la solicitud en si.
  proposito: z.string().trim().min(1).max(500),
  // I6-21 -- opcional; ausente o {} equivalen a "sin filtro" (ver
  // normalizarFiltros()).
  filtros: filtrosExportacionSchema,
});

export type SolicitudExportacionInput = z.infer<typeof solicitudExportacionSchema>;

/** Forma canonica de un FiltrosExportacionInvestigador -- arrays
 * deduplicados y ordenados, SOLO las claves con contenido real (un
 * {} de entrada, o un objeto con arrays vacios, normaliza a
 * `undefined`). Punto UNICO de canonicalizacion: se usa tanto para
 * decidir "es la misma solicitud" (idempotencia, ver
 * infra/solicitudExportacion.ts) como para construir el WHERE del job
 * (ver construirWhereFiltrosExportacion) -- nunca se compara ni se
 * filtra con la forma cruda sin normalizar. */
export function normalizarFiltros(
  filtros: FiltrosExportacionInvestigador | null | undefined,
): FiltrosExportacionInvestigador | undefined {
  if (!filtros || typeof filtros !== "object") return undefined;
  const normalizado: Record<string, unknown> = {};
  for (const dimension of DIMENSIONES_FILTRO_EXPORTACION) {
    const valores = filtros[dimension];
    // Array.isArray() -- defensivo contra una columna JSONB corrupta o
    // una forma inesperada (p.ej. filtros.pais="Peru" en vez de
    // ["Peru"]): un valor que no es un array real nunca se trata como
    // lista de strings (.length/spread de un string tratarian sus
    // CARACTERES como valores de filtro, silenciosamente mal).
    if (Array.isArray(valores) && valores.length > 0) {
      const limpios = valores.filter((v): v is string => typeof v === "string" && v.length > 0);
      if (limpios.length > 0) normalizado[dimension] = [...new Set(limpios)].sort();
    }
  }
  if (typeof filtros.desde === "string" && filtros.desde) normalizado.desde = filtros.desde;
  if (typeof filtros.hasta === "string" && filtros.hasta) normalizado.hasta = filtros.hasta;
  return Object.keys(normalizado).length > 0 ? (normalizado as FiltrosExportacionInvestigador) : undefined;
}

/** Comparacion determinista para idempotencia (mismoContenido() en
 * infra/solicitudExportacion.ts): dos filtros "son el mismo" si
 * normalizan igual, nunca si son referencia-iguales ni si el JSON crudo
 * coincide byte a byte (el orden de un array de entrada nunca deberia
 * importar). */
export function filtrosIguales(
  a: FiltrosExportacionInvestigador | null | undefined,
  b: FiltrosExportacionInvestigador | null | undefined,
): boolean {
  return JSON.stringify(normalizarFiltros(a) ?? null) === JSON.stringify(normalizarFiltros(b) ?? null);
}

/** Construye el `where` PARCIAL (sin datasetVersionId -- eso lo agrega el
 * caller) que generacionExportacion.ts aplica sobre
 * tx.datasetContribution.findMany() ANTES de construirCeldasExportables().
 * Puro -- nunca importa Prisma; el objeto resultante es generico
 * (`in`/`gte`/`lte`) y el caller lo pasa tal cual como `where`.
 *
 * Deliberadamente NO es una frontera de seguridad: un investigador ya
 * esta autorizado para TODO el DatasetVersion (autorizarAccesoDataset
 * Investigador siguio corriendo igual, sin cambios); esto solo acota QUE
 * parte de lo que ya puede ver entra a esta exportacion puntual. La
 * frontera real de anti-reidentificacion (k-anonimato) sigue siendo
 * exclusiva de exportacionDataset.ts y nunca se toca aqui -- si un filtro
 * deja una poblacion demasiado chica, construirCeldasExportables() falla
 * cerrado exactamente igual que hoy sin filtros. */
export function construirWhereFiltrosExportacion(
  filtros: FiltrosExportacionInvestigador | null | undefined,
): Record<string, unknown> {
  const normalizado = normalizarFiltros(filtros);
  if (!normalizado) return {};

  const where: Record<string, unknown> = {};
  for (const dimension of DIMENSIONES_FILTRO_EXPORTACION) {
    const valores = normalizado[dimension];
    if (valores && valores.length > 0) {
      where[dimension] = { in: [...valores] };
    }
  }

  if (normalizado.desde || normalizado.hasta) {
    const createdAt: Record<string, Date> = {};
    if (normalizado.desde) createdAt.gte = new Date(`${normalizado.desde}T00:00:00.000Z`);
    if (normalizado.hasta) createdAt.lte = new Date(`${normalizado.hasta}T23:59:59.999Z`);
    where.createdAt = createdAt;
  }

  return where;
}
