// Infraestructura — P1 (flujo seguro de PreguntaSugerida para curador):
// listado paginado, detalle cerrado y transicion de estado, los tres
// usados exclusivamente por las rutas de /api/plataforma/
// preguntas-sugeridas (requireCuradorMetodologicoRuta ya aplicado por el
// llamador antes de invocar cualquiera de estas tres funciones).
//
// PreguntaSugerida no esta en TENANT_SCOPED_MODELS (tenantScope.ts) --
// UsuarioPlataforma es un actor no-tenant (ver su propio comentario en
// schema.prisma), asi que el cliente `prisma` normal (sin RLS de
// tenant) es correcto aqui, igual que en listadosInvestigador.ts y
// follow-ups/route.ts.
import { prisma } from "../prisma/client";
import type { EstadoPreguntaSugerida } from "@/domain/investigacion/seguimientoPregunta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxSeguimientoPregunta/TxInvestigacion: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type ClienteCuraduriaPreguntaSugerida = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver arriba.
export type TxCuraduriaPreguntaSugerida = any;

/**
 * Shape cerrado y explicito para LISTADO y DETALLE -- nunca un spread
 * de la fila completa de Prisma. Correccion de ronda de revision
 * (2026-12-13): la version anterior incluia `contextoSnapshot` y
 * `curadorId` (ninguno usado por la UI, ambos campos internos sin
 * necesidad de exponerse) y el detalle ademas incluia
 * `evaluacionExpresV2Id` (referencia directa a una evaluacion
 * individual, ver EvaluacionExpresV2 en schema.prisma) -- los tres se
 * retiraron de toda superficie HTTP/UI nueva de esta tarea. Ninguna
 * funcion de este modulo selecciona, devuelve, ni resuelve esos tres
 * campos; el shape maximo es exactamente el de esta interfaz: `id,
 * texto, razon, rolSugerido, decisionAyuda, estado, createdAt,
 * estadoCambiadoEn`.
 */
export interface PreguntaSugeridaListadaCurador {
  readonly id: string;
  readonly texto: string;
  readonly razon: string;
  readonly rolSugerido: string | null;
  readonly decisionAyuda: string | null;
  readonly estado: string;
  readonly createdAt: Date;
  readonly estadoCambiadoEn: Date | null;
}

export interface ResultadoListadoPreguntasSugeridasCurador {
  readonly filas: readonly PreguntaSugeridaListadaCurador[];
  readonly total: number;
}

const SELECT_LISTADO_CURADOR = {
  id: true,
  texto: true,
  razon: true,
  rolSugerido: true,
  decisionAyuda: true,
  estado: true,
  createdAt: true,
  estadoCambiadoEn: true,
} as const;

// Orden con desempates DETERMINISTAS -- mismo criterio que
// src/app/api/kpis/otif/observaciones/route.ts: createdAt desc deja el
// orden entre filas creadas en el mismo instante a criterio de
// Postgres (no garantizado); id desc (unico) cierra cualquier empate,
// para que la paginacion nunca repita ni salte filas entre paginas.
const ORDEN_LISTADO_CURADOR = [{ createdAt: "desc" as const }, { id: "desc" as const }];

/**
 * Listado paginado de PreguntaSugerida para CURADOR_METODOLOGICO,
 * filtrable por estado. El llamador (ruta HTTP) ya valido page/limit/
 * estado con listarPreguntasSugeridasQuerySchema antes de invocar esto
 * -- esta funcion no vuelve a validar, solo ejecuta la consulta.
 */
export async function listarPreguntasSugeridasCurador(
  params: { estado?: EstadoPreguntaSugerida; page: number; limit: number },
  cliente: ClienteCuraduriaPreguntaSugerida = prisma,
): Promise<ResultadoListadoPreguntasSugeridasCurador> {
  const where = params.estado ? { estado: params.estado } : {};
  const [filas, total] = await Promise.all([
    cliente.preguntaSugerida.findMany({
      where,
      orderBy: ORDEN_LISTADO_CURADOR,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: SELECT_LISTADO_CURADOR,
    }),
    cliente.preguntaSugerida.count({ where }),
  ]);
  return { filas, total };
}

/**
 * Detalle CERRADO de una sugerencia para CURADOR_METODOLOGICO. MISMO
 * shape que el listado (PreguntaSugeridaListadaCurador) -- nunca
 * `evaluacionExpresV2Id` ni ningun otro campo interno. Correccion de
 * ronda de revision (2026-12-13): una version anterior de esta funcion
 * SI incluia `evaluacionExpresV2Id` (apoyada en un comentario de
 * question-suggestions/schema.ts sobre la intencion original del
 * campo en el modelo) -- ese comentario explica por que existe la
 * relacion en el schema, pero nunca autorizo crear una superficie
 * HTTP/UI nueva que la exponga. Se retiro por completo: esta funcion
 * nunca selecciona, devuelve, ni resuelve `evaluacionExpresV2Id` a
 * ningun dato de EvaluacionExpresV2.
 *
 * `null` si no existe o si el id tiene formato invalido a nivel de
 * driver (mismo criterio fail-closed que accesoInvestigador.ts /
 * registrarSeguimientoPreguntaSugerida) -- el llamador responde 404
 * generico en ambos casos, sin oraculo de enumeracion.
 */
