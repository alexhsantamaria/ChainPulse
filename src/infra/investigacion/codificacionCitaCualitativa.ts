// Infraestructura — I6-24/I6-25, capa 4: listado paginado de
// CitaCualitativa PUBLICADA de un DatasetVersion, detalle + sugerencia
// de codigo (motor deterministico, sugerenciaCodigoCualitativo.ts,
// capa 2) y asignacion de codigo, las tres usadas EXCLUSIVAMENTE por
// las rutas de /api/research/datasets/[version]/citas
// (requireInvestigadorRuta + autorizarAccesoDatasetInvestigador ya
// aplicados por el llamador antes de invocar cualquiera de estas tres
// funciones -- ver accesoInvestigador.ts).
//
// Fail-closed en el mismo sentido que autorizarAccesoDatasetInvestigador:
// una cita que no existe, que pertenece a OTRO datasetVersionId, o que
// no esta PUBLICADA, responde el MISMO 404 generico en los tres casos
// -- nunca se distingue de cara afuera (sin oraculo de enumeracion
// entre datasets).
import { prisma } from "../prisma/client";
import {
  sugerirCodigoCualitativo,
  type CitaCodificadaParaSugerencia,
} from "@/domain/investigacion/sugerenciaCodigoCualitativo";
import { normalizarEtiquetaCodigoCualitativo } from "@/domain/investigacion/codificacionCitaCualitativa";
import type { DimensionSegmentoCita } from "@/domain/investigacion/segmentoCitaCualitativa";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que ClienteCuraduriaCitaCualitativa: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type ClienteCodificacionCitaCualitativa = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver arriba.
export type TxCodificacionCitaCualitativa = any;

export type OrigenAsignacionCodigo = "SUGERENCIA_ACEPTADA" | "SUGERENCIA_EDITADA" | "MANUAL";

export interface CitaCualitativaPublicadaListada {
  readonly id: string;
  readonly textoRedactado: string;
  readonly dimensionSegmento: DimensionSegmentoCita | null;
  readonly valorSegmento: string | null;
  readonly createdAt: Date;
  /** true si ya tiene al menos un AsignacionCodigoCita -- nunca expone
   * CUAL codigo (eso solo aparece en el detalle, GET .../[citaId]), el
   * listado solo informa si ya fue trabajada o no. */
  readonly codificada: boolean;
  /** I6-25 "casos negativos" -- true si al menos un investigador marco
   * explicitamente que NINGUN codigo del catalogo aplica a esta cita
   * (AusenciaCodigoCita). No es excluyente con `codificada`: ambas
   * pueden ser true a la vez (ver comentario de schema.prisma, modelo
   * AusenciaCodigoCita) -- el listado informa las dos por separado,
   * nunca colapsa el desacuerdo en un solo booleano. */
  readonly marcadaSinCodigo: boolean;
}

export interface ResultadoListadoCitasPublicadas {
  readonly filas: readonly CitaCualitativaPublicadaListada[];
  readonly total: number;
}

const SELECT_CITA_PUBLICADA_LISTADO = {
  id: true,
  textoRedactado: true,
  dimensionSegmento: true,
  valorSegmento: true,
  createdAt: true,
  _count: { select: { asignaciones: true, ausencias: true } },
} as const;

// Mismo criterio de desempate determinista que ORDEN_LISTADO_CURADOR
// (curaduriaCitaCualitativa.ts): createdAt desc + id desc.
const ORDEN_LISTADO_CITAS_PUBLICADAS = [{ createdAt: "desc" as const }, { id: "desc" as const }];

interface FilaCitaPublicadaCruda {
  readonly id: string;
  readonly textoRedactado: string;
  readonly dimensionSegmento: DimensionSegmentoCita | null;
  readonly valorSegmento: string | null;
  readonly createdAt: Date;
  readonly _count: { readonly asignaciones: number; readonly ausencias: number };
}

function mapearFilaListado(fila: FilaCitaPublicadaCruda): CitaCualitativaPublicadaListada {
  return {
    id: fila.id,
    textoRedactado: fila.textoRedactado,
    dimensionSegmento: fila.dimensionSegmento,
    valorSegmento: fila.valorSegmento,
    createdAt: fila.createdAt,
    codificada: fila._count.asignaciones > 0,
    marcadaSinCodigo: fila._count.ausencias > 0,
  };
}

