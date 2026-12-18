// Ruta API -- I6-24/I6-25, capa 4: GET
// /api/research/datasets/[version]/citas (listado paginado de
// CitaCualitativa PUBLICADA del dataset). Mismas DOS capas separadas
// que el resto de rutas de investigador (ver comparacion-grupos/route.ts):
// sesion/rol (requireInvestigadorRuta) y autorizacion a nivel de
// dataset + bitacora (autorizarAccesoDatasetInvestigador,
// ACCION_CONSULTAR_DATASET -- esta es otra vista de SOLO LECTURA del
// mismo dataset, nunca una accion distinta a efectos de auditoria).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import { listarCitasPublicadasQuerySchema } from "@/domain/investigacion/codificacionCitaCualitativa";
import { listarCitasPublicadasInvestigador } from "@/infra/investigacion/codificacionCitaCualitativa";

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });
const RESPUESTA_QUERY_INVALIDA = () => NextResponse.json({ ok: false, error: "QUERY_INVALIDA" }, { status: 400 });

const versionParamSchema = z.coerce.number().int().positive();

export async function GET(request: Request, context: { params: Promise<{ version: string }> }) {
  // Capa 1: sesion + rol.
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) return RESPUESTA_DATASET_NO_DISPONIBLE();

  const { searchParams } = new URL(request.url);
  const parsedQuery = listarCitasPublicadasQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsedQuery.success) return RESPUESTA_QUERY_INVALIDA();

  try {
    // Capa 2: autorizacion a nivel de dataset + bitacora -- misma funcion,
    // misma accion que la ruta hermana comparacion-grupos (es otra vista
    // del MISMO dataset).
    const resultadoAcceso = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.sesion.usuarioId, parsedVersion.data, ACCION_CONSULTAR_DATASET),
    );
    if (!resultadoAcceso.autorizado) {
      return NextResponse.json({ ok: false, error: resultadoAcceso.motivo }, { status: resultadoAcceso.codigoHttp });
    }

    // Acotado por el id YA autorizado arriba, nunca por el numero crudo
    // pedido por el cliente.
    const { filas, total } = await listarCitasPublicadasInvestigador(
      resultadoAcceso.datasetVersion.id,
      parsedQuery.data,
    );

    // Shape de respuesta CERRADO -- cada fila ya viene con un `select`
    // explicito desde la capa de infra: nunca datasetVersionId.
    return NextResponse.json({
      ok: true,
      citas: filas,
      paginacion: { page: parsedQuery.data.page, limit: parsedQuery.data.limit, total },
    });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/citas GET", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
