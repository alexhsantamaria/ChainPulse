// Infraestructura -- Incremento 6 (Investigacion): agregados operativos
// I6-12 (tiempos/abandono, MVP-DEFINITIVO.md §14.2) e I6-13 (tasa de "no
// se", misma seccion). Ambos se calculan UNA SOLA VEZ por evaluacion
// final de una DatasetVersion (nunca por lote de contribuciones, a
// diferencia de HallazgoExpres -- ninguno de los dos tiene una fila por
// hallazgo que iterar; ver el comentario de cabecera de
// tiemposAbandono.ts, razon 1).
//
// Modulo SEPARADO de construccionDataset.ts a proposito: ese archivo
// declara en su propia cabecera que la UNICA tabla identificable que lee
// (aparte de hallazgos_expres) es consentimientos_expres (regla R5-3,
// PLAN-DE-TRABAJO.md, "Bloqueante antes de dar por cerrado el camino de
// acceso del Investigador"). ESTE archivo SI lee evaluaciones_expres_v2/
// respuestas/pregunta_versiones directamente -- decision explicita de
// Alex (2026-12-15, ronda de cierre I6-12/I6-13): sin crear una funcion
// SQL SECURITY DEFINER nueva (el proyecto tiene un solo rol de DB,
// chainpulse_app, por diseno -- ADR-0001/ADR-0004, "un desarrollador
// solo"), con SELECT explicito, SIEMPRE acotado a columnas no
// identificables -- NUNCA correo/nombreCompleto/telefono/huellaOrigen de
// evaluaciones_expres_v2, NUNCA opcionSeleccionada/contextoLibre (texto
// libre de Q5) de respuestas. La promesa de construccionDataset.ts sigue
// siendo literalmente cierta (sigue siendo el UNICO archivo que hace ESE
// conjunto de lecturas); este archivo documenta aqui, explicitamente, el
// suyo propio.
//
// Mismo criterio de consentimiento vigente que el resto de este PR:
// reutiliza obtenerConsentimientosVigentes() de construccionDataset.ts
// (ConsentimientoExpres no es PII, ya documentado alli) -- cada registro
// de abajo se filtra por consentimiento VIGENTE de finalidad
// INVESTIGACION antes de agregarse, nunca se agrega sobre datos sin
// consentimiento o con consentimiento retirado.
import {
  calcularTiemposYAbandono,
  VENTANA_GRACIA_ABANDONO_MS,
  type RegistroTiempoEvaluacion,
  type ResultadoTiemposAbandono,
} from "../../domain/investigacion/tiemposAbandono";
import { Prisma } from "@prisma/client";
import {
  calcularTasaNoSe,
  type RegistroRespuestaNoSe,
  type ResultadoTasaNoSe,
  type MetricaAgregada as MetricaAgregadaTasaNoSe,
} from "../../domain/investigacion/tasaNoSe";
import {
  calcularTasaCambioRespuesta,
  type RegistroRespuestaCambio,
  type ResultadoTasaCambioRespuesta,
  type MetricaAgregada as MetricaAgregadaTasaCambioRespuesta,
} from "../../domain/investigacion/tasaCambioRespuesta";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../domain/investigacion/anonimizacion";
import { calcularOrgAnonimaIdEvaluacionAnonima } from "./orgAnonimaId";

// Redefinido aca (no importado desde construccionDataset.ts) a proposito:
// ese archivo importa las funciones de ESTE, asi que importar en sentido
// contrario crearia un ciclo. Mismo criterio que alli: engineType="client"
// (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TxInvestigacion = any;

interface FilaConsentimientoVigente {
  readonly evaluacionExpresV2Id: string;
  readonly aceptado: boolean;
  readonly retiradoEn: Date | null;
}

