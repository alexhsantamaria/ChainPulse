// Ruta API — I6-24/I6-25, capa 4: GET /api/plataforma/citas-cualitativas
// (listado paginado). Actor EXCLUSIVO: CURADOR_METODOLOGICO
// (requireCuradorMetodologicoRuta()) -- mismo criterio exacto que GET
// /api/plataforma/preguntas-sugeridas: ADMINISTRADOR_PLATAFORMA e
// INVESTIGADOR no obtienen acceso implicito.
//
// Query validada con Zod .strict() (listarCitasCualitativasQuerySchema,
// domain/investigacion/curaduriaCitaCualitativa.ts): un parametro
// desconocido en la URL se rechaza con 400, nunca se ignora en silencio.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { requireCuradorMetodologicoRuta } from "@/infra/auth/sessionPlataforma";
import { listarCitasCualitativasQuerySchema } from "@/domain/investigacion/curaduriaCitaCualitativa";
import { listarCitasCualitativasCurador } from "@/infra/investigacion/curaduriaCitaCualitativa";
import { logError } from "@/infra/log";

const RESPUESTA_QUERY_INVALIDA = () => NextResponse.json({ ok: false, error: "QUERY_INVALIDA" }, { status: 400 });
const RESPUESTA_ERROR_INTERNO = () => NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });

export async function GET(request: Request) {
  const sesion = await requireCuradorMetodologicoRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { searchParams } = new URL(request.url);
  const parsedQuery = listarCitasCualitativasQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsedQuery.success) return RESPUESTA_QUERY_INVALIDA();

  try {
    const { filas, total } = await listarCitasCualitativasCurador(parsedQuery.data);
    // Shape de respuesta CERRADO -- cada fila ya viene con un `select`
    // explicito desde la capa de infra: nunca datasetVersionId ni
    // curadorId (ver CitaCualitativaListadaCurador en
    // curaduriaCitaCualitativa.ts, infra).
    return NextResponse.json({
      ok: true,
      citas: filas,
      paginacion: { page: parsedQuery.data.page, limit: parsedQuery.data.limit, total },
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/plataforma/citas-cualitativas GET", err);
    return RESPUESTA_ERROR_INTERNO();
  }
}
