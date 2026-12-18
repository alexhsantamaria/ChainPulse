// Infraestructura — Incremento 6 (Investigacion), PR3: job de
// construccion/recomputacion de DatasetVersion (MVP-DEFINITIVO.md Seccion
// 6.5; PLAN-DE-TRABAJO.md, bloque "Incremento 6 -- Investigacion": "k-
// anonimato/generalizacion como job en cola, nunca un calculo sincrono en
// una ruta web"). Reutiliza el dominio puro de PR2
// (src/domain/investigacion/anonimizacion.ts) para TODA decision de
// umbral/generalizacion -- este archivo solo hace I/O (Prisma) y arma los
// datos que ese dominio puro necesita.
//
// Alcance de fuente de datos de ESTE PR (decision explicita, documentada
// aca porque OrigenDatasetContribution.CUENTA_COMPLETA ya existe en el
// enum desde PR1 como valor "preparado para el futuro"): SOLO
// EVALUACION_ANONIMA (HallazgoExpres) tiene hoy una fuente de datos real
// y ya auditada (contextoSnapshot, R5-3). No existe todavia, en este
// repo, un equivalente "Hallazgo operacional anonimizable" para el flujo
// de cuenta completa (HallazgoCadena es tenant-scoped, con una forma de
// contextoSnapshot distinta -- comparaciones de cadena, no el modelo de 5
// dimensiones de V2 -- y leerlo para Investigacion implicaria un diseno
// nuevo de lectura cross-tenant + anonimizacion de empresaId que Alex no
// pidio en el alcance de este PR). CUENTA_COMPLETA queda sin
// implementacion de lectura aca -- ver calcularOrgAnonimaIdCuentaCompleta
// en orgAnonimaId.ts, lista para cuando un PR futuro defina esa fuente.
//
// Nunca JOIN contra hallazgos_expres_traza ni contra evaluaciones_expres_v2
// (R5-3) -- la UNICA tabla identificable que este archivo consulta, aparte
// de hallazgos_expres, es consentimientos_expres (para filtrar por
// consentimiento vigente), que en si misma no contiene PII (ver el
// comentario de ConsentimientoExpres en prisma/schema.prisma).
//
// Extension I6-12/I6-13 (2026-12-15, decision explicita de Alex): la
// evaluacion final SI incorpora dos agregados (tiempos/abandono, tasa de
// "no se") que necesitan leer evaluaciones_expres_v2/respuestas
// directamente -- esa lectura vive en agregadosOperativos.ts (OTRO
// archivo, con su propio SELECT explicito acotado a columnas no
// identificables, documentado en su propia cabecera), nunca aqui. La
// promesa de arriba sigue siendo literalmente cierta sobre ESTE archivo.
import { Prisma } from "@prisma/client";
import {
  ANONIMIZACION_RULE_VERSION,
  UMBRAL_K_ANONIMATO_DEFAULT,
  contarOrganizacionesUnicas,
  generalizarHastaUmbral,
  type NivelGeneralizacion,
  type ResultadoGeneralizacion,
  type UnidadAnonimizable,
} from "../../domain/investigacion/anonimizacion";
import { calcularOrgAnonimaIdEvaluacionAnonima } from "./orgAnonimaId";
import {
  calcularAgregadoTiemposYAbandono,
  calcularAgregadoTasaNoSe,
  serializarTasaNoSe,
  type ResultadoTasaNoSeSerializable,
  calcularAgregadoTasaCambioRespuesta,
  serializarTasaCambioRespuesta,
  type ResultadoTasaCambioRespuestaSerializable,
} from "./agregadosOperativos";
import type { ResultadoTiemposAbandono } from "../../domain/investigacion/tiemposAbandono";
import {
  calcularAgregadoMapaConexiones,
  serializarPrevalenciaMapaConexiones,
  type ResultadoPrevalenciaMapaConexionesSerializable,
} from "./mapaConexionesAgregado";
import {
  calcularAgregadoKpisInvestigacion,
  serializarAgregadoKpis,
  type ResultadoKpisAgregadosSerializable,
} from "./kpisAgregadosInvestigacion";
import {
  calcularAgregadoAccionesElegidas,
  serializarPrevalenciaAccionesElegidas,
  type ResultadoPrevalenciaAccionesElegidasSerializable,
} from "./accionesElegidasAgregado";
import {
  calcularAgregadoComparacionGrupos,
  serializarComparacionPorGrupos,
  type ResultadoComparacionGruposSerializable,
} from "./comparacionGruposAgregado";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxCobertura en src/infra/kpis/cobertura/importar.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxInvestigacion = any;

// ============================================================
// Checkpoint / manifiesto -- forma persistida en DatasetVersion.manifiesto
// ============================================================

export interface ChequeoConstruccion {
  readonly procesadoHastaCreatedAt: string; // ISO
  readonly procesadoHastaId: string;
}

export interface MetricaConstruccion {
  readonly filasExaminadas: number;
  readonly contribucionesAceptadas: number;
  readonly excluidasPorConsentimiento: number;
  readonly descartadasPorSnapshotInvalido: number;
  // I6-24/I6-25 (2026-12-16) -- cuantas CitaCualitativa (PENDIENTE_REVISION)
  // creo este job hasta ahora. Nunca cuenta publicadas/rechazadas -- eso
  // es decision del curador, en otro momento, fuera de este job.
  readonly citasCualitativasCreadas: number;
}

export interface ReclamoConstruccion {
  readonly jobId: string;
  readonly claimedAt: string; // ISO
}

