// Ruta API — I6-24/I6-25, capa 4: POST
// /api/plataforma/citas-cualitativas/[id]/transicion (aprobar/rechazar).
// Actor EXCLUSIVO: CURADOR_METODOLOGICO -- ver comentario de
// ../../route.ts. Mismo patron EXACTO que POST
// /api/plataforma/preguntas-sugeridas/[id]/transicion.
//
// Nunca acepta curadorId, estadoAnterior ni revisadaEn desde el cliente
// -- transicionarCitaCualitativaSchema (.strict()) es la UNICA
// superficie de entrada.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { transicionarCitaCualitativaSchema } from "@/domain/investigacion/curaduriaCitaCualitativa";
import { transicionarCitaCualitativaCurador } from "@/infra/investigacion/curaduriaCitaCualitativa";

// Generoso para `estadoNuevo` (nombre de enum corto) -- nunca se reserva
// memoria para un payload arbitrariamente grande.
const MAX_BODY_BYTES = 2_000;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const rawBody = await request.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "CUERPO_DEMASIADO_GRANDE" }, { status: 413 });
  }

  let json: unknown;
  try {
    json = rawBody.length > 0 ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  // .strict() rechaza (no silencia) cualquier campo adicional --
  // curadorId/estadoAnterior/revisadaEn incluidos.
  const parsedBody = transicionarCitaCualitativaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  const { id } = await context.params;

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      transicionarCitaCualitativaCurador(tx, {
        curadorId: sesion.sesion.usuarioId,
        citaId: id,
        estadoNuevo: parsedBody.data.estadoNuevo,
      }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- nunca un spread de la fila completa.
    return NextResponse.json({
      ok: true,
      cita: {
        id: resultado.cita.id,
        estadoAnterior: resultado.cita.estadoAnterior,
        estadoNuevo: resultado.cita.estadoNuevo,
        revisadaEn: resultado.cita.revisadaEn,
      },
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/citas-cualitativas/[id]/transicion POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
