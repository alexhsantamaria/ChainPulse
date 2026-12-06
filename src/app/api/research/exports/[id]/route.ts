// Ruta API -- Incremento 6 (Investigacion), PR6: GET de UNA solicitud de
// exportacion propia (SolicitudExportacionInvestigador, PR5b). Solo el
// INVESTIGADOR dueño; cualquier otro caso (inexistente, de otro
// investigador, o fuera de alcance) devuelve el MISMO 404 generico --
// sin GET nunca distingue "no existe" de "no es tuya" (mismo criterio de
// no-oraculo-de-enumeracion que el resto de Investigacion, PR4/PR5).
//
// Sin capa de origen (validarSolicitudEscrituraPlataforma): mismo
// criterio que GET /api/research/datasets/[version] (PR5), que tampoco
// la aplica -- un GET sin body no tiene el mismo riesgo de
// content-type/CSRF que una escritura.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { consultarSolicitudExportacionInvestigador } from "@/infra/investigacion/solicitudExportacion";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { id } = await context.params;

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      consultarSolicitudExportacionInvestigador(tx, { usuarioPlataformaId: sesion.sesion.usuarioId, solicitudId: id }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- nunca storage key, manifiesto, secretos ni URL.
    return NextResponse.json({
      ok: true,
      solicitud: {
        id: resultado.solicitud.id,
        estado: resultado.solicitud.estado,
        formato: resultado.solicitud.formato,
        createdAt: resultado.solicitud.createdAt,
      },
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/research/exports/[id] GET", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