export interface ResultadoEvaluacionCelda {
  readonly clave: string;
  readonly resultado: ResultadoGeneralizacion;
}

export interface EvaluacionManifiesto {
  readonly celdasPublicables: number;
  readonly celdasSuprimidas: number;
  readonly detalle: readonly ResultadoEvaluacionCelda[];
  readonly evaluadoEn: string; // ISO
}

export interface ErrorManifiesto {
  readonly mensaje: string; // ya sanitizado -- nunca PII, secretos ni contenido crudo
  readonly en: string; // ISO
}

export interface ManifiestoConstruccion {
  readonly version: 1;
  readonly claim?: ReclamoConstruccion;
  readonly checkpoint?: ChequeoConstruccion;
  readonly metrica: MetricaConstruccion;
  readonly ultimoError?: ErrorManifiesto;
  readonly evaluacion?: EvaluacionManifiesto;
  // Version del dominio puro de PR2 usada para evaluar esta version --
  // parte del "manifiesto de transformaciones" (MVP-DEFINITIVO.md Seccion
  // 6.5) que el investigador puede auditar. Se fija al crear la version y
  // se reafirma en cada evaluacion final.
  readonly ruleVersionAnonimizacion: string;
  // I6-12/I6-13 (§14.2) -- agregados operativos, calculados UNA VEZ en
  // evaluarCeldasYDecidirPublicacion (no son contribuciones por
  // hallazgo). tasaNoSe ya viene serializado (Map -> Record) porque esta
  // columna es JSONB -- ver agregadosOperativos.ts.
  readonly tiemposAbandono?: ResultadoTiemposAbandono;
  readonly tasaNoSe?: ResultadoTasaNoSeSerializable;
  // I6-13 (mitad "cambios de respuesta") -- mismo criterio que tasaNoSe
  // de arriba: ya serializado (Map -> Record) porque esta columna es
  // JSONB.
  readonly tasaCambioRespuesta?: ResultadoTasaCambioRespuestaSerializable;
  // I6-15 (§14.2) -- mismo criterio que tiemposAbandono/tasaNoSe de arriba:
  // agregado independiente, calculado siempre, ya serializado (Map ->
  // Record) porque esta columna es JSONB -- ver mapaConexionesAgregado.ts.
  // Devuelve siempre un Map vacio (prevalenciaPorPar: {}) mientras no
  // exista el consentimiento amplio de investigacion agregada -- "fallar
  // cerrado", no un bug (ver cabecera de mapaConexionesAgregado.ts).
  readonly mapaConexiones?: ResultadoPrevalenciaMapaConexionesSerializable;
  // I6-16 (§14.2) -- mismo criterio que mapaConexiones de arriba: agregado
  // independiente, calculado siempre, ya serializado -- ver
  // kpisAgregadosInvestigacion.ts. Devuelve siempre Maps vacios mientras
  // no exista el consentimiento compartido de cuenta completa (ver
  // consentimientoCuentaCompleta.ts) -- "fallar cerrado", no un bug.
  readonly kpisAgregados?: ResultadoKpisAgregadosSerializable;
  // I6-18 (§14.2) -- mismo criterio que mapaConexiones/kpisAgregados de
  // arriba: agregado independiente, ya serializado -- ver
  // accionesElegidasAgregado.ts. Devuelve siempre un Map vacio mientras no
  // exista el consentimiento compartido de cuenta completa -- "fallar
  // cerrado", no un bug.
  readonly accionesElegidas?: ResultadoPrevalenciaAccionesElegidasSerializable;
  // I6-14/I6-23 (§14.2/§14.3) -- mismo criterio que mapaConexiones/
  // kpisAgregados/accionesElegidas de arriba: agregado independiente, ya
  // serializado -- ver comparacionGruposAgregado.ts. A diferencia de esos
  // tres, este SI lee DatasetContribution directamente (misma tabla que
  // generacionExportacion.ts, sin RLS real -- nunca necesita el
  // consentimiento compartido de cuenta completa ni una funcion SQL
  // SECURITY DEFINER), asi que no tiene el mismo "Map vacio mientras no
  // exista tal consentimiento" que los otros tres.
  readonly comparacionGrupos?: ResultadoComparacionGruposSerializable;
}

const METRICA_VACIA: MetricaConstruccion = {
  filasExaminadas: 0,
  contribucionesAceptadas: 0,
  excluidasPorConsentimiento: 0,
  descartadasPorSnapshotInvalido: 0,
  citasCualitativasCreadas: 0,
};

/** Parseo defensivo del JSON -- un manifiesto ausente/corrupto nunca
 * tira: se trata como "sin checkpoint todavia" (arranca desde el
 * principio), nunca se asume una forma sin validarla. */
