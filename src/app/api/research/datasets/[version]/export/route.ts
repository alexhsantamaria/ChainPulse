// Ruta API -- Incremento 6 (Investigacion), PR5: SOLICITUD de exportacion
// de un DatasetVersion para el actor INVESTIGADOR.
//
// ALCANCE DELIBERADAMENTE LIMITADO (instruccion explicita de Alex, PR5,
// corregida en una segunda ronda): esta ruta valida sesion+rol, origen,
// body (../../../../../domain/investigacion/solicitudExportacion.ts) y
// confirma que el dataset es elegible (PUBLICADO) -- pero mientras no
// exista un modelo Prisma persistente/idempotente para el ESTADO de una
// solicitud de exportacion (confirmado por auditoria antes de PR5 -- ver
// el comentario de cabecera de solicitudExportacion.ts), esta ruta NUNCA
// responde 202/200 ni afirma que la solicitud fue aceptada, encolada o
// persistida. Un dataset elegible para EXPORTACION siempre responde
// 501 Not Implemented con un cuerpo cerrado y estable
// ({ok:false, error:"EXPORTACION_NO_DISPONIBLE"}) -- autorizarAcceso-
// DatasetInvestigador() (PR4/PR5) nunca devuelve `autorizado:true` para
// accion=ACCION_SOLICITAR_EXPORTACION (ver su propio comentario de
// cabecera), asi que esta ruta jamas construye una respuesta de exito a
// partir de esa rama; se deja un `if` defensivo mas abajo que, aun en
// ese caso logicamente inalcanzable, sigue respondiendo 501 y nunca
// 200/202. NO crea jobs, NO guarda estado en memoria, NO genera URLs
// firmadas, NO llama a R2. Se deja constancia de CADA intento (exito o
// rechazo, incluido NO_DISPONIBLE) en BitacoraAccesoInvestigador
// (accion=SOLICITAR_EXPORTACION, misma funcion fail-closed que el GET de
// ../route.ts) -- nunca con el "proposito" completo ni otro contenido
// del body (registrarIntento(), en accesoInvestigador.ts, nunca recibio
// esos campos para empezar).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { autorizarAccesoDatasetInvestigador, ACCION_SOLICITAR_EXPORTACION } from "@/infra/investigacion/accesoInvestigador";
import { solicitudExportacionSchema } from "@/domain/investigacion/solicitudExportacion";

const versionParamSchema = z.coerce.number().int().positive();

const MAX_BODY_BYTES = 10_000;

export async function POST(request: Request, context: { params: Promise<{ version: string }> }) {
  // El investigador llega con la MISMA cookie de sesion de plataforma
  // que Curador/Administrador -- misma proteccion de origen/content-type
  // que el resto de rutas de escritura de /plataforma (ninguna fuente de
  // verdad nueva para esto).
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  // Capa 1: sesion + rol.
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) {
    return NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });
  }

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
  const parsedBody = solicitudExportacionSchema.safeParse(json);
  if (!parsedBody.success) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  try {
    // Capa 2: elegibilidad del dataset + bitacora -- MISMA funcion que el
    // GET, con `accion` distinto para que la bitacora distinga "consulto
    // el dataset" de "solicito exportarlo" sin duplicar la logica de
    // autorizacion/auditoria/fail-closed.
    const resultado = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.sesion.usuarioId, parsedVersion.data, ACCION_SOLICITAR_EXPORTACION),
    );

    if (!resultado.autorizado) {
      // Cubre, con el MISMO patron fail-closed que el GET: dataset no
      // disponible (404), fallo de bitacora (503) y, el caso nuevo de
      // esta correccion, dataset elegible pero funcionalidad de
      // exportacion no disponible (501, motivo="EXPORTACION_NO_DISPONIBLE").
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Defensivo, logicamente inalcanzable hoy: autorizarAccesoDataset-
    // Investigador() nunca devuelve autorizado:true para
    // accion=ACCION_SOLICITAR_EXPORTACION (ver su cabecera). Si eso
    // cambiara sin que esta ruta se actualizara, preferimos fallar aca --
    // NUNCA construir una respuesta 200/202 de exito por accidente.
    return NextResponse.json({ ok: false, error: "EXPORTACION_NO_DISPONIBLE" }, { status: 501 });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/export POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
