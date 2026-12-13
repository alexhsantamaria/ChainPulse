// Ruta API — P1 (flujo seguro de PreguntaSugerida para curador): GET
// /api/plataforma/preguntas-sugeridas/[id] (detalle cerrado de una
// sugerencia). Actor EXCLUSIVO: CURADOR_METODOLOGICO -- ver comentario
// de ../route.ts.
//
// `id` con formato invalido a nivel de driver y `id` que simplemente no
// existe reciben la MISMA respuesta 404 generica (ver
// obtenerPreguntaSugeridaCuradorPorId, que trata ambos casos igual) --
// sin oraculo de enumeracion.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { obtenerPreguntaSugeridaCuradorPorId } from "@/infra/investigacion/curaduriaPreguntaSugerida";
import { logError } from "@/infra/log";

const RESPUESTA_PREGUNTA_NO_ENCONTRADA = () =>
  NextResponse.json({ ok: false, error: "PREGUNTA_NO_ENCONTRADA" }, { status: 404 });
const RESPUESTA_ERROR_INTERNO = () => NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { id } = await context.params;

  try {
    const pregunta = await obtenerPreguntaSugeridaCuradorPorId(id);
    if (!pregunta) return RESPUESTA_PREGUNTA_NO_ENCONTRADA();
    // Shape CERRADO, MISMO shape que el listado (ver el `select`
    // explicito en la capa de infra) -- nunca evaluacionExpresV2Id,
    // contextoSnapshot ni curadorId.
    return NextResponse.json({ ok: true, pregunta });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/preguntas-sugeridas/[id] GET", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}