export function parsearManifiesto(valor: unknown): ManifiestoConstruccion {
  if (valor === null || typeof valor !== "object") {
    return { version: 1, metrica: METRICA_VACIA, ruleVersionAnonimizacion: ANONIMIZACION_RULE_VERSION };
  }
  const objeto = valor as Record<string, unknown>;
  const metrica =
    objeto.metrica && typeof objeto.metrica === "object"
      ? { ...METRICA_VACIA, ...(objeto.metrica as Partial<MetricaConstruccion>) }
      : METRICA_VACIA;
  return {
    version: 1,
    claim: objeto.claim as ReclamoConstruccion | undefined,
    checkpoint: objeto.checkpoint as ChequeoConstruccion | undefined,
    metrica,
    ultimoError: objeto.ultimoError as ErrorManifiesto | undefined,
    evaluacion: objeto.evaluacion as EvaluacionManifiesto | undefined,
    ruleVersionAnonimizacion:
      typeof objeto.ruleVersionAnonimizacion === "string"
        ? objeto.ruleVersionAnonimizacion
        : ANONIMIZACION_RULE_VERSION,
    tiemposAbandono: objeto.tiemposAbandono as ResultadoTiemposAbandono | undefined,
    tasaNoSe: objeto.tasaNoSe as ResultadoTasaNoSeSerializable | undefined,
    tasaCambioRespuesta: objeto.tasaCambioRespuesta as ResultadoTasaCambioRespuestaSerializable | undefined,
    mapaConexiones: objeto.mapaConexiones as ResultadoPrevalenciaMapaConexionesSerializable | undefined,
    kpisAgregados: objeto.kpisAgregados as ResultadoKpisAgregadosSerializable | undefined,
    accionesElegidas: objeto.accionesElegidas as ResultadoPrevalenciaAccionesElegidasSerializable | undefined,
    comparacionGrupos: objeto.comparacionGrupos as ResultadoComparacionGruposSerializable | undefined,
  };
}

function manifiestoAJson(manifiesto: ManifiestoConstruccion): Prisma.InputJsonValue {
  // JSON.parse(JSON.stringify(...)) -- forma simple de obtener un
  // Prisma.InputJsonValue valido a partir de un objeto TS con campos
  // opcionales (undefined), que JSONB no acepta tal cual.
  return JSON.parse(JSON.stringify(manifiesto)) as Prisma.InputJsonValue;
}

/** Mensaje de error sanitizado para persistir en el manifiesto -- nunca
 * el stack, nunca el error crudo (podria incluir fragmentos de una
 * consulta SQL con valores). Mismo criterio que logError() pero
 * reducido a una sola linea corta, pensada para guardarse en una
 * columna JSONB que el Investigador NUNCA lee (solo UsuarioPlataforma vía
 * un futuro panel operativo), pero igual nunca debe llevar PII/secretos. */
export function sanitizarMensajeError(err: unknown): string {
  const mensaje = err instanceof Error ? err.message : String(err);
  // Recorte duro de longitud -- nunca un volcado largo de datos.
  return mensaje.slice(0, 200);
}

// ============================================================
// Reclamo seguro (impide que dos workers procesen la misma version a la
// vez) -- SELECT ... FOR UPDATE dentro de una transaccion, mismo patron
// ya establecido en procesarFinalizacionConRetiroAutorizado()
// (src/infra/kpis/cobertura/importar.ts): el bloqueo de fila de Postgres
// serializa cualquier transaccion concurrente que intente el mismo
// SELECT ... FOR UPDATE sobre esta fila -- la segunda espera a que la
// primera termine (commit/rollback) y ve el claim YA escrito por la
// primera, nunca una condicion de carrera silenciosa.
//
// TTL de arrendamiento (claim): si el worker que reclamo se cae sin
// liberar (timeout de funcion serverless, caida de proceso), el claim
// vencido deja de bloquear a un worker nuevo pasado RECLAMO_TTL_MS --
// nunca bloquea una version para siempre por un worker muerto.
// ============================================================

export const RECLAMO_TTL_MS = 10 * 60 * 1000; // 10 minutos

export type ResultadoReclamo =
  | { readonly reclamado: true; readonly manifiesto: ManifiestoConstruccion; readonly estado: string }
  | { readonly reclamado: false; readonly motivo: "NO_ENCONTRADA" }
  | { readonly reclamado: false; readonly motivo: "NO_BORRADOR"; readonly estado: string }
  | { readonly reclamado: false; readonly motivo: "RECLAMADA_POR_OTRO_WORKER" };

interface FilaDatasetVersionBloqueada {
  id: string;
  estado: string;
  manifiesto: unknown;
}

/**
 * Reclama (o retoma) una DatasetVersion para construccion. Debe llamarse
 * dentro de una transaccion ya abierta (tx.$transaction) -- el SELECT ...
 * FOR UPDATE solo protege mientras esa transaccion siga abierta.
 */
export async function reclamarDatasetVersion(
  tx: TxInvestigacion,
  datasetVersionId: string,
  jobId: string,
  ahora: Date,
  ttlMs: number = RECLAMO_TTL_MS,
): Promise<ResultadoReclamo> {
  const filas: FilaDatasetVersionBloqueada[] = await tx.$queryRaw`
    SELECT "id", "estado", "manifiesto"
    FROM "dataset_versiones"
    WHERE "id" = ${datasetVersionId}
    FOR UPDATE
  `;
  const fila = filas[0];
  if (!fila) {
    return { reclamado: false, motivo: "NO_ENCONTRADA" };
  }
  if (fila.estado !== "BORRADOR") {
    return { reclamado: false, motivo: "NO_BORRADOR", estado: fila.estado };
  }

  const manifiesto = parsearManifiesto(fila.manifiesto);
  const claimVigente =
    manifiesto.claim !== undefined &&
    manifiesto.claim.jobId !== jobId &&
    ahora.getTime() - new Date(manifiesto.claim.claimedAt).getTime() < ttlMs;
  if (claimVigente) {
    return { reclamado: false, motivo: "RECLAMADA_POR_OTRO_WORKER" };
  }

  const manifiestoReclamado: ManifiestoConstruccion = {
    ...manifiesto,
    claim: { jobId, claimedAt: ahora.toISOString() },
  };
  await tx.datasetVersion.update({
    where: { id: datasetVersionId },
    data: { manifiesto: manifiestoAJson(manifiestoReclamado), construidoPorJobId: jobId },
  });

  return { reclamado: true, manifiesto: manifiestoReclamado, estado: fila.estado };
}

