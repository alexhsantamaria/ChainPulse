// Ruta API -- I6-24/I6-25, capa 4: POST
// /api/research/datasets/[version]/citas/[citaId]/codigos (asignar un
// codigo, find-or-create por etiqueta, a una CitaCualitativa
// PUBLICADA). Mismo patron de escritura que POST .../export
// (validarSolicitudEscrituraPlataforma + MAX_BODY_BYTES chico +
// .strict()), pero SIN clave de idempotencia: a diferencia de una
// exportacion (que encola un job pesado), esta operacion ya es segura
// de reintentar sin coordinacion extra -- @@unique([citaId, codigoId])
// convierte un reintento en un 409 CODIGO_YA_ASIGNADO explicito, nunca
// en una fila duplicada.
//
// `origen` NUNCA se acepta desde el cliente (ver
// codificarCitaCualitativaSchema, dominio): se recalcula SIEMPRE dentro
// de asignarCodigoCitaCualitativa (infra), comparando el codigo
// finalmente resuelto contra la sugerencia recalculada en el momento
// del envio.
//
// La autorizacion de dataset (autorizarAccesoDatasetInvestigador) y la
// asignacion en si viven en LA MISMA transaccion -- si la asignacion
// falla, el INSERT de bitacora de ESTE intento tambien se revierte
// junto con ella (nunca una bitacora de "autorizado" huerfana sin la
// escritura que supuestamente autorizo).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CODIFICAR_CITA,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import { codificarCitaCualitativaSchema } from "@/domain/investigacion/codificacionCitaCualitativa";
import { asignarCodigoCitaCualitativa } from "@/infra/investigacion/codificacionCitaCualitativa";

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });

const versionParamSchema = z.coerce.number().int().positive();

// Generoso para `{ etiqueta, notas }` -- etiqueta hasta 80 caracteres,
// notas (I6-25, opcional) hasta 2000 -- nunca se reserva memoria para
// un payload arbitrariamente grande.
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
    json = rawBody.length > 0 ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  // .strict() rechaza (no silencia) cualquier campo adicional --
  // citaId/investigadorId/origen incluidos (ver cabecera del archivo).
  const parsedBody = codificarCitaCualitativaSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  try {
    const resultado = await prisma.$transaction(async (tx: unknown) => {
      const resultadoAcceso = await autorizarAccesoDatasetInvestigador(
        tx,
        sesion.sesion.usuarioId,
        parsedVersion.data,
        ACCION_CODIFICAR_CITA,
      );
      if (!resultadoAcceso.autorizado) {
        return { ok: false as const, codigoHttp: resultadoAcceso.codigoHttp, motivo: resultadoAcceso.motivo };
      }

      return asignarCodigoCitaCualitativa(tx, {
        datasetVersionId: resultadoAcceso.datasetVersion.id,
        citaId,
        investigadorId: sesion.sesion.usuarioId,
        etiqueta: parsedBody.data.etiqueta,
        notas: parsedBody.data.notas,
      });
    });

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada -- nunca un spread de la fila completa.
    return NextResponse.json({ ok: true, asignacion: resultado.asignacion }, { status: 201 });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/citas/[citaId]/codigos POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
