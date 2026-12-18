// Ruta API publica -- RF24 (derechos ARCO / Ley 29733), PR-B: confirma
// una SolicitudDerechos por token (el camino "FORMULARIO_PUBLICO", nunca
// el de soporte/PR-D), via la funcion SECURITY DEFINER
// procesar_solicitud_derechos (PR-A).
//
// Mismo criterio de uniformidad que ../solicitar/route.ts: token
// invalido, ya usado, expirado, o exito real son TODOS 200 { ok: true }
// -- nunca se distingue el motivo (v5 Seccion 15, [Decision 0.3]).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { extraerHuellaOrigenCruda } from "@/infra/public/huellaOrigen";
import { hashHuellaOrigen, registrarIntento } from "@/infra/rateLimit/limiteTasa";
import { LIMITE_CONFIRMAR_DERECHOS_ORIGEN } from "@/config/rf24";
import { hashearToken } from "@/infra/rf24/tokenDerivacion";
import { confirmarSolicitudDerechosSchema } from "./schema";

const MAX_BODY_BYTES = 2_000; // un token (base64url) nunca se acerca a este tamaño.

function respuestaUniforme(): NextResponse {
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function POST(request: Request) {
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

  const parsed = confirmarSolicitudDerechosSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }
  const datos = parsed.data;

  const huellaHash = hashHuellaOrigen(extraerHuellaOrigenCruda(request.headers));
  try {
    const limite = await registrarIntento(
      huellaHash,
      "CONFIRMAR_DERECHOS",
      LIMITE_CONFIRMAR_DERECHOS_ORIGEN,
      new Date(),
      prisma,
    );
    if (!limite.permitido) {
      return respuestaUniforme();
    }

    const tokenHash = hashearToken(datos.token);
    await prisma.$queryRaw`SELECT * FROM procesar_solicitud_derechos(${tokenHash})`;
    // El resultado (procesada) NUNCA se lee ni se usa para decidir la
    // respuesta -- ver cabecera. Se descarta a proposito.
    return respuestaUniforme();
  } catch (err) {
    Sentry.captureException(err);
    logError("api/public/derechos/confirmar POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
