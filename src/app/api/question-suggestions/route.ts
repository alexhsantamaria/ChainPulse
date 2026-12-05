// Ruta API publica -- Incremento 6 (Investigacion/S13), PR5: crea una
// PreguntaSugerida ("hay algo importante sobre tu cadena que ChainPulse
// no pregunto?", MVP-DEFINITIVO.md Seccion 6.5/13), mostrada tras el
// resultado de una evaluacion. Publica (sin sesion), limitada por tasa
// igual que el resto del bloque publico (misma huella de IP cruda que
// INICIO_EVALUACION/DESBLOQUEO_DETALLE).
//
// "Nunca acepta estado, autor o metadatos internos desde el cliente"
// (Alex, PR5): crearSugerenciaPreguntaSchema (./schema.ts) es la UNICA
// superficie de entrada -- no incluye estado/curadorId/contextoSnapshot,
// y este handler nunca lee el body crudo fuera de ese schema. estado
// queda en RECIBIDA por el default de Prisma; curadorId/contextoSnapshot
// quedan null hasta que un curador o el job de construccion los
// completen (S13: "una sugerencia NUNCA cambia el cuestionario
// automaticamente").
//
// Regla dura S13 ya aplicada aqui por omision: este endpoint NUNCA
// publica ni modifica CuestionarioVersion -- solo inserta una fila en
// preguntas_sugeridas, siempre en estado RECIBIDA.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { extraerHuellaOrigenCruda } from "@/infra/public/huellaOrigen";
import { hashHuellaOrigen, registrarIntento, LIMITE_SUGERENCIA_PREGUNTA } from "@/infra/rateLimit/limiteTasa";
import { crearSugerenciaPreguntaSchema } from "./schema";

// Limite explicito de tamaño de cuerpo -- 10 KB es generoso para un
// texto corto de sugerencia (max 500 caracteres) mas 2 campos opcionales
// cortos; cualquier cuerpo mayor se rechaza antes incluso de intentar
// parsear JSON (nunca se reserva memoria para un payload arbitrariamente
// grande).
const MAX_BODY_BYTES = 10_000;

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

  const parsed = crearSugerenciaPreguntaSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  const huellaHash = hashHuellaOrigen(extraerHuellaOrigenCruda(request.headers));
  const limite = await registrarIntento(
    huellaHash,
    "SUGERENCIA_PREGUNTA",
    LIMITE_SUGERENCIA_PREGUNTA,
    new Date(),
    prisma,
  );
  if (!limite.permitido) {
    return NextResponse.json({ ok: false, error: "LIMITE_TASA_EXCEDIDO" }, { status: 429 });
  }

  const datos = parsed.data;
  try {
    const creada = await prisma.preguntaSugerida.create({
      data: {
        texto: datos.texto,
        razon: datos.razon,
        rolSugerido: datos.rolSugerido,
        decisionAyuda: datos.decisionAyuda,
        evaluacionExpresV2Id: datos.evaluacionExpresV2Id,
        // estado: nunca se fija aca -- Prisma aplica el default
        // (RECIBIDA) del schema. curadorId/contextoSnapshot nunca se
        // fijan aca tampoco (quedan null/ausentes), a proposito.
      },
      select: { id: true, estado: true },
    });
    return NextResponse.json({ ok: true, id: creada.id, estado: creada.estado }, { status: 201 });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/question-suggestions POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