export async function obtenerPreguntaSugeridaCuradorPorId(
  id: string,
  cliente: ClienteCuraduriaPreguntaSugerida = prisma,
): Promise<PreguntaSugeridaListadaCurador | null> {
  try {
    return await cliente.preguntaSugerida.findUnique({
      where: { id },
      select: SELECT_LISTADO_CURADOR,
    });
  } catch {
    return null;
  }
}

export interface PreguntaSugeridaTransicionada {
  readonly id: string;
  readonly estadoAnterior: EstadoPreguntaSugerida;
  readonly estadoNuevo: EstadoPreguntaSugerida;
  readonly curadorId: string;
  readonly estadoCambiadoEn: Date;
}

export type ResultadoTransicionCurador =
  | { readonly ok: true; readonly pregunta: PreguntaSugeridaTransicionada }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "PREGUNTA_NO_ENCONTRADA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "TRANSICION_INVALIDA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "CONFLICTO_CONCURRENCIA" };

interface FilaPreguntaSugeridaEstado {
  readonly id: string;
  readonly estado: EstadoPreguntaSugerida;
}

/**
 * Transicion de estado explicita y auditable para CURADOR_METODOLOGICO.
 * MISMO mecanismo de concurrencia optimista que
 * registrarSeguimientoPreguntaSugerida (seguimientoPregunta.ts, PR6):
 * updateMany() con el ESTADO OBSERVADO dentro del mismo `where` que el
 * id, y chequeo de `count !== 1` para detectar que la fila cambio entre
 * la lectura y la escritura -- bajo READ COMMITTED (default de
 * Postgres), una carrera entre dos curadores (o un curador y el
 * investigador via /api/follow-ups, que tambien puede mover `estado`)
 * nunca persiste un cambio basado en un estado ya obsoleto.
 *
 * A diferencia de esa funcion, esta NO crea una fila de
 * SeguimientoPreguntaSugerida (ese modelo exige `investigadorId`
 * obligatorio -- es el registro de auditoria del investigador, no del
 * curador) -- transiciona directamente sobre PreguntaSugerida y asigna
 * `curadorId` al curador autenticado que hizo la transicion (el ultimo
 * curador en transicionar "reclama" la fila; no existe un modelo de
 * bitacora de curador separado para un historial completo -- ver
 * riesgo residual #4 de la auditoria).
 *
 * `tx` debe venir de prisma.$transaction(...) -- igual que
 * registrarSeguimientoPreguntaSugerida, para que la lectura del estado
 * observado y el updateMany() condicional sean atomicos.
 */
export async function transicionarPreguntaSugeridaCurador(
  tx: TxCuraduriaPreguntaSugerida,
  params: { curadorId: string; preguntaSugeridaId: string; estadoNuevo: EstadoPreguntaSugerida },
): Promise<ResultadoTransicionCurador> {
  let fila: FilaPreguntaSugeridaEstado | null;
  try {
    fila = await tx.preguntaSugerida.findUnique({
      where: { id: params.preguntaSugeridaId },
      select: { id: true, estado: true },
    });
  } catch {
    fila = null;
  }

  if (!fila) {
    return { ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" };
  }

  const estadoObservado = fila.estado;
  if (params.estadoNuevo === estadoObservado) {
    // "No aceptar una 'transicion' al mismo estado" -- mismo criterio
    // que registrarSeguimientoPreguntaSugerida, rechazado ANTES de
    // tocar la base.
    return { ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" };
  }

  const ahora = new Date();
  const resultadoUpdate = await tx.preguntaSugerida.updateMany({
    where: { id: params.preguntaSugeridaId, estado: estadoObservado },
    data: { estado: params.estadoNuevo, estadoCambiadoEn: ahora, curadorId: params.curadorId },
  });

  if (resultadoUpdate.count !== 1) {
    // Carrera: el estado ya no era `estadoObservado` en el momento de
    // la escritura (otra transaccion concurrente -- otro curador, o el
    // investigador via /api/follow-ups -- lo cambio primero). Ningun
    // dato se persiste con un estadoAnterior que ya no es cierto (test
    // obligatorio #9).
    return { ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" };
  }

  return {
    ok: true,
    pregunta: {
      id: params.preguntaSugeridaId,
      estadoAnterior: estadoObservado,
      estadoNuevo: params.estadoNuevo,
      curadorId: params.curadorId,
      estadoCambiadoEn: ahora,
    },
  };
}
