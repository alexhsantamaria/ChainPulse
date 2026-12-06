// Ruta API -- Incremento 6 (Investigacion), PR6: cancelacion de UNA
// solicitud de exportacion propia. Solo el DUEÑO; solo desde PENDIENTE o
// PROCESANDO; transicion atomica a CANCELADA (canceladoEn=now,
// motivoCancelacion=SOLICITADA_POR_INVESTIGADOR). Un estado terminal
// (COMPLETADA/FALLIDA/EXPIRADA/CANCELADA) responde conflicto idempotente
// y NUNCA muta la fila. Nunca borra filas ni objetos. Sin descarga
// todavia (fuera de alcance de PR6).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { cancelarSolicitudExportacionInvestigador } from "@/infra/investigacion/solicitudExportacion";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  // Misma proteccion de origen/content-type que toda ruta de escritura
  // de /plataforma -- un cancel no necesita body, pero sigue siendo una
  // mutacion de estado y no una lectura.
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { id } = await context.params;

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      cancelarSolicitudExportacionInvestigador(tx, { usuarioPlataformaId: sesion.sesion.usuarioId, solicitudId: id }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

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
    logError("api/research/exports/[id]/cancel POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
