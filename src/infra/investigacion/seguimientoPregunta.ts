// Infraestructura — Incremento 6 (Investigacion), PR6: logica transaccional
// de POST /api/follow-ups ("seguimiento de preguntas sugeridas").
//
// Append-only estricto (MVP-DEFINITIVO.md, mismo criterio que
// ConsultaLog/BitacoraAccesoInvestigador): esta funcion SOLO hace
// create() sobre SeguimientoPreguntaSugerida -- nunca update/delete. El
// unico UPDATE de este modulo es sobre PreguntaSugerida.estado, y solo
// cuando el investigador pide una transicion real.
//
// "Evitar carreras: bloquear o realizar una actualizacion condicional
// para que estadoAnterior corresponda al estado realmente observado
// dentro de la transaccion" (Alex, PR6) -- mismo idioma ya establecido en
// el codebase (aplicarNuevaPasswordAtomico(), src/infra/auth/
// restablecerPasswordMantenimiento.ts): updateMany() con el ESTADO
// OBSERVADO dentro del mismo `where` que el id, y chequeo de
// `count !== 1` para detectar que la fila cambio entre la lectura y la
// escritura. Bajo READ COMMITTED (default de Postgres), si dos
// transacciones concurrentes intentan la MISMA transicion sobre la
// MISMA fila, la segunda en llegar al UPDATE se bloquea hasta que la
// primera confirma, y al desbloquearse reevalua su WHERE contra el valor
// YA confirmado -- si ese valor ya no coincide con el `estado` que esta
// transaccion goes a leer, count=0 y esta funcion NUNCA persiste un
// seguimiento con un estadoAnterior falso (test obligatorio #9).
import { logError } from "../log";
import type {
  EstadoPreguntaSugerida,
  VeredictoSeguimientoPregunta,
} from "@/domain/investigacion/seguimientoPregunta";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxAccesoInvestigador: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxSeguimientoPregunta = any;

export interface SeguimientoPreguntaCreado {
  readonly id: string;
  readonly preguntaSugeridaId: string;
  readonly estadoAnterior: EstadoPreguntaSugerida | null;
  readonly estadoNuevo: EstadoPreguntaSugerida | null;
  readonly veredicto: VeredictoSeguimientoPregunta | null;
  readonly createdAt: Date;
}

export type ResultadoRegistrarSeguimiento =
  | { readonly ok: true; readonly seguimiento: SeguimientoPreguntaCreado }
  | { readonly ok: false; readonly codigoHttp: 404; readonly motivo: "PREGUNTA_NO_ENCONTRADA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "TRANSICION_INVALIDA" }
  | { readonly ok: false; readonly codigoHttp: 409; readonly motivo: "CONFLICTO_CONCURRENCIA" };

interface FilaPreguntaSugerida {
  readonly id: string;
  readonly estado: EstadoPreguntaSugerida;
}

/**
 * Punto de entrada principal para POST /api/follow-ups (PR6). `tx` debe
 * venir de prisma.$transaction(...) -- igual que
 * autorizarAccesoDatasetInvestigador(), esta funcion asume que YA corre
 * dentro de una transaccion (no abre la suya propia) para que el
 * create() del seguimiento y el updateMany() condicional del estado
 * (cuando aplica) sean atomicos entre si.
 */
export async function registrarSeguimientoPreguntaSugerida(
  tx: TxSeguimientoPregunta,
  params: {
    investigadorId: string;
    preguntaSugeridaId: string;
    nota: string;
    estadoNuevo?: EstadoPreguntaSugerida;
    // I6-19: eje independiente de estadoNuevo -- nunca se valida contra
    // el estado observado de PreguntaSugerida (a diferencia de
    // estadoNuevo, que SI se compara con estadoObservado mas abajo), se
    // persiste tal cual lo pide el investigador.
    veredicto?: VeredictoSeguimientoPregunta;
  },
): Promise<ResultadoRegistrarSeguimiento> {
  let fila: FilaPreguntaSugerida | null;
  try {
    fila = await tx.preguntaSugerida.findUnique({
      where: { id: params.preguntaSugeridaId },
      select: { id: true, estado: true },
    });
  } catch {
    // Mismo criterio fail-closed que accesoInvestigador.ts: un id con
    // formato invalido a nivel de driver se trata igual que "no existe".
    fila = null;
  }

  if (!fila) {
    return { ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" };
  }

  const estadoObservado = fila.estado;
  const pideTransicion = params.estadoNuevo !== undefined;

  if (pideTransicion && params.estadoNuevo === estadoObservado) {
    // "No aceptar una 'transicion' al mismo estado" (Alex, PR6) -- se
    // rechaza ANTES de tocar la base, sin crear ningun seguimiento.
    return { ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" };
  }

  let estadoAnterior: EstadoPreguntaSugerida | null = null;
  let estadoNuevoAPersistir: EstadoPreguntaSugerida | null = null;

  if (pideTransicion) {
    const resultadoUpdate = await tx.preguntaSugerida.updateMany({
      where: { id: params.preguntaSugeridaId, estado: estadoObservado },
      data: { estado: params.estadoNuevo, estadoCambiadoEn: new Date() },
    });

    if (resultadoUpdate.count !== 1) {
      // Carrera: el estado ya no era `estadoObservado` en el momento de
      // la escritura (otra transaccion concurrente lo cambio primero).
      // No se crea ningun seguimiento -- nunca se persiste un
      // estadoAnterior que ya no es cierto (test obligatorio #9). El
      // llamador (ruta HTTP) decide si reintentar.
      return { ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" };
    }

    estadoAnterior = estadoObservado;
    estadoNuevoAPersistir = params.estadoNuevo!;
  }

  try {
    const seguimiento: SeguimientoPreguntaCreado = await tx.seguimientoPreguntaSugerida.create({
      data: {
        preguntaSugeridaId: params.preguntaSugeridaId,
        investigadorId: params.investigadorId,
        nota: params.nota,
        estadoAnterior,
        estadoNuevo: estadoNuevoAPersistir,
        veredicto: params.veredicto ?? null,
      },
      select: {
        id: true,
        preguntaSugeridaId: true,
        estadoAnterior: true,
        estadoNuevo: true,
        veredicto: true,
        createdAt: true,
      },
    });

    return { ok: true, seguimiento };
  } catch (err) {
    // Si el UPDATE condicional de arriba SI se confirmo (pideTransicion
    // true, count===1) pero este create() falla, toda la transaccion
    // exterior (prisma.$transaction en la ruta) se revierte al propagar
    // -- Postgres deshace tanto el UPDATE como cualquier escritura previa
    // de esta misma transaccion, asi que nunca queda un cambio de estado
    // sin su seguimiento correspondiente (test obligatorio #8).
    logError("infra/investigacion/seguimientoPregunta", err);
    throw err;
  }
}
