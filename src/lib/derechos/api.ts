// Infraestructura de cliente -- envoltorio tipado sobre los 2 endpoints
// publicos de RF24 (derechos ARCO / Ley 29733): src/app/api/public/
// derechos/solicitar y .../confirmar. Mismo patron de resultado
// discriminado por "ok" que src/lib/evaluacionExpres/api.ts, pero con una
// diferencia deliberada: ambos endpoints SIEMPRE responden 200 {ok:true}
// salvo un error de infraestructura genuino (cuerpo invalido, demasiado
// grande, o fallo interno) -- NUNCA distinguen "coincidio"/"no
// coincidio"/"limite de tasa excedido" (chainpulse/diseno-v5-final-
// consolidado-paquete-rf24-derechos-retiro-2026-10-21.md Seccion 15,
// [Decision 0.3]: anti-enumeracion). Un "ok:true" de vuelta de este
// modulo NUNCA debe interpretarse, en ningun componente, como "se
// encontro una coincidencia real" -- solo como "la solicitud se recibio
// sin errores".
import { TIPOS_SOLICITUD_DERECHOS, ALCANCES_RETIRO } from "@/app/api/public/derechos/solicitar/schema";

export type TipoSolicitudDerechos = (typeof TIPOS_SOLICITUD_DERECHOS)[number];
export type AlcanceRetiroDerechos = (typeof ALCANCES_RETIRO)[number];

export interface DatosSolicitudDerechos {
  evaluacionId: string;
  correo: string;
  tipo: TipoSolicitudDerechos;
  alcanceRetiro?: AlcanceRetiroDerechos;
}

export type ResultadoDerechos = { ok: true } | { ok: false; error: string; status: number };

const encabezadosJson = { "Content-Type": "application/json" };

async function pedir(input: string, init: RequestInit): Promise<ResultadoDerechos> {
  let respuesta: Response;
  try {
    respuesta = await fetch(input, init);
  } catch {
    return { ok: false, error: "SIN_CONEXION", status: 0 };
  }
  if (!respuesta.ok) {
    const cuerpo: unknown = await respuesta.json().catch(() => null);
    const error =
      cuerpo && typeof cuerpo === "object" && typeof (cuerpo as { error?: unknown }).error === "string"
        ? (cuerpo as { error: string }).error
        : "ERROR_INTERNO";
    return { ok: false, error, status: respuesta.status };
  }
  return { ok: true };
}

export function solicitarDerechos(datos: DatosSolicitudDerechos): Promise<ResultadoDerechos> {
  return pedir("/api/public/derechos/solicitar", {
    method: "POST",
    headers: encabezadosJson,
    body: JSON.stringify(datos),
  });
}

export function confirmarDerechos(token: string): Promise<ResultadoDerechos> {
  return pedir("/api/public/derechos/confirmar", {
    method: "POST",
    headers: encabezadosJson,
    body: JSON.stringify({ token }),
  });
}

// -- Canal SOLICITUD_SOPORTE (PR-D, UI admin) --------------------------
//
// A diferencia de solicitarDerechos()/confirmarDerechos() de arriba,
// esta funcion SI expone el resultado real ("procesada": true/false) --
// no aplica la regla anti-enumeracion de la Seccion 15 porque es un
// canal autenticado e interno (solo ADMINISTRADOR con MFA, via
// requireAdminConMfa() en la ruta), no el embudo publico anonimo. Ver
// src/app/api/admin/derechos/procesar-manual/route.ts.
export type ResultadoResolverSolicitud =
  | { ok: true; procesada: boolean }
  | { ok: false; error: string; status: number };

export async function resolverSolicitudSoporte(solicitudId: string): Promise<ResultadoResolverSolicitud> {
  let respuesta: Response;
  try {
    respuesta = await fetch("/api/admin/derechos/procesar-manual", {
      method: "POST",
      headers: encabezadosJson,
      body: JSON.stringify({ solicitudId }),
    });
  } catch {
    return { ok: false, error: "SIN_CONEXION", status: 0 };
  }
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const error =
      cuerpo && typeof cuerpo === "object" && typeof (cuerpo as { error?: unknown }).error === "string"
        ? (cuerpo as { error: string }).error
        : "ERROR_INTERNO";
    return { ok: false, error, status: respuesta.status };
  }
  const procesada =
    cuerpo && typeof cuerpo === "object" && typeof (cuerpo as { procesada?: unknown }).procesada === "boolean"
      ? (cuerpo as { procesada: boolean }).procesada
      : false;
  return { ok: true, procesada };
}
