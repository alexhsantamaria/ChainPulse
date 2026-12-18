// Infraestructura -- contenido y gate de publicacion de la Politica de
// Privacidad (RF24 PR-D, RNF8; chainpulse/politica-privacidad-chainpulse.md
// es el borrador fuente -- este modulo es su traduccion a codigo).
//
// Regla dura de todo el proyecto (v5/v2 Seccion 3.1, PR-D "condicion de
// parada"): si el contenido de la politica requiere datos legales que
// Alex no ha proporcionado, NO se inventa un placeholder ni se publica
// texto de relleno -- se detiene y se pregunta. Este modulo materializa
// esa regla en codigo, en vez de dejarla como una convencion que alguien
// podria olvidar: los 5 datos legales que todavia dependen de Alex
// (razon social, RUC, domicilio legal, correo de contacto de
// privacidad, estado de inscripcion ante la ANPD) viven en
// DATOS_LEGALES_PENDIENTES con valor `null` hasta que el reemplace cada
// uno por el dato real, y la pagina publica (src/app/politica-privacidad/
// page.tsx) SOLO renderiza el texto legal cuando los 5 estan completos
// (fail-closed, mismo patron que canalSoporteHabilitado() en
// src/config/rf24.ts) -- antes de eso, muestra un aviso neutro de "en
// preparacion", nunca el texto con huecos ni un dato inventado.
//
// Las dos finalidades y el regimen de conservacion/anonimizacion de este
// texto (Seccion 5) deben coincidir siempre con la logica real
// implementada en src/infra/public/retencion.ts y con el gate de RF24
// sobre ELIMINACION_CONTACTO (chainpulse/diseno-v2-paquete-rf24-derechos-
// retiro-2026-10-21.md Seccion 8) -- si esa logica cambia, esta Seccion 5
// cambia con ella en el mismo PR, nunca despues.

export const POLITICA_PRIVACIDAD_VERSION_BORRADOR = "1.0-borrador-2026-09-16";

/**
 * Los 5 datos legales que solo Alex puede llenar (nunca Claude): cada
 * uno queda en `null` hasta que se reemplace por el dato real y
 * aprobado. No es un `string` con un placeholder de texto -- es `null`
 * a proposito, para que sea imposible olvidar reemplazarlo sin que
 * `datosLegalesCompletos()` lo note.
 */
export const DATOS_LEGALES_PENDIENTES: {
  razonSocial: string | null;
  ruc: string | null;
  domicilioLegal: string | null;
  correoContactoPrivacidad: string | null;
  /** Texto libre corto, ej. "Inscrito el 2027-02-10, numero RNPDP-..." o "En tramite desde 2027-01-15". */
  estadoInscripcionAnpd: string | null;
} = {
  razonSocial: null,
  ruc: null,
  domicilioLegal: null,
  correoContactoPrivacidad: null,
  estadoInscripcionAnpd: null,
};

export type DatosLegalesCompletos = {
  razonSocial: string;
  ruc: string;
  domicilioLegal: string;
  correoContactoPrivacidad: string;
  estadoInscripcionAnpd: string;
};

/**
 * `null` si falta cualquiera de los 5 datos legales -- la pagina publica
 * debe tratar eso como "no publicable todavia", nunca completar el
 * hueco con un valor de relleno. Devuelve los datos ya tipados como
 * `string` (no `| null`) solo cuando los 5 estan presentes, para que el
 * renderizado no necesite aserciones de no-nulidad.
 */
export function datosLegalesCompletos(): DatosLegalesCompletos | null {
  const { razonSocial, ruc, domicilioLegal, correoContactoPrivacidad, estadoInscripcionAnpd } =
    DATOS_LEGALES_PENDIENTES;
  if (!razonSocial || !ruc || !domicilioLegal || !correoContactoPrivacidad || !estadoInscripcionAnpd) {
    return null;
  }
  return { razonSocial, ruc, domicilioLegal, correoContactoPrivacidad, estadoInscripcionAnpd };
}

/** Fail-closed: true solo cuando hay datos legales completos para publicar. */
export function politicaPrivacidadListaParaPublicar(): boolean {
  return datosLegalesCompletos() !== null;
}
