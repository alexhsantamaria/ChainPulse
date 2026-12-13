// Ruta API — P1 (flujo seguro de PreguntaSugerida para curador): POST
// /api/plataforma/preguntas-sugeridas/[id]/transicion. Actor EXCLUSIVO:
// CURADOR_METODOLOGICO -- ver comentario de ../../route.ts.
//
// Nunca acepta curadorId, estadoAnterior, createdAt ni ningun metadato
// interno desde el cliente -- transicionarPreguntaSugeridaSchema
// (.strict()) es la UNICA superficie de entrada; este handler nunca lee
// el body crudo fuera de ese schema (mismo criterio que POST
// /api/follow-ups).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { transicionarPreguntaSugeridaSchema } from "@/domain/investigacion/curaduriaPreguntaSugerida";
import { transicionarPreguntaSugeridaCurador } from "@/infra/investigacion/curaduriaPreguntaSugerida";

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
  // curadorId/estadoAnterior/createdAt incluidos.
  const parsedBody = transicionarPreguntaSugeridaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  const { id } = await context.params;

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      transicionarPreguntaSugeridaCurador(tx, {
        curadorId: sesion.sesion.usuarioId,
        preguntaSugeridaId: id,
        estadoNuevo: parsedBody.data.estadoNuevo,
      }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- nunca un spread de la fila completa.
    return NextResponse.json({
      ok: true,
      pregunta: {
        id: resultado.pregunta.id,
        estadoAnterior: resultado.pregunta.estadoAnterior,
        estadoNuevo: resultado.pregunta.estadoNuevo,
        estadoCambiadoEn: resultado.pregunta.estadoCambiadoEn,
      },
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/preguntas-sugeridas/[id]/transicion POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