export async function listarCitasPublicadasInvestigador(
  datasetVersionId: string,
  params: { page: number; limit: number },
  cliente: ClienteCodificacionCitaCualitativa = prisma,
): Promise<ResultadoListadoCitasPublicadas> {
  const where = { datasetVersionId, estado: "PUBLICADA" as const };
  const [filasCrudas, total] = await Promise.all([
    cliente.citaCualitativa.findMany({
      where,
      orderBy: ORDEN_LISTADO_CITAS_PUBLICADAS,
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: SELECT_CITA_PUBLICADA_LISTADO,
    }),
    cliente.citaCualitativa.count({ where }),
  ]);
  return { filas: filasCrudas.map(mapearFilaListado), total };
}

/** Todas las citas YA codificadas de ESTE dataset version (nunca de
 * otros datasets -- la sugerencia solo tiene sentido comparando dentro
 * del mismo estudio), excluyendo `excluirCitaId` (la propia cita que se
 * esta por codificar, para que nunca se "sugiera a si misma"). Una
 * cita puede tener mas de una asignacion (distintos codigos) -- cada
 * asignacion entra como un candidato independiente a la heuristica. */
async function obtenerCitasCodificadasDelDataset(
  cliente: ClienteCodificacionCitaCualitativa,
  datasetVersionId: string,
  excluirCitaId: string,
): Promise<CitaCodificadaParaSugerencia[]> {
  const asignaciones = await cliente.asignacionCodigoCita.findMany({
    where: { cita: { datasetVersionId }, citaId: { not: excluirCitaId } },
    select: { citaId: true, codigoId: true, cita: { select: { textoRedactado: true } } },
  });
  return asignaciones.map((asignacion: { citaId: string; codigoId: string; cita: { textoRedactado: string } }) => ({
    citaId: asignacion.citaId,
    texto: asignacion.cita.textoRedactado,
    codigoId: asignacion.codigoId,
  }));
}

export interface SugerenciaCitaConEtiqueta {
  readonly codigoId: string;
  readonly etiqueta: string;
  readonly citaIdMasParecida: string;
  readonly similitud: number;
}

export interface CitaConSugerencia {
  readonly cita: CitaCualitativaPublicadaListada;
  readonly sugerencia: SugerenciaCitaConEtiqueta | null;
}

export type ResultadoDetalleCitaPublicada =
  | { readonly ok: true; readonly detalle: CitaConSugerencia }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "CITA_NO_DISPONIBLE" };

interface FilaCitaPublicadaCompleta extends FilaCitaPublicadaCruda {
  readonly datasetVersionId: string;
  readonly estado: string;
}

export async function obtenerCitaPublicadaConSugerencia(
  datasetVersionId: string,
  citaId: string,
  cliente: ClienteCodificacionCitaCualitativa = prisma,
): Promise<ResultadoDetalleCitaPublicada> {
  let fila: FilaCitaPublicadaCompleta | null;
  try {
    fila = await cliente.citaCualitativa.findUnique({
      where: { id: citaId },
      select: {
        id: true,
        datasetVersionId: true,
        textoRedactado: true,
        dimensionSegmento: true,
        valorSegmento: true,
        estado: true,
        createdAt: true,
        _count: { select: { asignaciones: true, ausencias: true } },
      },
    });
  } catch {
    fila = null;
  }

  if (!fila || fila.datasetVersionId !== datasetVersionId || fila.estado !== "PUBLICADA") {
    return { ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" };
  }

  const citasCodificadas = await obtenerCitasCodificadasDelDataset(cliente, datasetVersionId, citaId);
  const sugerida = sugerirCodigoCualitativo(fila.textoRedactado, citasCodificadas);

  let sugerencia: SugerenciaCitaConEtiqueta | null = null;
  if (sugerida) {
    const codigo = await cliente.codigoCualitativo.findUnique({
      where: { id: sugerida.codigoId },
      select: { etiqueta: true },
    });
    // Ventana infrecuente (GET de solo lectura, sin transaccion que una
    // ambas consultas): si el codigo sugerido desaparecio entre el
    // calculo y esta lectura, se omite la sugerencia en vez de exponer
    // un codigoId sin etiqueta -- nunca una sugerencia a medias.
    if (codigo) {
      sugerencia = {
        codigoId: sugerida.codigoId,
        etiqueta: codigo.etiqueta,
        citaIdMasParecida: sugerida.citaIdMasParecida,
        similitud: sugerida.similitud,
      };
    }
  }

  return {
    ok: true,
    detalle: { cita: mapearFilaListado(fila), sugerencia },
  };
}

export interface AsignacionCodigoCitaResultado {
  readonly id: string;
  readonly citaId: string;
  readonly codigoId: string;
  readonly etiqueta: string;
  readonly origen: OrigenAsignacionCodigo;
  // I6-25 -- null si el investigador no escribio nada (nunca "").
  readonly notas: string | null;
  readonly createdAt: Date;
}

export type ResultadoAsignacionCodigoCita =
  | { readonly ok: true; readonly asignacion: AsignacionCodigoCitaResultado }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "CITA_NO_DISPONIBLE" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "CODIGO_YA_ASIGNADO" };

