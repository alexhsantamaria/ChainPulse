// Infraestructura -- RF24 (derechos ARCO / Ley 29733), PR-B: despacho del
// correo de confirmacion (token) + los 3 lotes de mantenimiento
// (reconciliacion de workers muertos, expiracion, retencion/purga).
// Llamado desde /api/internal/jobs/run -- NO hay cola de pg-boss nueva
// para esto: "la propia fila es el estado de despacho" (v5 Seccion 6) --
// reclamar_solicitudes_derechos_para_envio() + el fencing
// (reclamoId/reclamadoHasta) YA son el mecanismo de cola.
//
// Contrato tras reclamar (addenda-2-cierre-v5 Seccion 1, "reutilizacion
// obligatoria, nunca migracion silenciosa de version"):
//   - tokenHash === null (nunca preparado): derivar con la version
//     ACTIVA (src/config/rf24.ts).
//   - tokenHash !== null (preparado en un intento previo): derivar con
//     la tokenKeyVersion YA ALMACENADA en la fila -- nunca la activa.
// En ambos casos, persistir (asignar_token_pendiente) ANTES de llamar a
// Resend (addenda-cierre-v5 Bloqueador 1) -- nunca al reves.
//
// Idempotencia del lado de Resend (addenda-2-cierre-v5 Seccion 2):
// idempotencyKey = "rf24-envio/" + solicitudId + "-v" + tokenKeyVersion
// -- estable en cada reintento de la MISMA fila mientras la version no
// cambie (nunca cambia silenciosamente, ver arriba), asi que el payload
// del correo (token determinista) es identico en cada reintento y nunca
// dispara invalid_idempotent_request. Un 409 concurrent_idempotent_
// requests se trata como "todavia no confirmado", nunca como fallo.
import type { PrismaClient } from "@prisma/client";
import * as Sentry from "@sentry/nextjs";
import { Resend } from "resend";
import { logError } from "@/infra/log";
import { obtenerVersionClaveActivaRf24 } from "@/config/rf24";
import { derivarToken, hashearToken, Rf24ClaveDerivacionError } from "./tokenDerivacion";

function obtenerClienteResend(): Resend {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("Falta RESEND_API_KEY en .env");
  }
  return new Resend(apiKey);
}

const REMITENTE = process.env.RESEND_FROM_EMAIL || "ChainPulse <onboarding@resend.dev>";

/**
 * Base publica de la aplicacion para construir el enlace de confirmacion.
 * Mismo par de variables que el resto del proyecto resuelve para la URL
 * canonica (AUTH_URL ?? NEXTAUTH_URL, ver .env.example) -- fallo
 * explicito si ninguna esta configurada: un job en segundo plano, sin
 * Request entrante del que derivar un origin, no tiene otra fuente
 * confiable, y enviar un enlace con una base adivinada (p.ej.
 * localhost) en produccion seria peor que no enviar nada.
 */
function obtenerUrlBaseAplicacion(): string {
  const base = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  if (!base) {
    throw new Error(
      "RF24: falta AUTH_URL/NEXTAUTH_URL -- no se puede construir el enlace de confirmacion sin una base publica configurada.",
    );
  }
  return base.replace(/\/+$/, "");
}

interface FilaReclamada {
  readonly id: string;
  readonly evaluacionExpresV2Id: string;
  readonly reclamoId: string;
  readonly tokenHash: string | null;
  readonly tokenKeyVersion: number | null;
  readonly intentosEnvio: number;
}

interface FilaAsignado {
  readonly asignado: boolean;
}

export interface ResultadoDespachoSolicitudesDerechos {
  readonly procesados: number;
  readonly enviados: number;
  readonly fallidos: number;
}

/**
 * Un ciclo de despacho: reclama hasta 10 filas pendientes de envio
 * (reclamar_solicitudes_derechos_para_envio, sin argumentos -- lote/lease/
 * maximo de intentos son literales fijos dentro de la funcion SQL, ver
 * "CONTROLES NO PARAMETRIZABLES" en la cabecera de la migracion de PR-A)
 * y, para cada una, prepara+envia el correo de confirmacion.
 */
