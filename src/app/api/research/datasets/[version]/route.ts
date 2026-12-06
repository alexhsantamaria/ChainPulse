// Ruta API -- Incremento 6 (Investigacion), PR5: GET de un DatasetVersion
// publicado para el actor INVESTIGADOR. Autenticacion/autorizacion por
// ROL (requireInvestigadorRuta, PR4) y autorizacion a nivel de DATASET +
// bitacora (autorizarAccesoDatasetInvestigador, PR4/PR5) son DOS capas
// separadas, nunca fusionadas (regla transversal de PR5: "Autenticacion y
// autorizacion separadas").
//
// "[version]" es el numero secuencial PUBLICO de DatasetVersion.numero,
// nunca su id interno (cuid) -- un investigador pide "la version 3 del
// dataset", nunca un identificador opaco de fila.
//
// Nunca devuelve manifiesto interno (checkpoint/reclamo/metricas
// operativas del job de construccion, PR3), HMAC, IDs de organizacion,
// tenant IDs, PII, trazas ni informacion de consentimiento -- el shape de
// respuesta es una lista cerrada y explicita (ver mas abajo), nunca un
// spread del registro completo.
//
// CORRECCION PR6 (ronda de revision de solicitudExportacion.ts -- el
// mismo limite aplica aqui porque esta ruta usa la MISMA funcion de
// autorizacion): autorizarAccesoDatasetInvestigador() ya NO devuelve un
// valor 503 -- LANZA FalloRegistroAuditoriaError cuando el INSERT de
// auditoria falla (ver su propio comentario de cabecera: un INSERT
// fallido deja la transaccion de Postgres abortada, asi que devolver un
// valor desde dentro de ella nunca llega a buen puerto). Esta ruta
// captura ese error especifico FUERA de prisma.$transaction(...) y
// responde 503 explicitamente; cualquier otro error sigue siendo 500.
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

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });

const versionParamSchema = z.coerce.number().int().positive();

export async function GET(_request: Request, context: { params: Promise<{ version: string }> }) {
  // Capa 1: sesion + rol (401 sin sesion, 403 rol incorrecto). Nunca se
  // llega a tocar DatasetVersion sin pasar esto primero.
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) {
    // Un parametro con formato invalido (no numerico, negativo, etc.) no
    // es mas informativo que un numero que simplemente no existe --
    // mismo 404 generico, sin tocar la base de datos ni la bitacora.
    return RESPUESTA_DATASET_NO_DISPONIBLE();
  }

  try {
    // Capa 2: autorizacion a nivel de dataset + bitacora (PR4/PR5) -- una
    // sola llamada, fail-closed, sin oraculo de enumeracion.
    const resultado = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.sesion.usuarioId, parsedVersion.data, ACCION_CONSULTAR_DATASET),
    );

    if (!resultado.autorizado) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    const { datasetVersion } = resultado;
    // Shape de respuesta CERRADO y explicito -- nunca un spread de la
    // fila completa (que podria ganar un campo sensible en un cambio
    // futuro sin que esta ruta lo note).
    return NextResponse.json({
      ok: true,
      datasetVersion: {
        id: datasetVersion.id,
        numero: datasetVersion.numero,
        totalOrganizaciones: datasetVersion.totalOrganizaciones,
        totalContribuciones: datasetVersion.totalContribuciones,
        publicadoEn: datasetVersion.publicadoEn,
      },
    });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version] GET", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
