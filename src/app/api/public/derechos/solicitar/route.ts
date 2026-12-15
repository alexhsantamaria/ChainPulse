// Ruta API publica -- RF24 (derechos ARCO / Ley 29733), PR-B: crea una
// SolicitudDerechos (retiro de consentimiento y/o eliminacion de
// contacto), via la funcion SECURITY DEFINER crear_solicitud_derechos
// (PR-A, prisma/migrations/20261022100000_rf24_funciones_controladas).
// Publica, sin sesion, limitada por tasa igual que el resto del bloque
// publico.
//
// REGLA DURA (v5 Seccion 8 / Seccion 15, [Decision 0.3], re-confirmada
// en addenda-2-cierre-v5 Seccion 4 -- "gate de equivalencia"): la
// respuesta publica NUNCA revela si la evaluacion existe, si el correo
// coincide, ni cual de los limites (por origen, aca; o por objetivo,
// dentro de la funcion SQL) fue el alcanzado. Evaluacion inexistente,
// correo no coincidente, limite por origen alcanzado, limite por
// objetivo alcanzado y exito real son CINCO casos, UNA sola forma de
// respuesta -- 200, { ok: true }, SIEMPRE. Esta ruta nunca devuelve 429
// para el limite de origen (a diferencia del resto del bloque publico,
// p.ej. /api/question-suggestions) precisamente porque un 429
// distinguible rompe esa uniformidad.
//
// Nunca se envia el correo en claro a la funcion SQL -- solo su hash
// (hashCorreoParaSolicitudDerechos, que DEBE coincidir byte-a-byte con la
// normalizacion que hace la propia funcion -- ver la cabecera de ese
// modulo). Body invalido (JSON malformado, campos faltantes/de tipo
// incorrecto) SI se distingue con 400 -- eso no es parte de la
// uniformidad de "5 casos": esos 5 casos son todos sobre un body
// bien formado que pretende ser una solicitud real.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { extraerHuellaOrigenCruda } from "@/infra/public/huellaOrigen";
import { hashHuellaOrigen, registrarIntento } from "@/infra/rateLimit/limiteTasa";
import { LIMITE_SOLICITUD_DERECHOS_ORIGEN } from "@/config/rf24";
import { hashCorreoParaSolicitudDerechos } from "@/infra/rf24/hashCorreo";
import { crearSolicitudDerechosSchema } from "./schema";

const MAX_BODY_BYTES = 10_000;

// Unica forma de respuesta de exito (ver cabecera) -- una funcion, no una
// constante module-level, porque un NextResponse ya construido no puede
// reutilizarse entre invocaciones (su body stream se consume una vez);
// las 2 ramas (limite de origen alcanzado / llamada real completada) la
// comparten llamando a esta misma funcion, nunca por casualidad.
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

  const parsed = crearSolicitudDerechosSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }
  const datos = parsed.data;

  const huellaHash = hashHuellaOrigen(extraerHuellaOrigenCruda(request.headers));
  try {
    const limite = await registrarIntento(
      huellaHash,
      "SOLICITUD_DERECHOS",
      LIMITE_SOLICITUD_DERECHOS_ORIGEN,
      new Date(),
      prisma,
    );
    if (!limite.permitido) {
      // Nunca 429 aca -- ver cabecera ("5 casos, 1 respuesta").
      return respuestaUniforme();
    }

    const correoHash = hashCorreoParaSolicitudDerechos(datos.correo);
    await prisma.$queryRaw`
      SELECT * FROM crear_solicitud_derechos(
        ${datos.evaluacionId}, ${correoHash}, ${datos.tipo}, ${datos.alcanceRetiro ?? null}, ${huellaHash}
      )
    `;
    // El resultado (creada/id) NUNCA se lee ni se usa para decidir la
    // respuesta -- ver cabecera. Se descarta a proposito.
    return respuestaUniforme();
  } catch (err) {
    Sentry.captureException(err);
    logError("api/public/derechos/solicitar POST", err);
    // Un error interno real (Postgres caido, etc.) SI se distingue --
    // no es uno de los 5 casos de negocio uniformes, es una falla de la
    // propia infraestructura, igual criterio que el resto del bloque
    // publico.
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
