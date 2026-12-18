// Ruta API -- I6-25 "casos negativos": POST
// /api/research/datasets/[version]/citas/[citaId]/sin-codigo-aplicable
// (registrar que el investigador revisó esta CitaCualitativa PUBLICADA
// y determinó explícitamente que ningún código del catálogo aplica).
// Mismo patrón exacto que POST .../codigos (validarSolicitudEscrituraPlataforma
// + MAX_BODY_BYTES chico + .strict()), pero sin `etiqueta`: esta acción
// nunca asigna un código -- @@unique([citaId, investigadorId]) convierte
// un reintento en un 409 AUSENCIA_YA_REGISTRADA explícito, nunca en una
// fila duplicada.
//
// La autorización de dataset (autorizarAccesoDatasetInvestigador) y el
// registro en sí viven en LA MISMA transacción -- mismo criterio que
// .../codigos: si el registro falla, la bitácora de ESTE intento
// también se revierte junto con él.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_MARCAR_SIN_CODIGO_CITA,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import { marcarAusenciaCodigoCitaSchema } from "@/domain/investigacion/codificacionCitaCualitativa";
import { marcarCitaSinCodigoAplicable } from "@/infra/investigacion/codificacionCitaCualitativa";

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });

const versionParamSchema = z.coerce.number().int().positive();

// Generoso para `{ notas }` -- hasta 2000 caracteres, mismo limite que
// .../codigos -- nunca se reserva memoria para un payload arbitrariamente
// grande.
const MAX_BODY_BYTES = 10_000;

export async function POST(
  request: Request,
  context: { params: Promise<{ version: string; citaId: string }> },
) {
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version, citaId } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) return RESPUESTA_DATASET_NO_DISPONIBLE();

  const rawBody = await request.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "CUERPO_DEMASIADO_GRANDE" }, { status: 413 });
  }

  let json: unknown;
  try {
    json = rawBody.length > 0 ? JSON.parse(rawBody) : {};
  } catch {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  // .strict() rechaza (no silencia) cualquier campo adicional --
  // citaId/investigadorId incluidos (ver cabecera del archivo).
  const parsedBody = marcarAusenciaCodigoCitaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  try {
    const resultado = await prisma.$transaction(async (tx: unknown) => {
      const resultadoAcceso = await autorizarAccesoDatasetInvestigador(
        tx,
        sesion.sesion.usuarioId,
        parsedVersion.data,
        ACCION_MARCAR_SIN_CODIGO_CITA,
      );
      if (!resultadoAcceso.autorizado) {
        return { ok: false as const, codigoHttp: resultadoAcceso.codigoHttp, motivo: resultadoAcceso.motivo };
      }

      return marcarCitaSinCodigoAplicable(tx, {
        datasetVersionId: resultadoAcceso.datasetVersion.id,
        citaId,
        investigadorId: sesion.sesion.usuarioId,
        notas: parsedBody.data.notas,
      });
    });

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- nunca un spread de la fila completa.
    return NextResponse.json({ ok: true, ausencia: resultado.ausencia }, { status: 201 });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/citas/[citaId]/sin-codigo-aplicable POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
