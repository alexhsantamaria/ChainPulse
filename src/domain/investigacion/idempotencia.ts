// Dominio -- Incremento 6 (Investigacion), PR6: validacion del header
// `Idempotency-Key` para POST /api/research/datasets/[version]/export.
//
// Reglas (instruccion textual de Alex, PR6): header obligatorio;
// normalizar con trim; longitud maxima razonable (128 caracteres);
// rechazar vacio, caracteres de control o formato invalido; la clave se
// guarda TAL CUAL normalizada -- nunca se deriva de secretos, nunca se
// hashea, nunca se reescribe.
//
// El formato aceptado es deliberadamente permisivo pero seguro: solo
// ASCII imprimible sin espacios (letras, digitos, guion, guion bajo,
// punto, dos puntos) -- cubre UUIDs y tokens generados por el cliente
// sin abrir la puerta a espacios, saltos de linea ni caracteres que
// compliquen el logging o headers de respuesta futuros.
export const LONGITUD_MAXIMA_CLAVE_IDEMPOTENCIA = 128;

const CLAVE_IDEMPOTENCIA_FORMATO_VALIDO = /^[A-Za-z0-9._:-]+$/;

export type ResultadoValidacionClaveIdempotencia = { readonly valida: true; readonly clave: string } | { readonly valida: false };

export function validarClaveIdempotencia(valorCrudo: string | null): ResultadoValidacionClaveIdempotencia {
  if (valorCrudo === null) {
    // Header ausente -- "obligatorio" segun el contrato de PR6.
    return { valida: false };
  }

  const clave = valorCrudo.trim();

  if (clave.length === 0 || clave.length > LONGITUD_MAXIMA_CLAVE_IDEMPOTENCIA) {
    return { valida: false };
  }

  // Deliberado: se detectan caracteres de control para RECHAZARLOS
  // explicitamente, nunca para aceptarlos ni para construir nada con
  // ellos.
  if (/[\x00-\x1f\x7f]/.test(clave)) {
    return { valida: false };
  }

  if (!CLAVE_IDEMPOTENCIA_FORMATO_VALIDO.test(clave)) {
    return { valida: false };
  }

  return { valida: true, clave };
}
