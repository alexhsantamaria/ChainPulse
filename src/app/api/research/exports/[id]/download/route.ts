import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { FalloRegistroAuditoriaError } from "@/infra/investigacion/accesoInvestigador";
import { autorizarDescargaExportacionInvestigador } from "@/infra/investigacion/descargaExportacion";
import {
  CACHE_CONTROL_DESCARGA,
  FirmadorUrlDescargaExportacionR2,
  VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS,
} from "@/infra/investigacion/urlDescargaExportacion";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;
  const { id } = await context.params;
  const ahora = new Date();

  try {
    const autorizacion = await prisma.$transaction((tx: unknown) =>
      autorizarDescargaExportacionInvestigador(tx, {
        usuarioPlataformaId: sesion.sesion.usuarioId,
        solicitudId: id,
        ahora,
      }),
    );
    if (!autorizacion.autorizado) {
      return NextResponse.json(
        { ok: false, error: autorizacion.motivo },
        { status: autorizacion.codigoHttp, headers: { "Cache-Control": CACHE_CONTROL_DESCARGA } },
      );
    }

    const vigenciaRestante = Math.floor((autorizacion.descarga.expiraEn.getTime() - ahora.getTime()) / 1_000);
    const vigenciaSegundos = Math.min(VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS, vigenciaRestante);
    if (vigenciaSegundos < 1) {
      return NextResponse.json(
        { ok: false, error: "EXPORTACION_NO_DISPONIBLE" },
        { status: 404, headers: { "Cache-Control": CACHE_CONTROL_DESCARGA } },
      );
    }
    const url = await new FirmadorUrlDescargaExportacionR2().firmarDescarga({
      clave: autorizacion.descarga.objetoStorageKey,
      formato: autorizacion.descarga.formato,
      vigenciaSegundos,
    });
    return NextResponse.json(
      {
        ok: true,
        descarga: {
          url,
          vigenciaSegundos,
        },
      },
      { headers: { "Cache-Control": CACHE_CONTROL_DESCARGA } },
    );
  } catch (error) {
    if (error instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json(
        { ok: false, error: "FALLO_REGISTRO_AUDITORIA" },
        { status: 503, headers: { "Cache-Control": CACHE_CONTROL_DESCARGA } },
      );
    }
    Sentry.captureException(error);
    logError("api/research/exports/[id]/download GET", error);
    return NextResponse.json(
      { ok: false, error: "DESCARGA_NO_DISPONIBLE" },
      { status: 503, headers: { "Cache-Control": CACHE_CONTROL_DESCARGA } },
    );
  }
}
