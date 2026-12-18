// Infraestructura — I6-24/I6-25, capa 4: listado paginado, detalle
// cerrado, edicion y transicion de estado de CitaCualitativa, los
// cuatro usados EXCLUSIVAMENTE por las rutas de
// /api/plataforma/citas-cualitativas (requireCuradorMetodologicoRuta ya
// aplicado por el llamador antes de invocar cualquiera de estas cuatro
// funciones). Mismo criterio exacto que curaduriaPreguntaSugerida.ts
// (P1): shape de salida CERRADO, nunca un spread de la fila completa de
// Prisma -- en particular, nunca `datasetVersionId` (referencia interna
// de construccion, sin uso en la pantalla de curaduria) ni `curadorId`
// en el listado/detalle (solo aparece en la respuesta de transicion,
// donde es precisamente el dato que la operacion acaba de fijar).
//
// CitaCualitativa no esta en TENANT_SCOPED_MODELS -- mismo criterio que
// PreguntaSugerida/HallazgoExpres: el cliente `prisma` normal (sin RLS
// de tenant) es correcto aqui.
import { prisma } from "../prisma/client";
import type { EstadoCitaCualitativa } from "@/domain/investigacion/curaduriaCitaCualitativa";
import type { DimensionSegmentoCita } from "@/domain/investigacion/segmentoCitaCualitativa";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxCuraduriaPreguntaSugerida: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type ClienteCuraduriaCitaCualitativa = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver arriba.
export type TxCuraduriaCitaCualitativa = any;

export interface CitaCualitativaListadaCurador {
  readonly id: string;
  readonly textoRedactado: string;
  readonly dimensionSegmento: DimensionSegmentoCita | null;
  readonly valorSegmento: string | null;
  readonly estado: EstadoCitaCualitativa;
  readonly createdAt: Date;
  readonly revisadaEn: Date | null;
}

export interface ResultadoListadoCitasCualitativasCurador {
  readonly filas: readonly CitaCualitativaListadaCurador[];
  readonly total: number;
}

const SELECT_LISTADO_CURADOR = {
  id: true,
  textoRedactado: true,
  dimensionSegmento: true,
  valorSegmento: true,
  estado: true,
  createdAt: true,
  revisadaEn: true,
} as const;

// Mismo criterio de desempate determinista que ORDEN_LISTADO_CURADOR
// (curaduriaPreguntaSugerida.ts): createdAt desc + id desc, para que la
// paginacion nunca repita ni salte filas entre paginas.
const ORDEN_LISTADO_CURADOR = [{ createdAt: "desc" as const }, { id: "desc" as const }];

export async function listarCitasCualitativasCurador(
  params: { estado?: EstadoCitaCualitativa; page: number; limit: number },
  cliente: ClienteCuraduriaCitaCualitativa = prisma,
): Promise<ResultadoListadoCitasCualitativasCurador> {
  const where = params.estado ? { estado: params.estado } : {};
  const [filas, total] = await Promise.all([
    cliente.citaCualitativa.findMany({
      where,
      orderBy: ORDEN_LISTADO_CURADOR,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: SELECT_LISTADO_CURADOR,
    }),
    cliente.citaCualitativa.count({ where }),
  ]);
  return { filas, total };
}

/** `null` si no existe o si el id tiene formato invalido a nivel de
 * driver -- mismo criterio fail-closed que
 * obtenerPreguntaSugeridaCuradorPorId: el llamador responde 404
 * generico en ambos casos. */
export async function obtenerCitaCualitativaCuradorPorId(
  id: string,
  cliente: ClienteCuraduriaCitaCualitativa = prisma,
): Promise<CitaCualitativaListadaCurador | null> {
  try {
    return await cliente.citaCualitativa.findUnique({ where: { id }, select: SELECT_LISTADO_CURADOR });
  } catch {
    return null;
  }
}

interface FilaCitaCualitativaEstado {
  readonly id: string;
  readonly estado: EstadoCitaCualitativa;
}

interface FilaCitaCualitativaEstadoConFecha extends FilaCitaCualitativaEstado {
  readonly createdAt: Date;
}

export type ResultadoEdicionCitaCualitativaCurador =
  | { readonly ok: true; readonly cita: CitaCualitativaListadaCurador }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "CITA_NO_ENCONTRADA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "CITA_NO_EDITABLE" };

/**
 * Edita texto/segmento de una CitaCualitativa -- SOLO mientras sigue en
 * PENDIENTE_REVISION (una vez PUBLICADA o RECHAZADA, el curador ya tomo
 * su decision; editar despues de eso reescribiria un registro ya
 * revisado sin que una nueva revision lo autorice). Mismo mecanismo de
 * concurrencia optimista que transicionarCitaCualitativaCurador:
 * updateMany() con el estado observado dentro del mismo `where`, para
 * que una carrera entre dos curadores (uno edita mientras el otro
 * aprueba/rechaza) nunca persista una edicion sobre una fila que ya
 * dejo de estar PENDIENTE_REVISION.
 *
 * `tx` debe venir de prisma.$transaction(...).
 */
