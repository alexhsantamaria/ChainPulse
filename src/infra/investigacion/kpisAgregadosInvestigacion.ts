// Infraestructura -- Incremento 6 (Investigacion): agregado operativo I6-16
// (KPIs agregados y calidad). Ver chainpulse/entrega-i6-16-kpis-agregados-
// calidad-2026-12-15.md para el detalle completo.
//
// Modulo SEPARADO de agregadosOperativos.ts (I6-12/I6-13) por el mismo
// motivo que mapaConexionesAgregado.ts (I6-15): esas tablas (evaluaciones_
// expres_v2/respuestas/pregunta_versiones) son "tenant nulo", nunca llevan
// RLS (ver prisma/rls.sql). "observaciones_kpi" SI tiene RLS real de
// Postgres (migracion 20260924020000_incremento4_kpis_bloque_a) -- el rol
// de aplicacion unico (chainpulse_app) nunca tiene BYPASSRLS, asi que este
// archivo pasa SIEMPRE por la funcion SQL SECURITY DEFINER
// `obtener_observaciones_kpi_para_investigacion` (migracion
// 20261215180000_incremento6_i6_16_funcion_kpis_investigacion) -- mismo
// patron que mapaConexionesAgregado.ts, nunca un segundo rol de base de
// datos (ADR-0001/ADR-0004).
//
// El filtro de consentimiento vigente vive DENTRO de la funcion SQL (no
// aqui) -- mismo consentimiento COMPARTIDO con I6-15 (decision de Alex,
// 2026-12-15): PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA
// (consentimientoCuentaCompleta.ts), nunca un prefijo separado por pieza
// de dato. Mientras la pantalla de consentimiento de cuenta completa no
// exista, la funcion SQL devuelve siempre cero filas -- "fallar cerrado",
// no un bug.
import {
  calcularAgregadoKpis,
  type RegistroObservacionKpi,
  type ResultadoKpisAgregados,
  type MetricaAgregada as MetricaAgregadaKpi,
} from "../../domain/investigacion/kpisAgregados";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../domain/investigacion/anonimizacion";
import { calcularOrgAnonimaIdCuentaCompleta } from "./orgAnonimaId";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "./consentimientoCuentaCompleta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts/agregadosOperativos.ts/mapaConexionesAgregado.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxInvestigacion = any;

interface FilaObservacionKpi {
  readonly empresaId: string;
  readonly kpiCodigo: string;
  readonly valor: number | null;
  readonly estado: string;
}

/**
 * Unica lectura de "observaciones_kpi"/"definicion_kpis"/
 * "consentimientos_cuenta" de este archivo -- siempre via la funcion SQL
 * SECURITY DEFINER (nunca un SELECT directo: el cliente prisma base no
 * tiene app.tenant_id fijado y RLS devolveria cero filas de todas formas).
 * Nunca devuelve cadenaId, periodo, numerador/denominador -- ver la propia
 * funcion SQL.
 */
async function obtenerFilasObservacionKpi(tx: TxInvestigacion): Promise<FilaObservacionKpi[]> {
  return tx.$queryRaw`
    SELECT * FROM public.obtener_observaciones_kpi_para_investigacion(${PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA})
  `;
}

export async function calcularAgregadoKpisInvestigacion(
  tx: TxInvestigacion,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoKpisAgregados> {
  const filas = await obtenerFilasObservacionKpi(tx);
  // "valor" ya viene filtrado a NOT NULL por la propia funcion SQL, pero
  // el tipo de la columna sigue siendo nullable (double precision) del
  // lado de Postgres/Prisma -- este filtro defensivo nunca descarta una
  // fila real en la practica, solo deja el tipo de RegistroObservacionKpi
  // limpio (valor: number, nunca number | null) sin confiar ciegamente en
  // la SQL de arriba.
  const registros: RegistroObservacionKpi[] = filas
    .filter((f): f is FilaObservacionKpi & { valor: number } => typeof f.valor === "number")
    .map((f) => ({
      orgAnonimaId: calcularOrgAnonimaIdCuentaCompleta(f.empresaId),
      kpiCodigo: f.kpiCodigo,
      valor: f.valor,
      verificado: f.estado === "VERIFICADO",
    }));
  return calcularAgregadoKpis(registros, umbral);
}

// ============================================================
// Serializacion -- ResultadoKpisAgregados usa ReadonlyMap, que
// JSON.stringify() no preserva (se persiste en ManifiestoConstruccion,
// una columna JSONB) -- se convierte a Record antes de guardarse. Mismo
// patron que serializarTasaNoSe/serializarPrevalenciaMapaConexiones.
// ============================================================

export interface ResultadoKpisAgregadosSerializable {
  readonly ruleVersion: string;
  readonly valorPromedioPorKpi: Record<string, MetricaAgregadaKpi>;
  readonly tasaVerificadoPorKpi: Record<string, MetricaAgregadaKpi>;
  readonly totalObservacionesPorKpi: Record<string, number>;
}

export function serializarAgregadoKpis(resultado: ResultadoKpisAgregados): ResultadoKpisAgregadosSerializable {
  return {
    ruleVersion: resultado.ruleVersion,
    valorPromedioPorKpi: Object.fromEntries(resultado.valorPromedioPorKpi),
    tasaVerificadoPorKpi: Object.fromEntries(resultado.tasaVerificadoPorKpi),
    totalObservacionesPorKpi: Object.fromEntries(resultado.totalObservacionesPorKpi),
  };
}
