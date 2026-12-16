// I6-25 (Notas, casos negativos y citas anonimizadas) -- capa 2 del plan
// de construccion (chainpulse/diseno-i6-24-i6-25-citas-cualitativas-
// 2026-12-16.md, en el Proyecto). Dominio PURO: sin Prisma, sin Next, sin
// I/O. Primera pasada de redaccion automatica de un texto libre antes de
// que un curador lo revise -- NUNCA la garantia final (ver comentario de
// diseno en prisma/schema.prisma, modelo CitaCualitativa): "el redactor
// automatico es una ayuda, nunca la garantia final -- la garantia es el
// humano". El curador puede seguir editando el texto YA redactado antes
// de aprobarlo; lo que este modulo no detecte, lo detecta un humano.
//
// Estrategia en dos pasadas:
// 1. Tachar coincidencias LITERALES de valores identificables ya
//    conocidos (nombre de empresa, nombre de contacto, correo, telefono
//    -- todos ya existen en otros campos de la MISMA evaluacion; la capa
//    de infra los junta y se los pasa a esta funcion, nunca los busca
//    este modulo). Se procesan de mas largo a mas corto para que un valor
//    que es substring de otro no deje un resto parcial sin tachar.
// 2. Patrones genericos de PII (email, URL, numero con forma de telefono)
//    que puedan aparecer SIN estar en la lista explicita -- por ejemplo,
//    el correo de una tercera persona que la empresa mencione de pasada.
//
// Determinista: mismo texto + mismos valores siempre da el mismo
// resultado -- sin dependencia externa, sin aleatoriedad.

export const REDACCION_CITAS_RULE_VERSION = "investigacion-redaccion-citas-v1" as const;

/** Marcador que reemplaza cada coincidencia -- visible para el curador
 * como señal de "aca habia algo", nunca que era. */
export const MARCADOR_REDACCION_CITA = "[REDACTADO]";

const PATRON_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PATRON_URL = /\bhttps?:\/\/\S+/gi;

// Candidato a telefono: un "+" o digito seguido de digitos/espacios/
// parentesis/guiones/puntos, terminando en digito. Deliberadamente
// amplio -- se filtra despues con pareceTelefono() para no tachar una
// cantidad en texto plano (ej. "1200000 unidades") que no tiene ningun
// separador ni "+".
const PATRON_CANDIDATO_TELEFONO = /[+\d][\d\s().-]{5,}\d/g;

/** Un candidato cuenta como telefono solo si tiene entre 6 y 15 digitos
 * Y (algun separador visual O empieza con "+") -- asi una corrida de
 * digitos sin formato ("1200000") nunca se confunde con un telefono. No
 * es un detector perfecto (un telefono escrito sin ningun separador no
 * se detecta aqui) -- limitacion conocida, documentada a proposito en
 * vez de aceptar el riesgo de sobre-tachar cantidades reales del texto. */
function pareceTelefono(candidato: string): boolean {
  const cantidadDigitos = (candidato.match(/\d/g) ?? []).length;
  if (cantidadDigitos < 6 || cantidadDigitos > 15) return false;
  const tieneSeparadorVisual = /[\s().-]/.test(candidato);
  return tieneSeparadorVisual || candidato.trimStart().startsWith("+");
}

function escaparRegex(valor: string): string {
  return valor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface ResultadoRedaccionCita {
  /** Texto final, con cada coincidencia reemplazada por
   * MARCADOR_REDACCION_CITA. Es lo UNICO que se persiste -- el texto
   * original jamas llega a ningun modelo de Investigacion. */
  textoRedactado: string;
  /** Cuantas coincidencias se tacharon en total -- una metrica (util
   * para que el curador vea de un vistazo si hubo mucho o poco que
   * tachar), nunca el contenido de lo tachado. */
  coincidencias: number;
}

/**
 * Tacha, en el texto de una respuesta libre, cada valor de
 * `valoresIdentificables` (literal, sin distinguir mayusculas/
 * minusculas) y cualquier email/URL/numero-con-forma-de-telefono que
 * aparezca sin estar en esa lista.
 */
export function redactarTextoCita(
  textoOriginal: string,
  valoresIdentificables: readonly string[],
): ResultadoRedaccionCita {
  let texto = textoOriginal;
  let coincidencias = 0;

  const valoresOrdenados = [...valoresIdentificables]
    .map((valor) => valor.trim())
    .filter((valor) => valor.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const valor of valoresOrdenados) {
    const patron = new RegExp(escaparRegex(valor), "gi");
    texto = texto.replace(patron, () => {
      coincidencias += 1;
      return MARCADOR_REDACCION_CITA;
    });
  }

  texto = texto.replace(PATRON_EMAIL, () => {
    coincidencias += 1;
    return MARCADOR_REDACCION_CITA;
  });

  texto = texto.replace(PATRON_URL, () => {
    coincidencias += 1;
    return MARCADOR_REDACCION_CITA;
  });

  texto = texto.replace(PATRON_CANDIDATO_TELEFONO, (coincidencia) => {
    if (!pareceTelefono(coincidencia)) return coincidencia;
    coincidencias += 1;
    return MARCADOR_REDACCION_CITA;
  });

  return { textoRedactado: texto, coincidencias };
}
