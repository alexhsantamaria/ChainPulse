// Infraestructura -- Incremento 6, PR8: autorizacion fail-closed y
// auditoria append-only de una descarga de exportacion ya generada.
import { logError } from "../log";
import { esClaveExportacionValida } from "./almacenamientoExportacion";
import { FalloRegistroAuditoriaError } from "./accesoInvestigador";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Prisma Client/Transaction se degrada a any en el sandbox documentado.
export type TxDescargaExportacion = any;

export const ACCION_DESCARGAR_EXPORTACION = "DESCARGAR_EXPORTACION_INVESTIGADOR";

export type ResultadoAutorizacionDescarga =
  | {
      readonly autorizado: true;
      readonly descarga: {
        readonly solicitudId: string;
        readonly datasetVersionId: string;
        readonly objetoStorageKey: string;
        readonly formato: "CSV" | "JSON";
        readonly expiraEn: Date;
      };
    }
  | { readonly autorizado: false; readonly codigoHttp: 404; readonly motivo: "EXPORTACION_NO_DISPONIBLE" };

interface FilaDescarga {
  readonly id: string;
  readonly usuarioPlataformaId: string;
  readonly datasetVersionId: string;
  readonly estado: string;
  readonly formato: "CSV" | "JSON";
  readonly expiraEn: Date | null;
  readonly objetoStorageKey: string | null;
  readonly datasetVersion: { readonly estado: string };
}

export async function autorizarDescargaExportacionInvestigador(
  tx: TxDescargaExportacion,
  params: { usuarioPlataformaId: string; solicitudId: string; ahora?: Date },
): Promise<ResultadoAutorizacionDescarga> {
  const ahora = params.ahora ?? new Date();
  let fila: FilaDescarga | null = null;
  try {
    fila = await tx.solicitudExportacionInvestigador.findFirst({
      where: { id: params.solicitudId, usuarioPlataformaId: params.usuarioPlataformaId },
      select: {
        id: true,
        usuarioPlataformaId: true,
        datasetVersionId: true,
        estado: true,
        formato: true,
        expiraEn: true,
        objetoStorageKey: true,
        datasetVersion: { select: { estado: true } },
      },
    });
  } catch {
    fila = null;
  }

  const disponible =
    fila !== null &&
    fila.estado === "COMPLETADA" &&
    fila.datasetVersion.estado === "PUBLICADO" &&
    fila.expiraEn !== null &&
    fila.expiraEn.getTime() > ahora.getTime() &&
    fila.objetoStorageKey !== null &&
    esClaveExportacionValida(fila.objetoStorageKey) &&
    (fila.formato === "CSV" ? fila.objetoStorageKey.endsWith(".csv") : fila.objetoStorageKey.endsWith(".json"));

  try {
    await tx.bitacoraAccesoInvestigador.create({
      data: {
        usuarioPlataformaId: params.usuarioPlataformaId,
        datasetVersionId: fila?.datasetVersionId ?? null,
        accion: ACCION_DESCARGAR_EXPORTACION,
        filtrosUsados: {
          exito: disponible,
          motivo: disponible ? "AUTORIZADO" : "NO_DISPONIBLE",
          solicitudId: params.solicitudId,
        },
      },
    });
  } catch (error) {
    logError("infra/investigacion/descargaExportacion", error);
    throw new FalloRegistroAuditoriaError();
  }

  if (!disponible) {
    return { autorizado: false, codigoHttp: 404, motivo: "EXPORTACION_NO_DISPONIBLE" };
  }

  return {
    autorizado: true,
    descarga: {
      solicitudId: fila!.id,
      datasetVersionId: fila!.datasetVersionId,
      objetoStorageKey: fila!.objetoStorageKey!,
      formato: fila!.formato,
      expiraEn: fila!.expiraEn!,
    },
  };
}
