// Ruta API — I6-04 (Opcion A): POST
// /api/plataforma/preguntas-sugeridas/[id]/publicar-borrador. Actor
// EXCLUSIVO: CURADOR_METODOLOGICO, mismo guard que el resto de rutas de
// preguntas-sugeridas (ver ../route.ts). Sin body real -- toda la
// entrada es el [id] de la URL, igual que
// /api/plataforma/rf20/versiones/[versionId]/corregir.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { publicarPreguntaSugeridaComoBorrador } from "@/infra/investigacion/publicarPreguntaSugeridaComoBorrador";
import { logError } from "@/infra/log";

const RESPUESTA_ERROR_INTERNO = () =>
  NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });

// "no existe el recurso nombrado en la URL / referido por la sugerencia"
// -> 404, mismo criterio que respuestasHttp.ts de RF20. Cualquier otro
// motivo (estado incorrecto) -> 409.
const MOTIVOS_404 = new Set(["PREGUNTA_SUGERIDA_INEXISTENTE", "CUESTIONARIO_INEXISTENTE"]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { id } = await context.params;

  try {
    const resultado = await publicarPreguntaSugeridaComoBorrador(id, sesion.sesion.usuarioId);

    if (!resultado.ok) {
      const status = MOTIVOS_404.has(resultado.motivo) ? 404 : 409;
      return NextResponse.json({ ok: false, motivo: resultado.motivo }, { status });
    }

    return NextResponse.json(
      { ok: true, versionId: resultado.versionId, numeroVersion: resultado.numeroVersion },
      { status: 201 },
    );
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/preguntas-sugeridas/[id]/publicar-borrador POST", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}