export async function despacharSolicitudesDerechos(
  prisma: PrismaClient,
): Promise<ResultadoDespachoSolicitudesDerechos> {
  const filas: FilaReclamada[] = await prisma.$queryRaw`
    SELECT * FROM reclamar_solicitudes_derechos_para_envio()
  `;
  let enviados = 0;
  let fallidos = 0;

  for (const fila of filas) {
    try {
      const ok = await despacharUnaSolicitud(prisma, fila);
      if (ok) enviados += 1;
      else fallidos += 1;
    } catch (err) {
      // Un fallo inesperado procesando UNA fila (p.ej. Postgres caido a
      // mitad del lote) nunca debe tirar abajo el resto del lote -- cada
      // fila es independiente, mismo criterio que el resto de este job
      // (ver cada try/catch individual de jobs/run/route.ts).
      fallidos += 1;
      Sentry.captureException(err);
      logError(`infra/rf24/despachoSolicitudDerechos (fila ${fila.id})`, err);
    }
  }

  return { procesados: filas.length, enviados, fallidos };
}

/**
 * Procesa UNA fila ya reclamada. Devuelve true si el correo se envio (o
 * ya estaba confirmado por un reintento previo via el mismo
 * idempotencyKey), false si se registro como fallo (lease liberado,
 * reintentable en el proximo ciclo).
 */
async function despacharUnaSolicitud(prisma: PrismaClient, fila: FilaReclamada): Promise<boolean> {
  let version: number;
  let token: string;
  let tokenHash: string;
  try {
    version = fila.tokenKeyVersion ?? obtenerVersionClaveActivaRf24();
    token = derivarToken(fila.id, version);
    tokenHash = hashearToken(token);
  } catch (err) {
    if (!(err instanceof Rf24ClaveDerivacionError)) {
      // No es el caso operativo conocido -- se propaga al catch general
      // de despacharSolicitudesDerechos() para esta fila (mismo criterio
      // que cualquier otro fallo inesperado, nunca se oculta).
      throw err;
    }
    // Clave ausente/invalida/longitud incorrecta: error OPERATIVO
    // explicito, nunca un fallo de envio ordinario (tokenDerivacion.ts,
    // cabecera). La fila ya consumio un intento al reclamarse
    // (intentosEnvio se incrementa dentro de la propia
    // reclamar_solicitudes_derechos_para_envio, sin forma de evitarlo
    // desde aca) -- lo unico que este modulo puede controlar es liberar
    // el arriendo de inmediato (en vez de esperar los 2 minutos de
    // lease) para que, una vez corregida la clave, el PROXIMO ciclo la
    // reclame y reintente sin esperar, y dejar un rastro ruidoso y
    // distinguible en vez de mezclarlo con un fallo de Resend cualquiera.
    Sentry.captureException(err, { tags: { rf24_error: "clave_derivacion" } });
    logError(`infra/rf24/despachoSolicitudDerechos (fila ${fila.id}, clave de derivacion)`, err);
    await registrarFalloEnvio(prisma, fila.id, fila.reclamoId);
    return false;
  }

  const asignadas: FilaAsignado[] = await prisma.$queryRaw`
    SELECT * FROM asignar_token_pendiente(${fila.id}, ${fila.reclamoId}, ${tokenHash}, ${version})
  `;
  if (!asignadas[0]?.asignado) {
    // Arriendo perdido (otro worker ya reclamo esta fila) o un token
    // DISTINTO ya quedo persistido (no deberia pasar salvo una condicion
    // de carrera ya resuelta por el fencing) -- nunca enviar un correo
    // con un token que la base no respalda. No es un fallo de envio
    // (nunca se intento enviar nada): no se llama a
    // registrar_fallo_envio_solicitud_derechos, se deja para el proximo
    // reclamo.
    return false;
  }

  // El correo destino NUNCA se duplica en SolicitudDerechos (v5 Seccion 3,
  // "nunca una segunda copia del correo") -- se LEE, en el momento del
  // envio, de la UNICA fuente real (evaluaciones_expres_v2.correo), nunca
  // se persiste en ningun otro lado. Si ya es null (ELIMINACION_CONTACTO
  // ya proceso esta misma evaluacion por otra via, p.ej. soporte, entre
  // el reclamo y este punto) no hay a quien enviarle -- se trata como un
  // fallo de envio ordinario (libera el arriendo; la fila terminara
  // CANCELADA por reconciliacion tras agotar los 5 intentos, nunca se
  // queda huerfana).
  const evaluacion = await prisma.evaluacionExpresV2.findUnique({
    where: { id: fila.evaluacionExpresV2Id },
    select: { correo: true },
  });
  if (!evaluacion?.correo) {
    await registrarFalloEnvio(prisma, fila.id, fila.reclamoId);
    return false;
  }

  const urlBase = obtenerUrlBaseAplicacion();
  const enlace = `${urlBase}/derechos/confirmar#token=${encodeURIComponent(token)}`;
  const idempotencyKey = `rf24-envio/${fila.id}-v${version}`;

  try {
    const cliente = obtenerClienteResend();
    const { error } = await cliente.emails.send(
      {
        from: REMITENTE,
        to: evaluacion.correo,
        subject: "Confirma tu solicitud en ChainPulse",
        html: `
          <p>Recibimos una solicitud sobre tu evaluación en ChainPulse.</p>
          <p><a href="${enlace}">Confirmar solicitud</a></p>
          <p>Este enlace vence en 24 horas. Si no hiciste esta solicitud, podés ignorar este correo.</p>
        `,
      },
      { idempotencyKey },
    );
    // IMPORTANTE -- mismo criterio que resend.ts (bug real de Alex,
    // 2026-09-24): el SDK de Resend NUNCA lanza en un fallo de la API,
    // siempre devuelve { data, error }. Revisar `error` explicitamente
    // es obligatorio -- nunca tragarselo en silencio.
    if (error) {
      // 409 concurrent_idempotent_requests: otra invocacion con la MISMA
      // idempotencyKey esta en vuelo (addenda-2-cierre-v5 Seccion 2) --
      // se trata como "todavia no confirmado", nunca como fallo real.
      if (error.name === "concurrent_idempotent_requests") {
        return false;
      }
      throw new Error(`Resend despacharUnaSolicitud: ${error.message}`);
    }
  } catch (err) {
    Sentry.captureException(err);
    logError(`infra/rf24/despachoSolicitudDerechos (fila ${fila.id}, envio)`, err);
    await registrarFalloEnvio(prisma, fila.id, fila.reclamoId);
    return false;
  }

  await prisma.$queryRaw`SELECT * FROM confirmar_envio_token(${fila.id}, ${fila.reclamoId})`;
  return true;
}