export async function editarCitaCualitativaCurador(
  tx: TxCuraduriaCitaCualitativa,
  params: {
    citaId: string;
    textoRedactado: string;
    dimensionSegmento: DimensionSegmentoCita | null;
    valorSegmento: string | null;
  },
): Promise<ResultadoEdicionCitaCualitativaCurador> {
  let fila: FilaCitaCualitativaEstadoConFecha | null;
  try {
    fila = await tx.citaCualitativa.findUnique({
      where: { id: params.citaId },
      select: { id: true, estado: true, createdAt: true },
    });
  } catch {
    fila = null;
  }

  if (!fila) {
    return { ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" };
  }
  if (fila.estado !== "PENDIENTE_REVISION") {
    return { ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" };
  }

  const resultadoUpdate = await tx.citaCualitativa.updateMany({
    where: { id: params.citaId, estado: "PENDIENTE_REVISION" },
    data: {
      textoRedactado: params.textoRedactado,
      dimensionSegmento: params.dimensionSegmento,
      valorSegmento: params.valorSegmento,
    },
  });

  if (resultadoUpdate.count !== 1) {
    // Carrera: otra transaccion (otra edicion, o una transicion) cambio
    // la fila entre la lectura y la escritura.
    return { ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" };
  }

  return {
    ok: true,
    cita: {
      id: params.citaId,
      textoRedactado: params.textoRedactado,
      dimensionSegmento: params.dimensionSegmento,
      valorSegmento: params.valorSegmento,
      estado: "PENDIENTE_REVISION",
      createdAt: fila.createdAt,
      revisadaEn: null,
    },
  };
}

export interface CitaCualitativaTransicionada {
  readonly id: string;
  readonly estadoAnterior: EstadoCitaCualitativa;
  readonly estadoNuevo: EstadoCitaCualitativa;
  readonly curadorId: string;
  readonly revisadaEn: Date;
}

export type ResultadoTransicionCitaCualitativaCurador =
  | { readonly ok: true; readonly cita: CitaCualitativaTransicionada }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "CITA_NO_ENCONTRADA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "TRANSICION_INVALIDA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "CONFLICTO_CONCURRENCIA" };

/**
 * Transicion de estado explicita para CURADOR_METODOLOGICO --
 * PENDIENTE_REVISION es el UNICO estado de origen valido (a diferencia
 * de PreguntaSugerida, que tiene varias transiciones intermedias):
 * PUBLICADA y RECHAZADA son terminales, ninguna transicion existe desde
 * ahi, ni siquiera de vuelta a PENDIENTE_REVISION -- una decision de
 * curaduria ya tomada no se deshace por esta via. Mismo mecanismo de
 * concurrencia optimista que transicionarPreguntaSugeridaCurador:
 * updateMany() con `estado: "PENDIENTE_REVISION"` fijo en el `where`
 * (nunca el estado observado generico), asi que una carrera entre dos
 * curadores, o entre un curador y una edicion concurrente, nunca
 * persiste una transicion sobre una fila que ya dejo de estar
 * PENDIENTE_REVISION.
 *
 * `tx` debe venir de prisma.$transaction(...).
 */
export async function transicionarCitaCualitativaCurador(
  tx: TxCuraduriaCitaCualitativa,
  params: { curadorId: string; citaId: string; estadoNuevo: EstadoCitaCualitativa },
): Promise<ResultadoTransicionCitaCualitativaCurador> {
  let fila: FilaCitaCualitativaEstado | null;
  try {
    fila = await tx.citaCualitativa.findUnique({
      where: { id: params.citaId },
      select: { id: true, estado: true },
    });
  } catch {
    fila = null;
  }

  if (!fila) {
    return { ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" };
  }
  if (fila.estado !== "PENDIENTE_REVISION") {
    // Incluye el caso "transicion al mismo estado que ya tiene" cuando
    // ese estado es terminal (PUBLICADA/RECHAZADA) -- ninguna de las dos
    // admite ninguna transicion, nunca solo se compara contra
    // estadoNuevo.
    return { ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" };
  }

  const ahora = new Date();
  const resultadoUpdate = await tx.citaCualitativa.updateMany({
    where: { id: params.citaId, estado: "PENDIENTE_REVISION" },
    data: { estado: params.estadoNuevo, curadorId: params.curadorId, revisadaEn: ahora },
  });

  if (resultadoUpdate.count !== 1) {
    return { ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" };
  }

  return {
    ok: true,
    cita: {
      id: params.citaId,
      estadoAnterior: "PENDIENTE_REVISION",
      estadoNuevo: params.estadoNuevo,
      curadorId: params.curadorId,
      revisadaEn: ahora,
    },
  };
}