function esErrorUnicidadPrisma(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002";
}

/**
 * Asigna un codigo (etiqueta libre, find-or-create por
 * `@@unique([etiqueta])` normalizada) a una CitaCualitativa PUBLICADA.
 * `origen` se RECALCULA SIEMPRE aqui -- nunca se confia en el que el
 * cliente pudo haber visto en pantalla (la sugerencia es una foto del
 * momento en que el investigador abrio el detalle; para cuando envia
 * el formulario, el catalogo de citas-ya-codificadas pudo cambiar):
 * null -> MANUAL; coincide con el codigo resuelto -> SUGERENCIA_ACEPTADA;
 * no coincide -> SUGERENCIA_EDITADA.
 *
 * `tx` debe venir de prisma.$transaction(...).
 */
export async function asignarCodigoCitaCualitativa(
  tx: TxCodificacionCitaCualitativa,
  params: {
    datasetVersionId: string;
    citaId: string;
    investigadorId: string;
    etiqueta: string;
    // I6-25 -- opcional; "" o undefined se normalizan a null antes de
    // persistir (ver mas abajo), nunca se guarda una cadena vacia.
    notas?: string;
  },
): Promise<ResultadoAsignacionCodigoCita> {
  let fila: { id: string; datasetVersionId: string; textoRedactado: string; estado: string } | null;
  try {
    fila = await tx.citaCualitativa.findUnique({
      where: { id: params.citaId },
      select: { id: true, datasetVersionId: true, textoRedactado: true, estado: true },
    });
  } catch {
    fila = null;
  }

  if (!fila || fila.datasetVersionId !== params.datasetVersionId || fila.estado !== "PUBLICADA") {
    return { ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" };
  }

  const etiquetaNormalizada = normalizarEtiquetaCodigoCualitativo(params.etiqueta);

  let codigo: { id: string; etiqueta: string } | null = await tx.codigoCualitativo.findUnique({
    where: { etiqueta: etiquetaNormalizada },
    select: { id: true, etiqueta: true },
  });
  if (!codigo) {
    try {
      codigo = await tx.codigoCualitativo.create({
        data: { etiqueta: etiquetaNormalizada, creadoPorId: params.investigadorId },
        select: { id: true, etiqueta: true },
      });
    } catch (err) {
      // Carrera: otro investigador creo el MISMO codigo (misma etiqueta
      // normalizada) entre el findUnique y este create --
      // @@unique([etiqueta]) la rechaza con P2002; se relee en vez de
      // fallar, nunca se duplica el catalogo por una carrera.
      if (!esErrorUnicidadPrisma(err)) throw err;
      codigo = await tx.codigoCualitativo.findUnique({
        where: { etiqueta: etiquetaNormalizada },
        select: { id: true, etiqueta: true },
      });
    }
  }
  if (!codigo) {
    // Defensivo: la relectura tras P2002 siempre encuentra la fila que
    // causo el conflicto -- nunca se continua con un `codigo` nulo.
    throw new Error("No se pudo resolver el CodigoCualitativo tras la carrera de creacion");
  }

  const citasCodificadas = await obtenerCitasCodificadasDelDataset(tx, params.datasetVersionId, params.citaId);
  const sugerida = sugerirCodigoCualitativo(fila.textoRedactado, citasCodificadas);
  const origen: OrigenAsignacionCodigo = !sugerida
    ? "MANUAL"
    : sugerida.codigoId === codigo.id
      ? "SUGERENCIA_ACEPTADA"
      : "SUGERENCIA_EDITADA";

  try {
    // I6-25 -- "" (tras trim en el schema de dominio) se normaliza a
    // null antes de persistir: nunca se guarda una cadena vacia como
    // "nota sin contenido" distinta de "no escribio nada".
    const notasAPersistir = params.notas && params.notas.length > 0 ? params.notas : null;
    const asignacion = await tx.asignacionCodigoCita.create({
      data: {
        citaId: params.citaId,
        codigoId: codigo.id,
        investigadorId: params.investigadorId,
        origen,
        notas: notasAPersistir,
      },
      select: { id: true, createdAt: true, notas: true },
    });
    return {
      ok: true,
      asignacion: {
        id: asignacion.id,
        citaId: params.citaId,
        codigoId: codigo.id,
        etiqueta: codigo.etiqueta,
        origen,
        notas: asignacion.notas,
        createdAt: asignacion.createdAt,
      },
    };
  } catch (err) {
    // @@unique([citaId, codigoId]) -- el mismo codigo ya fue asignado a
    // esta cita (otra pestaña, o un doble click), nunca una fila
    // duplicada.
    if (esErrorUnicidadPrisma(err)) {
      return { ok: false, codigoHttp: 409, motivo: "CODIGO_YA_ASIGNADO" };
    }
    throw err;
  }
}

export interface AusenciaCodigoCitaResultado {
  readonly id: string;
  readonly citaId: string;
  // I6-25 "casos negativos" -- null si el investigador no escribio nada.
  readonly notas: string | null;
  readonly createdAt: Date;
}

export type ResultadoMarcarAusenciaCodigoCita =
  | { readonly ok: true; readonly ausencia: AusenciaCodigoCitaResultado }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "CITA_NO_DISPONIBLE" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "AUSENCIA_YA_REGISTRADA" };