async function registrarFalloEnvio(prisma: PrismaClient, solicitudId: string, reclamoId: string): Promise<void> {
  await prisma.$queryRaw`
    SELECT * FROM registrar_fallo_envio_solicitud_derechos(${solicitudId}, ${reclamoId})
  `;
}

export interface ResultadoReconciliacionSolicitudesDerechos {
  readonly canceladas: number;
}

/** Sweep de workers muertos -- SIN fencing, a proposito (ver cabecera de la funcion SQL). */
export async function reconciliarSolicitudesDerechosAgotadas(
  prisma: PrismaClient,
): Promise<ResultadoReconciliacionSolicitudesDerechos> {
  const filas: { canceladas: number }[] = await prisma.$queryRaw`
    SELECT reconciliar_solicitudes_derechos_agotadas() AS canceladas
  `;
  return { canceladas: filas[0]?.canceladas ?? 0 };
}

export interface ResultadoExpiracionSolicitudesDerechos {
  readonly expiradasConToken: number;
  readonly expiradasSinToken: number;
}

export async function expirarSolicitudesDerechosVencidas(
  prisma: PrismaClient,
): Promise<ResultadoExpiracionSolicitudesDerechos> {
  const filas: { expiradas_con_token: number; expiradas_sin_token: number }[] = await prisma.$queryRaw`
    SELECT * FROM expirar_solicitudes_derechos_vencidas()
  `;
  return {
    expiradasConToken: filas[0]?.expiradas_con_token ?? 0,
    expiradasSinToken: filas[0]?.expiradas_sin_token ?? 0,
  };
}

export interface ResultadoPurgaSolicitudesDerechos {
  readonly secretosPurgados: number;
  readonly filasEliminadas: number;
  readonly intentosDescartadosPurgados: number;
}

export async function purgarSolicitudesDerechosSegunRetencion(
  prisma: PrismaClient,
): Promise<ResultadoPurgaSolicitudesDerechos> {
  const filas: { secretos_purgados: number; filas_eliminadas: number; intentos_descartados_purgados: number }[] =
    await prisma.$queryRaw`SELECT * FROM purgar_solicitudes_derechos_segun_retencion()`;
  return {
    secretosPurgados: filas[0]?.secretos_purgados ?? 0,
    filasEliminadas: filas[0]?.filas_eliminadas ?? 0,
    intentosDescartadosPurgados: filas[0]?.intentos_descartados_purgados ?? 0,
  };
}
