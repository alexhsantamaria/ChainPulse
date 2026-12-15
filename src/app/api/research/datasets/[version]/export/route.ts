// Ruta API -- Incremento 6 (Investigacion), PR6: SOLICITUD PERSISTENTE de
// exportacion de un DatasetVersion para el actor INVESTIGADOR, usando
// SolicitudExportacionInvestigador (PR5b) via solicitarExportacion
// Investigador() (src/infra/investigacion/solicitudExportacion.ts).
//
// No genera archivo, no crea URL firmada, no llama a R2. El estado
// creado es SIEMPRE PENDIENTE. 202 significa "solicitud registrada",
// nunca "archivo listo".
//
// CORRECCION (ronda de revision -- limite real de transaccion de
// Postgres): solicitarExportacionInvestigador() puede LANZAR dos errores
// de dominio especificos que esta ruta debe reconocer FUERA de
// prisma.$transaction(...):
//
// (1) FalloRegistroAuditoriaError (accesoInvestigador.ts) -- el INSERT de
//     auditoria fallo dentro de la transaccion; se traduce a 503
//     FALLO_REGISTRO_AUDITORIA.
// (2) ReintentarSolicitudExportacionError (solicitudExportacion.ts) -- el
//     INSERT de la solicitud choco con una restriccion unica (P2002); la
//     transaccion que lo produjo ya hizo ROLLBACK completo (no se puede
//     releer con ese mismo `tx`, ver cabecera de solicitudExportacion.ts).
//     Esta ruta abre una transaccion NUEVA y reintenta la operacion
//     completa EXACTAMENTE UNA VEZ -- para ese segundo intento, la fila
//     que gano la carrera ya esta comiteada, asi que los chequeos
//     iniciales (idempotencia, luego "activa existente") la resuelven
//     deterministicamente. NUNCA hay un tercer intento: cualquier error
//     del segundo intento (incluido otro P2002, teoricamente posible con
//     3+ peticiones concurrentes) se trata como fallo inesperado (500) o,
//     si es FalloRegistroAuditoriaError, como 503 -- nunca un bucle.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { fromPrisma } from "pg-boss";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import { validarSolicitudEscrituraPlataforma } from "@/infra/auth/seguridadPlataforma";
import { solicitudExportacionSchema } from "@/domain/investigacion/solicitudExportacion";
import { validarClaveIdempotencia } from "@/domain/investigacion/idempotencia";
import { FalloRegistroAuditoriaError } from "@/infra/investigacion/accesoInvestigador";
import {
  solicitarExportacionInvestigador,
  ReintentarSolicitudExportacionError,
  type ResultadoSolicitudExportacion,
} from "@/infra/investigacion/solicitudExportacion";
import { obtenerBoss } from "@/infra/jobs/pgBoss";
import { encolarGeneracionExportacion } from "@/infra/investigacion/exportacionDatasetJob";

const versionParamSchema = z.coerce.number().int().positive();

const MAX_BODY_BYTES = 10_000;

const RESPUESTA_FALLO_AUDITORIA = () =>
  NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });

export async function POST(request: Request, context: { params: Promise<{ version: string }> }) {
  const rechazoOrigen = validarSolicitudEscrituraPlataforma(request);
  if (rechazoOrigen) return rechazoOrigen;

  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) {
    return NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });
  }

  const validacionClave = validarClaveIdempotencia(request.headers.get("idempotency-key"));
  if (!validacionClave.valida) {
    return NextResponse.json({ ok: false, error: "IDEMPOTENCY_KEY_INVALIDA" }, { status: 400 });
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

  const parametrosSolicitud = {
    usuarioPlataformaId: sesion.sesion.usuarioId,
    numeroSolicitado: parsedVersion.data,
    formato: parsedBody.data.formato,
    proposito: parsedBody.data.proposito,
    claveIdempotencia: validacionClave.clave,
    // I6-21 -- opcional; solicitudExportacionSchema ya valido la forma
    // (dimensiones reconocidas, fechas calendario validas, desde<=hasta).
    filtros: parsedBody.data.filtros,
  };

  // PR7 (Objetivo 4 -- encolado atomico): el job de generacion se encola
  // con el adaptador OFICIAL fromPrisma(tx) de pg-boss DENTRO de la MISMA
  // transaccion que crea/reutiliza la solicitud -- si el encolado falla
  // por cualquier motivo, Postgres revierte TODO (nunca queda una
  // solicitud PENDIENTE sin su job). Se encola exactamente cuando el
  // resultado queda en estado PENDIENTE -- tanto si esta invocacion la
  // creo (creada=true, SIEMPRE nace PENDIENTE) como si una repeticion
  // idempotente (creada=false, misma clave de idempotencia) devolvio una
  // solicitud que TODAVIA esta PENDIENTE: `singletonKey=solicitudId`
  // (encolarGeneracionExportacion) garantiza que esa repeticion nunca
  // duplique el job, solo asegura que exista. Si la repeticion idempotente
  // devuelve una solicitud en cualquier otro estado (PROCESANDO ya
  // reclamada, o un estado terminal) nunca se vuelve a encolar.
  const boss = await obtenerBoss();

  const ejecutarIntento = () =>
    prisma.$transaction(async (tx: unknown) => {
      const resultado = await solicitarExportacionInvestigador(tx, parametrosSolicitud);
      if (resultado.ok && resultado.solicitud.estado === "PENDIENTE") {
        await encolarGeneracionExportacion(
          boss,
          { solicitudId: resultado.solicitud.id },
          { db: fromPrisma(tx as Parameters<typeof fromPrisma>[0]) },
        );
      }
      return resultado;
    });

  try {
    let resultado: ResultadoSolicitudExportacion;

    try {
      resultado = await ejecutarIntento();
    } catch (primerError) {
      if (primerError instanceof FalloRegistroAuditoriaError) {
        return RESPUESTA_FALLO_AUDITORIA();
      }
      if (!(primerError instanceof ReintentarSolicitudExportacionError)) {
        throw primerError;
      }
      // Reintento UNICO en una transaccion nueva -- ver cabecera del
      // archivo. Cualquier error de ESTE segundo intento (incluida otra
      // ReintentarSolicitudExportacionError) se propaga tal cual: nunca
      // hay un tercer intento.
      try {
        resultado = await ejecutarIntento();
      } catch (segundoError) {
        if (segundoError instanceof FalloRegistroAuditoriaError) {
          return RESPUESTA_FALLO_AUDITORIA();
        }
        throw segundoError;
      }
    }

    if (!resultado.ok) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Respuesta cerrada: id publico, estado, formato y createdAt --
    // NUNCA objetoStorageKey, manifiesto, error interno, secretos ni URL.
    return NextResponse.json(
      {
        ok: true,
        solicitud: {
          id: resultado.solicitud.id,
          estado: resultado.solicitud.estado,
          formato: resultado.solicitud.formato,
          createdAt: resultado.solicitud.createdAt,
        },
      },
      { status: resultado.creada ? 202 : 200 },
    );
  } catch (err) {
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/export POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