/**
 * Registra que `investigadorId` revisó `citaId` y determinó
 * explícitamente que ningún código del catálogo aplica (I6-25 "casos
 * negativos"). Mismo criterio fail-closed de disponibilidad que
 * `asignarCodigoCitaCualitativa`: una cita que no existe, que
 * pertenece a OTRO datasetVersionId, o que no está PUBLICADA, responde
 * el mismo 404 genérico.
 *
 * A propósito NO verifica si la cita ya tiene asignaciones -- no son
 * mutuamente excluyentes (ver comentario de schema.prisma, modelo
 * AusenciaCodigoCita): un investigador puede haber asignado un código
 * y otro considerar, de forma independiente, que ninguno aplica.
 *
 * `tx` debe venir de prisma.$transaction(...).
 */
export async function marcarCitaSinCodigoAplicable(
  tx: TxCodificacionCitaCualitativa,
  params: {
    datasetVersionId: string;
    citaId: string;
    investigadorId: string;
    // I6-25 -- opcional; "" o undefined se normalizan a null antes de
    // persistir (mismo criterio que AsignacionCodigoCita.notas).
    notas?: string;
  },
): Promise<ResultadoMarcarAusenciaCodigoCita> {
  let fila: { id: string; datasetVersionId: string; estado: string } | null;
  try {
    fila = await tx.citaCualitativa.findUnique({
      where: { id: params.citaId },
      select: { id: true, datasetVersionId: true, estado: true },
    });
  } catch {
    fila = null;
  }

  if (!fila || fila.datasetVersionId !== params.datasetVersionId || fila.estado !== "PUBLICADA") {
    return { ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" };
  }

  try {
    // I6-25 -- "" (tras trim en el schema de dominio) se normaliza a
    // null antes de persistir: nunca se guarda una cadena vacia como
    // "nota sin contenido" distinta de "no escribio nada".
    const notasAPersistir = params.notas && params.notas.length > 0 ? params.notas : null;
    const ausencia = await tx.ausenciaCodigoCita.create({
      data: {
        citaId: params.citaId,
        investigadorId: params.investigadorId,
        notas: notasAPersistir,
      },
      select: { id: true, createdAt: true, notas: true },
    });
    return {
      ok: true,
      ausencia: {
        id: ausencia.id,
        citaId: params.citaId,
        notas: ausencia.notas,
        createdAt: ausencia.createdAt,
      },
    };
  } catch (err) {
    // @@unique([citaId, investigadorId]) -- este mismo investigador ya
    // habia registrado esta decision para esta cita (otra pestaña, o
    // un doble click), nunca una fila duplicada.
    if (esErrorUnicidadPrisma(err)) {
      return { ok: false, codigoHttp: 409, motivo: "AUSENCIA_YA_REGISTRADA" };
    }
    throw err;
  }
}
