// Logica pura (sin fetch, sin DOM) -- Incremento 6, PR9: decide que
// mostrar segun la respuesta de POST /api/research/datasets/[version]/
// export (PR6/PR7). Separada de SolicitarExportacionForm.tsx por el mismo
// motivo que interpretarRespuestaLogin.ts (src/app/plataforma/login/):
// es la parte de la UI que se puede probar sin renderizar nada.
//
// "mostrar claramente si fue creada o reutilizada" (alcance #4 de PR9):
// el body de la ruta NUNCA incluye un campo `creada` -- la UNICA señal es
// el codigo HTTP (202 = creada, 200 = reutilizada idempotente, ver
// comentario de cabecera de export/route.ts). Esta funcion es la unica
// que necesita saber eso.
export interface SolicitudExportacionResumen {
  readonly id: string;
  readonly estado: string;
  readonly formato: string;
}

export type ResultadoSolicitudInterpretado =
  | { readonly tipo: "creada"; readonly solicitud: SolicitudExportacionResumen }
  | { readonly tipo: "reutilizada"; readonly solicitud: SolicitudExportacionResumen }
  | { readonly tipo: "error"; readonly mensaje: string };

const MENSAJES_POR_MOTIVO: Record<string, string> = {
  DATASET_NO_DISPONIBLE: "Este dataset ya no está disponible.",
  IDEMPOTENCY_KEY_INVALIDA: "No se pudo enviar la solicitud. Recargá la página e intentá de nuevo.",
  IDEMPOTENCY_KEY_REUSED:
    "Ya enviaste otra solicitud distinta con esta misma clave. Recargá la página para intentar de nuevo.",
  SOLICITUD_EXPORTACION_ACTIVA: "Ya tenés una solicitud activa para este dataset. Esperá a que termine o cancelala.",
  CUERPO_INVALIDO: "El propósito es obligatorio (máximo 500 caracteres).",
  CUERPO_DEMASIADO_GRANDE: "El propósito es demasiado largo.",
  TIPO_CONTENIDO_INVALIDO: "No se pudo enviar la solicitud. Recargá la página e intentá de nuevo.",
  ORIGEN_NO_PERMITIDO: "No se pudo enviar la solicitud. Recargá la página e intentá de nuevo.",
  FALLO_REGISTRO_AUDITORIA: "No se pudo completar la operación en este momento. Intentá de nuevo en unos minutos.",
};

const MENSAJE_GENERICO = "No se pudo enviar la solicitud. Intentá de nuevo en unos minutos.";

export function interpretarRespuestaSolicitudExportacion(
  status: number,
  resultado: { ok?: boolean; error?: string; solicitud?: SolicitudExportacionResumen } | null,
): ResultadoSolicitudInterpretado {
  if (!resultado?.ok || !resultado.solicitud) {
    const motivo = resultado?.error;
    return { tipo: "error", mensaje: (motivo && MENSAJES_POR_MOTIVO[motivo]) || MENSAJE_GENERICO };
  }
  // 202 = creada (ver comentario de export/route.ts); cualquier otro 2xx
  // (siempre 200 en la practica) = repeticion idempotente reutilizada.
  return status === 202
    ? { tipo: "creada", solicitud: resultado.solicitud }
    : { tipo: "reutilizada", solicitud: resultado.solicitud };
}
