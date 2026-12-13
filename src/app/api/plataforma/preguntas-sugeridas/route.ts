// Ruta API — P1 (flujo seguro de PreguntaSugerida para curador): GET
// /api/plataforma/preguntas-sugeridas (listado paginado). Actor
// EXCLUSIVO: CURADOR_METODOLOGICO (requireCuradorMetodologicoRuta()) --
// ADMINISTRADOR_PLATAFORMA e INVESTIGADOR no obtienen acceso implicito
// (mismo === estricto que el resto de /api/investigacion, nunca "rol
// !== INVESTIGADOR").
//
// Query validada con Zod .strict() (listarPreguntasSugeridasQuerySchema,
// domain/investigacion/curaduriaPreguntaSugerida.ts): un parametro
// desconocido en la URL se rechaza con 400, nunca se ignora en
// silencio. `estado`/`page`/`limit` invalidos (fuera de rango, no
// numericos, estado fuera del enum) tambien 400 -- nunca se clampean en
// silencio.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { listarPreguntasSugeridasQuerySchema } from "@/domain/investigacion/curaduriaPreguntaSugerida";
import { listarPreguntasSugeridasCurador } from "@/infra/investigacion/curaduriaPreguntaSugerida";
import { logError } from "@/infra/log";

const RESPUESTA_QUERY_INVALIDA = () => NextResponse.json({ ok: false, error: "QUERY_INVALIDA" }, { status: 400 });
const RESPUESTA_ERROR_INTERNO = () => NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });

export async function GET(request: Request) {
  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { searchParams } = new URL(request.url);
  const parsedQuery = listarPreguntasSugeridasQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsedQuery.success) return RESPUESTA_QUERY_INVALIDA();

  try {
    const { filas, total } = await listarPreguntasSugeridasCurador(parsedQuery.data);
    // Shape de respuesta CERRADO -- cada fila ya viene con un `select`
    // explicito desde la capa de infra: nunca evaluacionExpresV2Id,
    // contextoSnapshot ni curadorId (ver PreguntaSugeridaListadaCurador en
    // curaduriaPreguntaSugerida.ts, infra).
    return NextResponse.json({
      ok: true,
      preguntas: filas,
      paginacion: { page: parsedQuery.data.page, limit: parsedQuery.data.limit, total },
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/preguntas-sugeridas GET", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}
