// Ruta API -- Incremento 6 (Investigacion), PR6: POST /api/follow-ups
// ("seguimiento de preguntas sugeridas"). Actor EXCLUSIVO: INVESTIGADOR
// (requireInvestigadorRuta()) -- ADMINISTRADOR_PLATAFORMA y
// CURADOR_METODOLOGICO no obtienen acceso implicito (mismo === estricto
// que el resto de /api/research, nunca "rol !== INVESTIGADOR").
//
// Nunca acepta investigadorId, estadoAnterior, createdAt, curadorId ni
// ningun metadato interno desde el cliente -- crearSeguimientoPregunta
// Schema (.strict()) es la UNICA superficie de entrada; este handler
// nunca lee el body crudo fuera de ese schema.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { crearSeguimientoPreguntaSchema } from "@/domain/investigacion/seguimientoPregunta";
import { registrarSeguimientoPreguntaSugerida } from "@/infra/investigacion/seguimientoPregunta";

// Limite explicito de tamaño de cuerpo -- generoso para
// preguntaSugeridaId (max 64) + nota (max 2000) + estadoNuevo + veredicto
// (nombres de enum cortos), nunca se reserva memoria para un payload
// arbitrariamente grande.
const MAX_BODY_BYTES = 10_000;

export async function POST(request: Request) {
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireInvestigadorRuta();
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
  // investigadorId/estadoAnterior/createdAt/curadorId incluidos.
  const parsedBody = crearSeguimientoPreguntaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      registrarSeguimientoPreguntaSugerida(tx, {
        investigadorId: sesion.sesion.usuarioId,
        preguntaSugeridaId: parsedBody.data.preguntaSugeridaId,
        nota: parsedBody.data.nota,
        estadoNuevo: parsedBody.data.estadoNuevo,
        veredicto: parsedBody.data.veredicto,
      }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- sin PII ni datos internos del investigador
    // (nunca investigadorId, nunca un spread de la fila completa).
    return NextResponse.json(
      {
        ok: true,
        seguimiento: {
          id: resultado.seguimiento.id,
          preguntaSugeridaId: resultado.seguimiento.preguntaSugeridaId,
          estadoAnterior: resultado.seguimiento.estadoAnterior,
          estadoNuevo: resultado.seguimiento.estadoNuevo,
          veredicto: resultado.seguimiento.veredicto,
          createdAt: resultado.seguimiento.createdAt,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    Sentry.captureException(err);
    logError("api/follow-ups POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
