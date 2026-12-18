// Configuracion -- RF24 (derechos ARCO / Ley 29733), PR-B. Unico lugar
// del repo donde viven estos valores -- v5 Seccion 15: "los tres
// umbrales (y la ventana) se leen desde un modulo de configuracion
// (src/config/rf24.ts, nuevo) respaldado por variables de entorno con
// valores por defecto iguales a los confirmados... nunca hardcodeados
// dentro de la ruta o la funcion SQL como literal sin nombre".
//
// IMPORTANTE -- estos DOS limites (por origen, app-side, via
// registrarIntento()) son independientes del limite de 3/24h por
// evaluacion y de la expiracion de 24h, que SI estan hardcodeados
// (literales, no parametros) dentro de las funciones SQL de PR-A
// (crear_solicitud_derechos) a proposito -- ver "CONTROLES NO
// PARAMETRIZABLES" en la cabecera de
// prisma/migrations/20261022100000_rf24_funciones_controladas/
// migration.sql. Cambiar esos dos requiere una migracion nueva, nunca
// una variable de entorno; este modulo NUNCA los repite ni los expone,
// para no sugerir que son configurables desde aca.
function leerEnteroEntorno(nombreVariable: string, porDefecto: number): number {
  const crudo = process.env[nombreVariable];
  if (crudo === undefined || crudo === "") return porDefecto;
  const valor = Number.parseInt(crudo, 10);
  if (!Number.isInteger(valor) || valor <= 0) {
    throw new Error(
      `RF24: ${nombreVariable} debe ser un entero positivo si se define (valor recibido: "${crudo}").`,
    );
  }
  return valor;
}

/** Limite por origen (huella), ruta /api/public/derechos/solicitar -- v5 Seccion 15. */
export const LIMITE_SOLICITUD_DERECHOS_ORIGEN = leerEnteroEntorno("RF24_LIMITE_SOLICITUD_ORIGEN_POR_HORA", 10);

/** Limite por origen (huella), ruta /api/public/derechos/confirmar -- v5 Seccion 15. */
export const LIMITE_CONFIRMAR_DERECHOS_ORIGEN = leerEnteroEntorno("RF24_LIMITE_CONFIRMAR_ORIGEN_POR_HORA", 20);

/**
 * Version ACTIVA de la clave de derivacion de token
 * (RF24_TOKEN_DERIVE_KEY_V{n}) -- la que se usa para derivar un token
 * NUEVO (fila con tokenHash IS NULL todavia). Una fila ya preparada
 * SIEMPRE usa su propia tokenKeyVersion almacenada, nunca esta
 * (addenda-2-cierre-v5 Seccion 3, "Version activa") -- el despachador
 * (despachoSolicitudDerechos.ts) es el UNICO lugar que debe leer esta
 * constante para ese caso puntual.
 */
export function obtenerVersionClaveActivaRf24(): number {
  return leerEnteroEntorno("RF24_TOKEN_KEY_VERSION_ACTIVA", 1);
}

/**
 * Gate adicional explicito del canal SOLICITUD_SOPORTE (PR-D, v5 Seccion
 * 14): "no se habilita en produccion hasta que exista, por escrito y
 * aprobado por Alex, el procedimiento operativo de verificacion de
 * identidad del solicitante". Por defecto DESHABILITADO (fail-closed) --
 * se activa unicamente con RF24_CANAL_SOPORTE_HABILITADO="true" una vez
 * ese procedimiento exista y Alex decida activarlo. La ruta
 * /api/admin/derechos/procesar-manual (unico lugar que llama esto) nunca
 * asume que pasar las comprobaciones de sesion+rol+MFA es suficiente
 * para operar el canal -- este gate es independiente y adicional.
 */
export function canalSoporteHabilitado(): boolean {
  return process.env.RF24_CANAL_SOPORTE_HABILITADO === "true";
}