/**
 * Duplicado DELIBERADO de obtenerConsentimientosVigentes()
 * (construccionDataset.ts), misma consulta exacta -- no se importa de
 * alli para evitar un import circular (construccionDataset.ts importa
 * las funciones de ESTE archivo para I6-12/I6-13, ver mas abajo). Si la
 * consulta de alli cambia, esta debe actualizarse igual -- ambas estan
 * una al lado de la otra en sus respectivos archivos, no deberia pasar
 * desapercibido en una revision.
 */
async function obtenerConsentimientosVigentesLocal(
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
// I6-12 -- tiempos y abandono
// ============================================================

interface FilaEvaluacionTiempo {
  readonly id: string;
  readonly creadaEn: Date;
  readonly primerHallazgoEn: Date | null;
}

/**
 * SELECT explicito -- SOLO "id"/"createdAt" de evaluaciones_expres_v2
 * (nunca correo/nombreCompleto/telefono/huellaOrigen/cuestionarioVersionId
 * ni ninguna otra columna), mas un MIN("createdAt") agregado de
 * hallazgos_expres por evaluacion (proxy de "completada", mismo criterio
 * documentado en RegistroTiempoEvaluacion.primerHallazgoEn).
 */
async function obtenerFilasEvaluacionTiempo(tx: TxInvestigacion): Promise<FilaEvaluacionTiempo[]> {
  return tx.$queryRaw`
    SELECT ev."id" AS "id", ev."createdAt" AS "creadaEn", h."primerHallazgoEn" AS "primerHallazgoEn"
    FROM "evaluaciones_expres_v2" ev
    LEFT JOIN (
      SELECT "evaluacionExpresV2Id", MIN("createdAt") AS "primerHallazgoEn"
      FROM "hallazgos_expres"
      GROUP BY "evaluacionExpresV2Id"
    ) h ON h."evaluacionExpresV2Id" = ev."id"
  `;
}

export async function calcularAgregadoTiemposYAbandono(
  tx: TxInvestigacion,
  ahora: Date,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoTiemposAbandono> {
  const filas = await obtenerFilasEvaluacionTiempo(tx);
  const vigentes = await obtenerConsentimientosVigentesLocal(tx, filas.map((f) => f.id));
  const registros: RegistroTiempoEvaluacion[] = filas
    .filter((f) => vigentes.get(f.id) === true)
    .map((f) => ({
      orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima(f.id),
      creadaEn: f.creadaEn,
      primerHallazgoEn: f.primerHallazgoEn,
    }));
  return calcularTiemposYAbandono(registros, ahora, umbral, VENTANA_GRACIA_ABANDONO_MS);
}

// ============================================================
// I6-13 -- tasa de "no se" por pregunta
// ============================================================

interface FilaRespuestaNoSe {
  readonly evaluacionExpresV2Id: string;
  readonly noSabe: boolean;
  readonly preguntaCodigo: string;
}

/**
 * SELECT explicito -- SOLO "evaluacionExpresV2Id"/"noSabe" de respuestas
 * (nunca opcionSeleccionada/contextoLibre, texto libre de Q5) mas
 * "codigo" de pregunta_versiones (contenido, "Q1".."Q7" -- nunca el id de
 * fila, que cambia entre versiones del cuestionario).
 */
async function obtenerFilasRespuestaNoSe(tx: TxInvestigacion): Promise<FilaRespuestaNoSe[]> {
  return tx.$queryRaw`
    SELECT r."evaluacionExpresV2Id" AS "evaluacionExpresV2Id", r."noSabe" AS "noSabe", pv."codigo" AS "preguntaCodigo"
    FROM "respuestas" r
    JOIN "pregunta_versiones" pv ON pv."id" = r."preguntaVersionId"
  `;
}

export async function calcularAgregadoTasaNoSe(
  tx: TxInvestigacion,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoTasaNoSe> {
  const filas = await obtenerFilasRespuestaNoSe(tx);
  const idsUnicos = [...new Set(filas.map((f) => f.evaluacionExpresV2Id))];
  const vigentes = await obtenerConsentimientosVigentesLocal(tx, idsUnicos);
  const registros: RegistroRespuestaNoSe[] = filas
    .filter((f) => vigentes.get(f.evaluacionExpresV2Id) === true)
    .map((f) => ({
      orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima(f.evaluacionExpresV2Id),
      preguntaCodigo: f.preguntaCodigo,
      noSabe: f.noSabe,
    }));
  return calcularTasaNoSe(registros, umbral);
}

// ============================================================
// Serializacion -- ResultadoTasaNoSe usa ReadonlyMap, que
// JSON.stringify() no preserva (se persiste en ManifiestoConstruccion,
// una columna JSONB) -- se convierte a Record antes de guardarse.
// ResultadoTiemposAbandono no tiene Maps, es JSON-seguro tal cual.
// ============================================================

export interface ResultadoTasaNoSeSerializable {
  readonly ruleVersion: string;
  readonly tasaPorPregunta: Record<string, MetricaAgregadaTasaNoSe>;
  readonly totalRespuestasPorPregunta: Record<string, number>;
}

export function serializarTasaNoSe(resultado: ResultadoTasaNoSe): ResultadoTasaNoSeSerializable {
  return {
    ruleVersion: resultado.ruleVersion,
    tasaPorPregunta: Object.fromEntries(resultado.tasaPorPregunta),
    totalRespuestasPorPregunta: Object.fromEntries(resultado.totalRespuestasPorPregunta),
  };
}

// ============================================================
// I6-13 (mitad "cambios de respuesta") -- mismo patron exacto que la
// seccion de tasaNoSe de arriba.
// ============================================================

interface FilaRespuestaCambio {
  readonly evaluacionExpresV2Id: string;
  readonly vecesModificada: number;
  readonly preguntaCodigo: string;
}

/**
 * SELECT explicito -- SOLO "evaluacionExpresV2Id"/"vecesModificada" de
 * respuestas (nunca opcionSeleccionada/contextoLibre, texto libre de
 * Q5) mas "codigo" de pregunta_versiones (contenido, "Q1".."Q7" -- nunca
 * el id de fila, que cambia entre versiones del cuestionario).
 */
async function obtenerFilasRespuestaCambio(tx: TxInvestigacion): Promise<FilaRespuestaCambio[]> {
  return tx.$queryRaw`
    SELECT r."evaluacionExpresV2Id" AS "evaluacionExpresV2Id", r."vecesModificada" AS "vecesModificada", pv."codigo" AS "preguntaCodigo"
    FROM "respuestas" r
    JOIN "pregunta_versiones" pv ON pv."id" = r."preguntaVersionId"
  `;
}

export async function calcularAgregadoTasaCambioRespuesta(
  tx: TxInvestigacion,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoTasaCambioRespuesta> {
  const filas = await obtenerFilasRespuestaCambio(tx);
  const idsUnicos = [...new Set(filas.map((f) => f.evaluacionExpresV2Id))];
  const vigentes = await obtenerConsentimientosVigentesLocal(tx, idsUnicos);
  const registros: RegistroRespuestaCambio[] = filas
    .filter((f) => vigentes.get(f.evaluacionExpresV2Id) === true)
    .map((f) => ({
      orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima(f.evaluacionExpresV2Id),
      preguntaCodigo: f.preguntaCodigo,
      cambiada: f.vecesModificada > 0,
    }));
  return calcularTasaCambioRespuesta(registros, umbral);
}

export interface ResultadoTasaCambioRespuestaSerializable {
  readonly ruleVersion: string;
  readonly tasaPorPregunta: Record<string, MetricaAgregadaTasaCambioRespuesta>;
  readonly totalRespuestasPorPregunta: Record<string, number>;
}

export function serializarTasaCambioRespuesta(
  resultado: ResultadoTasaCambioRespuesta,
): ResultadoTasaCambioRespuestaSerializable {
  return {
    ruleVersion: resultado.ruleVersion,
    tasaPorPregunta: Object.fromEntries(resultado.tasaPorPregunta),
    totalRespuestasPorPregunta: Object.fromEntries(resultado.totalRespuestasPorPregunta),
  };
}
