// Ruta API -- I6-24/I6-25, capa 4: GET
// /api/research/datasets/[version]/citas/[citaId] (detalle + sugerencia
// del motor deterministico, sugerenciaCodigoCualitativo.ts, capa 2).
// Mismas DOS capas que GET .../citas (listado) -- ver ese archivo y
// comparacion-grupos/route.ts.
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
import { obtenerCitaPublicadaConSugerencia } from "@/infra/investigacion/codificacionCitaCualitativa";

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });

const versionParamSchema = z.coerce.number().int().positive();

export async function GET(
  _request: Request,
  context: { params: Promise<{ version: string; citaId: string }> },
) {
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version, citaId } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) return RESPUESTA_DATASET_NO_DISPONIBLE();

  try {
    const resultadoAcceso = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.sesion.usuarioId, parsedVersion.data, ACCION_CONSULTAR_DATASET),
    );
    if (!resultadoAcceso.autorizado) {
      return NextResponse.json({ ok: false, error: resultadoAcceso.motivo }, { status: resultadoAcceso.codigoHttp });
    }

    // Fail-closed de tres vias (no existe / de otro dataset / no
    // PUBLICADA), mismo 404 generico en los tres casos -- ver cabecera
    // de obtenerCitaPublicadaConSugerencia (infra).
    const resultado = await obtenerCitaPublicadaConSugerencia(resultadoAcceso.datasetVersion.id, citaId);
    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Shape de respuesta CERRADO -- cita + sugerencia (o null), nunca
    // datasetVersionId ni curadorId.
    return NextResponse.json({ ok: true, cita: resultado.detalle.cita, sugerencia: resultado.detalle.sugerencia });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/citas/[citaId] GET", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
