// Infraestructura -- Incremento 6 (Investigacion): agregado operativo I6-15
// (mapas reducidos a tipos de nodo y conexion, MVP-DEFINITIVO.md §14.2).
// Ver chainpulse/diseno-i6-15-mapas-anonimizados-2026-12-15.md -- Opcion A.
//
// Modulo SEPARADO de agregadosOperativos.ts (I6-12/I6-13) a proposito: ese
// archivo documenta en su propia cabecera por que NO necesita una funcion
// SQL SECURITY DEFINER -- las tablas que lee (evaluaciones_expres_v2/
// respuestas/pregunta_versiones) son "tenant nulo", nunca llevan RLS real
// (ver prisma/rls.sql). ESTE archivo es la excepcion real: "cadenas"/
// "nodos"/"conexiones_cadena"/"consentimientos_cuenta" SI tienen RLS real
// de Postgres (USING ("empresaId" = current_setting('app.tenant_id',
// true)), migracion 20260920040000_incremento3_mapa_bloque_a), y el rol
// de aplicacion unico (chainpulse_app) nunca tiene BYPASSRLS (regla
// explicita de rls.sql) -- una lectura cruzada de tenants via el cliente
// prisma base siempre devolveria cero filas. Por eso (decision de Alex,
// 2026-12-15) este archivo pasa por la funcion SQL SECURITY DEFINER
// `obtener_pares_mapa_para_investigacion` (migracion
// 20261215170000_incremento6_i6_15_funcion_mapa_investigacion) -- mismo
// patron ya usado por RF19 (login_lookup_plataforma) y RF24
// (resolver_solicitud_por_soporte), nunca un segundo rol de base de datos
// (ADR-0001/ADR-0004, "un desarrollador solo" -- ver el addendum de
// ADR-0003: la funcion SECURITY DEFINER es la excepcion acotada al
// aislamiento por RLS, no un segundo rol).
//
// El filtro de consentimiento vigente vive DENTRO de la funcion SQL (no
// aqui): la funcion exige finalidad=INVESTIGACION Y que "textoVersion"
// empiece con PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_MAPA -- el consentimiento
// de INVESTIGACION que ya existe en produccion (calibracion de algoritmos,
// ver requirements.md) usa un texto legal mas angosto y NUNCA debe
// habilitar este uso mas amplio. Mientras la pantalla de consentimiento de
// cuenta completa para este proposito no exista (deferida por Alex,
// 2026-12-15), la funcion SQL devuelve siempre cero filas -- correcto y
// "fallar cerrado", no un bug. Cuando esa pantalla se construya, DEBE usar
// exactamente este prefijo (importado de aqui, nunca repetido a mano) al
// guardar su propio ConsentimientoCuenta.textoVersion.
import {
  calcularPrevalenciaMapaConexiones,
  type RegistroConexionMapa,
  type ResultadoPrevalenciaMapaConexiones,
  type TipoNodoMapa,
} from "../../domain/investigacion/mapaConexiones";
import type { ResultadoEvaluacionSegmento } from "../../domain/investigacion/anonimizacion";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../domain/investigacion/anonimizacion";
import { calcularOrgAnonimaIdCuentaCompleta } from "./orgAnonimaId";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxInvestigacion en construccionDataset.ts/agregadosOperativos.ts: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxInvestigacion = any;

/** Prefijo reservado de ConsentimientoCuenta.textoVersion para el
 * consentimiento AMPLIO de investigacion agregada (Incremento 6) --
 * nunca el mismo texto que el consentimiento de "calibracion de
 * algoritmos" ya en produccion bajo la misma finalidad=INVESTIGACION.
 * Unica fuente de verdad: la futura pantalla de consentimiento de cuenta
 * completa debe importar esta misma constante al guardar su
 * textoVersion, nunca repetir el literal. */
export const PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_MAPA = "incremento6-mapa-";

interface FilaParMapa {
  readonly empresaId: string;
  readonly tipoOrigen: string;
  readonly tipoDestino: string;
}

/**
 * Unica lectura de "cadenas"/"nodos"/"conexiones_cadena"/
 * "consentimientos_cuenta" de este archivo -- siempre via la funcion SQL
 * SECURITY DEFINER (nunca un SELECT directo a estas tablas: el cliente
 * prisma base no tiene app.tenant_id fijado y RLS devolveria cero filas
 * de todas formas). Nunca devuelve nombre ni ningun campo de negocio de
 * ConexionCadena -- ver la propia funcion SQL.
 */
async function obtenerFilasParMapa(tx: TxInvestigacion): Promise<FilaParMapa[]> {
  return tx.$queryRaw`
    SELECT * FROM public.obtener_pares_mapa_para_investigacion(${PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_MAPA})
  `;
}

export async function calcularAgregadoMapaConexiones(
  tx: TxInvestigacion,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
): Promise<ResultadoPrevalenciaMapaConexiones> {
  const filas = await obtenerFilasParMapa(tx);
  const registros: RegistroConexionMapa[] = filas.map((f) => ({
    orgAnonimaId: calcularOrgAnonimaIdCuentaCompleta(f.empresaId),
    tipoOrigen: f.tipoOrigen as TipoNodoMapa,
    tipoDestino: f.tipoDestino as TipoNodoMapa,
  }));
  return calcularPrevalenciaMapaConexiones(registros, umbral);
}

// ============================================================
// Serializacion -- ResultadoPrevalenciaMapaConexiones usa ReadonlyMap, que
// JSON.stringify() no preserva (se persiste en ManifiestoConstruccion,
// una columna JSONB) -- se convierte a Record antes de guardarse. Mismo
// patron que serializarTasaNoSe (agregadosOperativos.ts).
// ============================================================

export interface ResultadoPrevalenciaMapaConexionesSerializable {
  readonly ruleVersion: string;
  readonly prevalenciaPorPar: Record<string, ResultadoEvaluacionSegmento>;
}

export function serializarPrevalenciaMapaConexiones(
  resultado: ResultadoPrevalenciaMapaConexiones,
): ResultadoPrevalenciaMapaConexionesSerializable {
  return {
    ruleVersion: resultado.ruleVersion,
    prevalenciaPorPar: Object.fromEntries(resultado.prevalenciaPorPar),
  };
}
