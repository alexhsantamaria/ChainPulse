// Logica pura (sin fetch, sin DOM) -- Incremento 6, PR9: interpreta las
// respuestas de GET /api/research/exports/[id] (consulta de estado),
// POST .../cancel (cancelacion) y GET .../download (descarga firmada).
// Mismo motivo de separacion que interpretarRespuestaLogin.ts
// (src/app/plataforma/login/): la parte de la UI que se puede probar sin
// renderizar nada.
export interface SolicitudEstadoResumen {
  readonly id: string;
  readonly estado: string;
  readonly formato: string;
}

export type ResultadoConsultaInterpretado =
  | { readonly tipo: "ok"; readonly solicitud: SolicitudEstadoResumen }
  | { readonly tipo: "error"; readonly mensaje: string };

const MENSAJE_SERVICIO_NO_DISPONIBLE = "No se pudo completar la operación en este momento. Intentá de nuevo en unos minutos.";
const MENSAJE_RED = "No se pudo conectar. Revisá tu conexión e intentá de nuevo.";

/** GET /api/research/exports/[id] -- "Actualizar estado" (alcance #5). */
export function interpretarRespuestaConsultaSolicitud(
  status: number,
  resultado: { ok?: boolean; error?: string; solicitud?: SolicitudEstadoResumen } | null,
): ResultadoConsultaInterpretado {
  if (!resultado?.ok || !resultado.solicitud) {
    if (status === 404) return { tipo: "error", mensaje: "Esta solicitud ya no está disponible." };
    return { tipo: "error", mensaje: MENSAJE_SERVICIO_NO_DISPONIBLE };
  }
  return { tipo: "ok", solicitud: resultado.solicitud };
}

/** POST /api/research/exports/[id]/cancel (alcance #6) -- "solo activas
 * segun el contrato actual": el propio backend rechaza con 409
 * SOLICITUD_ESTADO_TERMINAL si ya no es cancelable; esta funcion solo
 * traduce esa respuesta, nunca decide por su cuenta si debia intentarse
 * (eso lo decide la UI mostrando el boton solo para PENDIENTE/PROCESANDO). */
export function interpretarRespuestaCancelacion(
  status: number,
  resultado: { ok?: boolean; error?: string; solicitud?: SolicitudEstadoResumen } | null,
): ResultadoConsultaInterpretado {
  if (!resultado?.ok || !resultado.solicitud) {
    if (resultado?.error === "SOLICITUD_ESTADO_TERMINAL") {
      return { tipo: "error", mensaje: "Esta solicitud ya no se puede cancelar (cambió de estado)." };
    }
    if (status === 404) return { tipo: "error", mensaje: "Esta solicitud ya no está disponible." };
    return { tipo: "error", mensaje: MENSAJE_SERVICIO_NO_DISPONIBLE };
  }
  return { tipo: "ok", solicitud: resultado.solicitud };
}

export type ResultadoDescargaInterpretado =
  | { readonly tipo: "descargar"; readonly url: string }
  | { readonly tipo: "error"; readonly mensaje: string };

/** GET /api/research/exports/[id]/download (alcance #7). "Tratar 404 como
 * archivo no disponible o expirado" y "tratar 503 como indisponibilidad
 * temporal" -- instruccion textual de PR9, aplicada tal cual. Nunca
 * expone objetoStorageKey, manifiestos ni el codigo de error crudo. */
export function interpretarRespuestaDescarga(
  status: number,
  resultado: { ok?: boolean; descarga?: { url?: string } } | null,
): ResultadoDescargaInterpretado {
  if (status === 404) {
    return { tipo: "error", mensaje: "El archivo no está disponible o ya expiró." };
  }
  if (status === 503) {
    return { tipo: "error", mensaje: "Descarga no disponible temporalmente. Intentá de nuevo en unos minutos." };
  }
  if (!resultado?.ok || typeof resultado.descarga?.url !== "string" || resultado.descarga.url.length === 0) {
    return { tipo: "error", mensaje: MENSAJE_SERVICIO_NO_DISPONIBLE };
  }
  return { tipo: "descargar", url: resultado.descarga.url };
}

export const MENSAJE_FALLO_RED = MENSAJE_RED;