/** Crea una DatasetVersion BORRADOR nueva (numero = max(numero)+1, o 1 si
 * no existe ninguna) -- usada tanto para la primera construccion como
 * para una recomputacion completa (una version nueva, nunca se reescribe
 * una ya PUBLICADA/RETIRADA: "patron CuestionarioVersion", ver el
 * comentario de DatasetVersion en prisma/schema.prisma). */
export async function crearDatasetVersionBorrador(
  tx: TxInvestigacion,
  umbralOrganizaciones: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<{ id: string; numero: number }> {
  const maximo = await tx.datasetVersion.aggregate({ _max: { numero: true } });
  const numero = (maximo._max.numero ?? 0) + 1;
  const creada = await tx.datasetVersion.create({
    data: {
      numero,
      estado: "BORRADOR",
      umbralOrganizaciones,
      manifiesto: manifiestoAJson({
        version: 1,
        metrica: METRICA_VACIA,
        ruleVersionAnonimizacion: ANONIMIZACION_RULE_VERSION,
      }),
    },
    select: { id: true, numero: true },
  });
  return creada;
}

// ============================================================
// Extraccion de HallazgoExpres por lotes, con checkpoint de avance
// ============================================================

export interface FilaHallazgoExpresLote {
  readonly id: string;
  readonly evaluacionExpresV2Id: string;
  readonly dimension: string;
  readonly estadoCategoria: string | null;
  readonly ruleVersion: string;
  readonly contextoSnapshot: unknown;
  // I6-24/I6-25 (2026-12-16): segundo campo que este pipeline lee de
  // HallazgoExpres -- ya redactado por la ruta /complete, nunca el texto
  // libre original (ver comentario de HallazgoExpres.citaCualitativaRedactada
  // en prisma/schema.prisma). Presente solo en la primera fila de cada
  // evaluacion; null en el resto.
  readonly citaCualitativaRedactada: string | null;
  readonly createdAt: Date;
}

const EPOCA = new Date(0).toISOString();

/**
 * Siguiente lote de HallazgoExpres, estrictamente posterior al
 * checkpoint, ordenado por (createdAt, id) ascendente -- la comparacion
 * de fila (a, b) > (c, d) de Postgres evita perder/duplicar filas con
 * createdAt empatado (dos hallazgos creados en el mismo milisegundo).
 * SOLO columnas autorizadas (ver el comentario de HallazgoExpres en
 * prisma/schema.prisma) -- nunca un JOIN contra evaluaciones_expres_v2 ni
 * hallazgos_expres_traza.
 */
export async function obtenerSiguienteLoteHallazgosExpres(
  tx: TxInvestigacion,
  checkpoint: ChequeoConstruccion | undefined,
  batchSize: number,
): Promise<FilaHallazgoExpresLote[]> {
  const desdeFecha = checkpoint?.procesadoHastaCreatedAt ?? EPOCA;
  const desdeId = checkpoint?.procesadoHastaId ?? "";
  return tx.$queryRaw`
    SELECT "id", "evaluacionExpresV2Id", "dimension"::text AS "dimension", "estadoCategoria", "ruleVersion", "contextoSnapshot", "citaCualitativaRedactada", "createdAt"
    FROM "hallazgos_expres"
    WHERE ("createdAt", "id") > (${desdeFecha}::timestamp, ${desdeId})
    ORDER BY "createdAt" ASC, "id" ASC
    LIMIT ${batchSize}
  `;
}

interface FilaConsentimientoVigente {
  readonly evaluacionExpresV2Id: string;
  readonly aceptado: boolean;
  readonly retiradoEn: Date | null;
}

/**
 * Consentimiento VIGENTE mas reciente (finalidad=INVESTIGACION) por cada
 * evaluacionExpresV2Id del lote -- DISTINCT ON aprovecha el indice
 * (evaluacionExpresV2Id, finalidad, createdAt) ya existente (R5-18).
 * ConsentimientoExpres no es PII (ver su comentario en schema.prisma) --
 * leerlo para filtrar no viola la regla de "nunca PII/tablas
 * identificables" de este job.
 */
export async function obtenerConsentimientosVigentes(
  tx: TxInvestigacion,
  evaluacionIds: readonly string[],
): Promise<Map<string, boolean>> {
  const resultado = new Map<string, boolean>();
  if (evaluacionIds.length === 0) return resultado;
  const filas: FilaConsentimientoVigente[] = await tx.$queryRaw`
    SELECT DISTINCT ON ("evaluacionExpresV2Id") "evaluacionExpresV2Id", "aceptado", "retiradoEn"
    FROM "consentimientos_expres"
    WHERE "finalidad" = 'INVESTIGACION' AND "evaluacionExpresV2Id" IN (${Prisma.join(evaluacionIds)})
    ORDER BY "evaluacionExpresV2Id", "createdAt" DESC
  `;
  for (const fila of filas) {
    resultado.set(fila.evaluacionExpresV2Id, fila.aceptado === true && fila.retiradoEn === null);
  }
  return resultado;
}

// ============================================================
// Construccion de una DatasetContribution a partir de un HallazgoExpres
// ============================================================

export interface ContribucionAInsertar {
  readonly datasetVersionId: string;
  readonly origen: "EVALUACION_ANONIMA";
  readonly dimension: string;
  readonly sector: string | null;
  readonly subsector: string | null;
  readonly rangoTamano: string | null;
  readonly rolParticipante: string | null;
  readonly pais: string;
  // Ampliacion de filtros de Investigacion (I6-14/I6-21/I6-23,
  // requerimiento ampliado 2026-12-15) -- mismo tratamiento opcional que
  // sector/subsector/rangoTamano/rolParticipante.
  readonly tecnologia: string | null;
  readonly periodo: string | null;
  readonly preguntaCodigos: string[];
  readonly ruleVersion: string;
  readonly estadoCategoria: string | null;
  readonly orgAnonimaId: string;
}

function comoStringOpcional(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim().length > 0 ? valor : null;
}

function comoArregloDeStrings(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((v): v is string => typeof v === "string");
}

/**
 * Valida/parsea contextoSnapshot (Json, sin forma garantizada por el tipo
 * -- cruza un limite de I/O) y arma la fila de DatasetContribution a
 * insertar. Nunca lanza: un snapshot invalido devuelve { ok: false } para
 * que el caller lo cuente como descartado, en vez de tirar abajo el lote
 * entero por una sola fila malformada.
 */
export function construirContribucion(
  hallazgo: FilaHallazgoExpresLote,
  datasetVersionId: string,
): { ok: true; contribucion: ContribucionAInsertar } | { ok: false; motivo: string } {
  const snapshot = hallazgo.contextoSnapshot;
  if (snapshot === null || typeof snapshot !== "object") {
    return { ok: false, motivo: "CONTEXTO_SNAPSHOT_AUSENTE_O_INVALIDO" };
  }
  const objeto = snapshot as Record<string, unknown>;
  const pais = comoStringOpcional(objeto.pais);
  if (!pais) {
    // pais es NOT NULL en DatasetContribution -- sin un pais valido no se
    // puede construir una fila valida, se descarta esta fila.
    return { ok: false, motivo: "PAIS_AUSENTE_EN_SNAPSHOT" };
  }

  return {
    ok: true,
    contribucion: {
      datasetVersionId,
      origen: "EVALUACION_ANONIMA",
      dimension: hallazgo.dimension,
      sector: comoStringOpcional(objeto.sector),
      subsector: comoStringOpcional(objeto.subsector),
      rangoTamano: comoStringOpcional(objeto.rangoTamano),
      rolParticipante: comoStringOpcional(objeto.rolParticipante),
      pais,
      tecnologia: comoStringOpcional(objeto.tecnologia),
      periodo: comoStringOpcional(objeto.periodo),
      preguntaCodigos: comoArregloDeStrings(objeto.preguntaCodigos),
      ruleVersion: hallazgo.ruleVersion,
      estadoCategoria: hallazgo.estadoCategoria,
      orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima(hallazgo.evaluacionExpresV2Id),
    },
  };
}

// ============================================================
// I6-24/I6-25 (2026-12-16) -- citas cualitativas. UNA cita por
// evaluacion, nunca un agregado (a diferencia de ContribucionAInsertar).
// ============================================================

export interface CitaCualitativaAInsertar {
  readonly datasetVersionId: string;
  readonly textoRedactado: string;
}

/**
 * Null si esta fila de HallazgoExpres no trae un texto de cita (el caso
 * normal -- la mayoria de filas no son la primera de su evaluacion, y
 * muchas evaluaciones nunca respondieron la pregunta). El texto que llega
 * aqui YA esta redactado (ver persistirHallazgos.ts) -- esta funcion
 * nunca redacta nada, solo decide si corresponde insertar una fila.
 */
export function construirCitaCualitativaAInsertar(
  hallazgo: FilaHallazgoExpresLote,
  datasetVersionId: string,
): CitaCualitativaAInsertar | null {
  if (hallazgo.citaCualitativaRedactada === null) return null;
  return { datasetVersionId, textoRedactado: hallazgo.citaCualitativaRedactada };
}

// ============================================================
// Procesamiento de UN lote -- inserta contribuciones + avanza el
// checkpoint + acumula metricas, todo en la MISMA transaccion (atomicidad:
// un fallo a mitad de este lote revierte TODO -- nunca deja contribuciones
// insertadas sin que el checkpoint haya avanzado, ni al reves).
// ============================================================

export interface ResultadoLote {
  readonly numFilas: number;
  readonly numAceptadas: number;
  readonly numExcluidasPorConsentimiento: number;
  readonly numDescartadasPorSnapshotInvalido: number;
  readonly numCitasCualitativasCreadas: number;
  readonly checkpointNuevo: ChequeoConstruccion | undefined;
}

export async function procesarLoteConstruccion(
  tx: TxInvestigacion,
  datasetVersionId: string,
  manifiestoActual: ManifiestoConstruccion,
  batchSize: number,
): Promise<ResultadoLote> {
  const lote = await obtenerSiguienteLoteHallazgosExpres(tx, manifiestoActual.checkpoint, batchSize);
  if (lote.length === 0) {
    return {
      numFilas: 0,
      numAceptadas: 0,
      numExcluidasPorConsentimiento: 0,
      numDescartadasPorSnapshotInvalido: 0,
      numCitasCualitativasCreadas: 0,
      checkpointNuevo: manifiestoActual.checkpoint,
    };
  }

  const consentimientos = await obtenerConsentimientosVigentes(
    tx,
    [...new Set(lote.map((f) => f.evaluacionExpresV2Id))],
  );

  const aInsertar: ContribucionAInsertar[] = [];
  const citasAInsertar: CitaCualitativaAInsertar[] = [];
  let excluidasPorConsentimiento = 0;
  let descartadasPorSnapshotInvalido = 0;

  for (const hallazgo of lote) {
    const consentido = consentimientos.get(hallazgo.evaluacionExpresV2Id) ?? false;
    if (!consentido) {
      excluidasPorConsentimiento += 1;
      continue;
    }
    const construida = construirContribucion(hallazgo, datasetVersionId);
    if (!construida.ok) {
      descartadasPorSnapshotInvalido += 1;
      continue;
    }
    aInsertar.push(construida.contribucion);

    // Mismo gate de consentimiento que la contribucion de arriba -- una
    // evaluacion sin consentimiento vigente para Investigacion no deja
    // NINGUN rastro, ni agregado ni cita.
    const citaConstruida = construirCitaCualitativaAInsertar(hallazgo, datasetVersionId);
    if (citaConstruida !== null) {
      citasAInsertar.push(citaConstruida);
    }
  }

  if (aInsertar.length > 0) {
    await tx.datasetContribution.createMany({ data: aInsertar });
  }
  if (citasAInsertar.length > 0) {
    await tx.citaCualitativa.createMany({ data: citasAInsertar });
  }

  const ultimo = lote[lote.length - 1]!;
  const checkpointNuevo: ChequeoConstruccion = {
    procesadoHastaCreatedAt: ultimo.createdAt.toISOString(),
    procesadoHastaId: ultimo.id,
  };

  const metricaNueva: MetricaConstruccion = {
    filasExaminadas: manifiestoActual.metrica.filasExaminadas + lote.length,
    contribucionesAceptadas: manifiestoActual.metrica.contribucionesAceptadas + aInsertar.length,
    excluidasPorConsentimiento: manifiestoActual.metrica.excluidasPorConsentimiento + excluidasPorConsentimiento,
    descartadasPorSnapshotInvalido:
      manifiestoActual.metrica.descartadasPorSnapshotInvalido + descartadasPorSnapshotInvalido,
    citasCualitativasCreadas: manifiestoActual.metrica.citasCualitativasCreadas + citasAInsertar.length,
  };

  const manifiestoNuevo: ManifiestoConstruccion = {
    ...manifiestoActual,
    checkpoint: checkpointNuevo,
    metrica: metricaNueva,
  };

  await tx.datasetVersion.update({
    where: { id: datasetVersionId },
    data: {
      manifiesto: manifiestoAJson(manifiestoNuevo),
      totalContribuciones: { increment: aInsertar.length },
    },
  });

  return {
    numFilas: lote.length,
    numAceptadas: aInsertar.length,
    numExcluidasPorConsentimiento: excluidasPorConsentimiento,
    numDescartadasPorSnapshotInvalido: descartadasPorSnapshotInvalido,
    numCitasCualitativasCreadas: citasAInsertar.length,
    checkpointNuevo,
  };
}

// ============================================================
// Evaluacion final de celdas (k-anonimato, PR2) + decision de
// publicacion -- SOLO corre una vez que ya no quedan lotes por procesar.
// ============================================================

interface ContribucionParaEvaluar extends UnidadAnonimizable {
  readonly dimension: string;
  readonly sector: string | null;
}

const NIVELES_GENERALIZACION: readonly NivelGeneralizacion<ContribucionParaEvaluar>[] = [
  // Del mas especifico (sector+dimension) al mas general (solo
  // dimension) -- instanciacion concreta, para este PR, de la jerarquia
  // generica que PR2 (generalizarHastaUmbral) deja a cargo del llamador.
  // Ajustable mas adelante (mas niveles, otros campos) sin migracion --
  // vive enteramente en codigo de aplicacion.
  { nombre: "sector+dimension", clave: (u) => `${u.sector ?? "∅"}|${u.dimension}` },
  { nombre: "dimension", clave: (u) => u.dimension },
];

export interface FilaContribucionAlmacenada {
  readonly dimension: string;
  readonly sector: string | null;
  readonly orgAnonimaId: string;
}

export async function obtenerContribucionesVersion(
  tx: TxInvestigacion,
  datasetVersionId: string,
): Promise<FilaContribucionAlmacenada[]> {
  return tx.datasetContribution.findMany({
    where: { datasetVersionId },
    select: { dimension: true, sector: true, orgAnonimaId: true },
  });
}

export interface ResultadoEvaluacionFinal {
  readonly publicado: boolean;
  readonly evaluacion: EvaluacionManifiesto;
  readonly totalOrganizaciones: number;
}

/**
 * Evalua CADA dimension distinta presente en las contribuciones contra
 * el umbral, generalizando hasta "dimension" si hace falta
 * (generalizarHastaUmbral, PR2) -- "todas sus celdas cumplan el umbral"
 * (instruccion de Alex) significa: ninguna dimension falla cerrada ni
 * siquiera en el nivel mas general. Si alguna falla, la version NO se
 * publica (queda BORRADOR, con el detalle de que fallo en el
 * manifiesto) -- nunca se publica un dataset con una celda suprimida.
 */
export function evaluarCeldas(
  contribuciones: readonly FilaContribucionAlmacenada[],
  umbral: number,
  ahora: Date,
): ResultadoEvaluacionFinal {
  const dataset: ContribucionParaEvaluar[] = contribuciones.map((c) => ({
    dimension: c.dimension,
    sector: c.sector,
    orgAnonimaId: c.orgAnonimaId,
  }));
  const dimensionesDistintas = [...new Set(dataset.map((c) => c.dimension))];

  const detalle: ResultadoEvaluacionCelda[] = dimensionesDistintas.map((dimension) => {
    const objetivo: ContribucionParaEvaluar = { dimension, sector: null, orgAnonimaId: "" };
    const resultado = generalizarHastaUmbral(dataset, objetivo, NIVELES_GENERALIZACION, umbral);
    return { clave: dimension, resultado };
  });

  const celdasPublicables = detalle.filter((d) => d.resultado.publicable).length;
  const celdasSuprimidas = detalle.length - celdasPublicables;
  const totalOrganizaciones = contarOrganizacionesUnicas(dataset);

  return {
    publicado: celdasSuprimidas === 0 && dataset.length > 0 && totalOrganizaciones >= umbral,
    evaluacion: { celdasPublicables, celdasSuprimidas, detalle, evaluadoEn: ahora.toISOString() },
    totalOrganizaciones,
  };
}

export async function evaluarCeldasYDecidirPublicacion(
  tx: TxInvestigacion,
  datasetVersionId: string,
  manifiestoActual: ManifiestoConstruccion,
  umbral: number,
  ahora: Date,
): Promise<ResultadoEvaluacionFinal> {
  const contribuciones = await obtenerContribucionesVersion(tx, datasetVersionId);
  const resultado = evaluarCeldas(contribuciones, umbral, ahora);

  // I6-12/I6-13 -- agregados independientes de las contribuciones de
  // arriba (no pasan por el umbral por-dimension de evaluarCeldas: cada
  // uno aplica su PROPIO umbral de k-anonimato internamente, ver
  // tiemposAbandono.ts/tasaNoSe.ts). Se calculan siempre, incluso si la
  // version termina NO publicada -- igual que `evaluacion` arriba, quedan
  // en el manifiesto de la version BORRADOR para que una corrida futura
  // (o el propio Investigador revisando por que no se publico) los vea.
  const tiemposAbandono = await calcularAgregadoTiemposYAbandono(tx, ahora, umbral);
  const tasaNoSe = serializarTasaNoSe(await calcularAgregadoTasaNoSe(tx, umbral));
  const tasaCambioRespuesta = serializarTasaCambioRespuesta(await calcularAgregadoTasaCambioRespuesta(tx, umbral));
  const mapaConexiones = serializarPrevalenciaMapaConexiones(await calcularAgregadoMapaConexiones(tx, umbral));
  const kpisAgregados = serializarAgregadoKpis(await calcularAgregadoKpisInvestigacion(tx, umbral));
  const accionesElegidas = serializarPrevalenciaAccionesElegidas(await calcularAgregadoAccionesElegidas(tx, umbral));
  const comparacionGrupos = serializarComparacionPorGrupos(
    await calcularAgregadoComparacionGrupos(tx, datasetVersionId, umbral),
  );

  const manifiestoBase: ManifiestoConstruccion = {
    ...manifiestoActual,
    claim: undefined, // se libera el reclamo: esta corrida ya termino (publique o no)
    evaluacion: resultado.evaluacion,
    ruleVersionAnonimizacion: ANONIMIZACION_RULE_VERSION,
    tiemposAbandono,
    tasaNoSe,
    tasaCambioRespuesta,
    mapaConexiones,
    kpisAgregados,
    accionesElegidas,
    comparacionGrupos,
  };

  if (resultado.publicado) {
    await tx.datasetVersion.update({
      where: { id: datasetVersionId },
      data: {
        estado: "PUBLICADO",
        publicadoEn: ahora,
        totalOrganizaciones: resultado.totalOrganizaciones,
        manifiesto: manifiestoAJson(manifiestoBase),
      },
    });
  } else {
    const manifiestoConError: ManifiestoConstruccion = {
      ...manifiestoBase,
      ultimoError: {
        mensaje: "No todas las celdas alcanzan el umbral de k-anonimato (ver manifiesto.evaluacion.detalle).",
        en: ahora.toISOString(),
      },
    };
    await tx.datasetVersion.update({
      where: { id: datasetVersionId },
      data: {
        totalOrganizaciones: resultado.totalOrganizaciones,
        manifiesto: manifiestoAJson(manifiestoConError),
      },
    });
  }

  return resultado;
}

// ============================================================
// Orquestacion -- un lote por transaccion (checkpoint real entre lotes),
// con un limite de lotes por invocacion para no correr indefinidamente
// dentro de una funcion serverless (ADR-0004): si queda trabajo
// pendiente, esta invocacion para con el checkpoint ya a salvo y una
// invocacion futura (cron/disparo siguiente) continua justo donde quedo.
// ============================================================

export type MotivoNoReclamado = "NO_ENCONTRADA" | "NO_BORRADOR" | "RECLAMADA_POR_OTRO_WORKER";

export type ResultadoConstruccion =
  | { readonly ok: true; readonly completo: true; readonly publicado: boolean; readonly datasetVersionId: string }
  | { readonly ok: true; readonly completo: false; readonly datasetVersionId: string }
  | { readonly ok: false; readonly motivo: MotivoNoReclamado };

export interface OpcionesConstruccion {
  readonly batchSize?: number;
  readonly maxLotesPorInvocacion?: number;
  readonly ahora?: () => Date;
}

const BATCH_SIZE_DEFAULT = 500;
const MAX_LOTES_POR_INVOCACION_DEFAULT = 20;

/**
 * Punto de entrada principal del job. `prisma` recibe el cliente base
 * (sin scope de tenant -- DatasetVersion/DatasetContribution/
 * HallazgoExpres/ConsentimientoExpres son todas non-tenant, fuera de RLS).
 * Idempotente: un reintento exacto (mismo datasetVersionId) retoma desde
 * el checkpoint persistido -- ya no hay nada nuevo que procesar si el
 * intento anterior termino completo, y evaluarCeldasYDecidirPublicacion
 * vuelve a evaluar lo ya insertado sin duplicar ninguna fila.
 */
export async function construirODecidirPublicacion(
  prisma: TxInvestigacion,
  datasetVersionId: string,
  jobId: string,
  opciones: OpcionesConstruccion = {},
): Promise<ResultadoConstruccion> {
  const batchSize = opciones.batchSize ?? BATCH_SIZE_DEFAULT;
  const maxLotes = opciones.maxLotesPorInvocacion ?? MAX_LOTES_POR_INVOCACION_DEFAULT;
  const ahoraFn = opciones.ahora ?? (() => new Date());

  const reclamo = await prisma.$transaction((tx: TxInvestigacion) =>
    reclamarDatasetVersion(tx, datasetVersionId, jobId, ahoraFn()),
  );
  if (!reclamo.reclamado) {
    return { ok: false, motivo: reclamo.motivo };
  }

  let manifiesto = reclamo.manifiesto;
  let lotesProcesados = 0;
  let quedanFilas = true;

  try {
    while (quedanFilas && lotesProcesados < maxLotes) {
      const resultadoLote: ResultadoLote = await prisma.$transaction((tx: TxInvestigacion) =>
        procesarLoteConstruccion(tx, datasetVersionId, manifiesto, batchSize),
      );
      lotesProcesados += 1;
      if (resultadoLote.numFilas === 0) {
        quedanFilas = false;
      } else {
        manifiesto = {
          ...manifiesto,
          checkpoint: resultadoLote.checkpointNuevo,
          metrica: {
            filasExaminadas: manifiesto.metrica.filasExaminadas + resultadoLote.numFilas,
            contribucionesAceptadas: manifiesto.metrica.contribucionesAceptadas + resultadoLote.numAceptadas,
            excluidasPorConsentimiento:
              manifiesto.metrica.excluidasPorConsentimiento + resultadoLote.numExcluidasPorConsentimiento,
            descartadasPorSnapshotInvalido:
              manifiesto.metrica.descartadasPorSnapshotInvalido + resultadoLote.numDescartadasPorSnapshotInvalido,
            citasCualitativasCreadas:
              manifiesto.metrica.citasCualitativasCreadas + resultadoLote.numCitasCualitativasCreadas,
          },
        };
      }
    }
  } catch (err) {
    // Fallo a mitad de un lote (p.ej. conexion caida): el checkpoint ya
    // confirmado por el ULTIMO lote exitoso (su propia transaccion,
    // arriba) queda intacto -- nunca se pierde ni se publica nada
    // parcial. Mejor esfuerzo para dejar un registro del error junto al
    // checkpoint valido; si esta escritura tambien falla, el error
    // original igual se re-lanza para que el wrapper del job (pg-boss)
    // lo marque con fail() -- nunca se traga el error en silencio.
    const manifiestoConError: ManifiestoConstruccion = {
      ...manifiesto,
      claim: undefined,
      ultimoError: { mensaje: sanitizarMensajeError(err), en: ahoraFn().toISOString() },
    };
    try {
      await prisma.$transaction((tx: TxInvestigacion) =>
        tx.datasetVersion.update({
          where: { id: datasetVersionId },
          data: { manifiesto: manifiestoAJson(manifiestoConError) },
        }),
      );
    } catch {
      // Mejor esfuerzo -- ver comentario de arriba. No se oculta el
      // error original por un fallo al intentar registrarlo.
    }
    throw err;
  }

  if (quedanFilas) {
    // Se agoto el presupuesto de lotes de ESTA invocacion, pero no el
    // trabajo -- el checkpoint ya quedo confirmado (ultima transaccion
    // de procesarLoteConstruccion). Se libera el reclamo para que la
    // PROXIMA invocacion (disparada por el mismo mecanismo de ADR-0004)
    // pueda retomar de inmediato, sin esperar el TTL.
    await prisma.$transaction((tx: TxInvestigacion) =>
      tx.datasetVersion.update({
        where: { id: datasetVersionId },
        data: { manifiesto: manifiestoAJson({ ...manifiesto, claim: undefined }) },
      }),
    );
    return { ok: true, completo: false, datasetVersionId };
  }

  const umbral = await prisma.$transaction(async (tx: TxInvestigacion) => {
    const version = await tx.datasetVersion.findUniqueOrThrow({
      where: { id: datasetVersionId },
      select: { umbralOrganizaciones: true },
    });
    return version.umbralOrganizaciones;
  });

  const resultadoFinal = await prisma.$transaction((tx: TxInvestigacion) =>
    evaluarCeldasYDecidirPublicacion(tx, datasetVersionId, manifiesto, umbral, ahoraFn()),
  );

  return { ok: true, completo: true, publicado: resultadoFinal.publicado, datasetVersionId };
}

export { ANONIMIZACION_RULE_VERSION };
