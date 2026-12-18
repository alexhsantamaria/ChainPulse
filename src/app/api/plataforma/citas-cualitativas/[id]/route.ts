// Ruta API — I6-24/I6-25, capa 4: GET (detalle cerrado) y PATCH (editar
// texto/segmento) de /api/plataforma/citas-cualitativas/[id]. Actor
// EXCLUSIVO: CURADOR_METODOLOGICO -- ver comentario de ../route.ts.
//
// PATCH nunca acepta curadorId, estado ni revisadaEn desde el cliente --
// editarCitaCualitativaSchema (.strict()) es la UNICA superficie de
// entrada; este handler nunca lee el body crudo fuera de ese schema
// (mismo criterio que POST .../transicion).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { editarCitaCualitativaSchema } from "@/domain/investigacion/curaduriaCitaCualitativa";
import {
  obtenerCitaCualitativaCuradorPorId,
  editarCitaCualitativaCurador,
} from "@/infra/investigacion/curaduriaCitaCualitativa";

const MAX_BODY_BYTES = 4_000;

const RESPUESTA_CITA_NO_ENCONTRADA = () =>
  NextResponse.json({ ok: false, error: "CITA_NO_ENCONTRADA" }, { status: 404 });
const RESPUESTA_ERROR_INTERNO = () => NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { id } = await context.params;

  try {
    const cita = await obtenerCitaCualitativaCuradorPorId(id);
    if (!cita) return RESPUESTA_CITA_NO_ENCONTRADA();
    // Shape CERRADO, mismo shape que el listado -- nunca datasetVersionId
    // ni curadorId.
    return NextResponse.json({ ok: true, cita });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/citas-cualitativas/[id] GET", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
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

  const parsedBody = editarCitaCualitativaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  const { id } = await context.params;

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      editarCitaCualitativaCurador(tx, {
        citaId: id,
        textoRedactado: parsedBody.data.textoRedactado,
        dimensionSegmento: parsedBody.data.dimensionSegmento,
        valorSegmento: parsedBody.data.valorSegmento,
      }),
    );

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    return NextResponse.json({ ok: true, cita: resultado.cita });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/citas-cualitativas/[id] PATCH", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}
