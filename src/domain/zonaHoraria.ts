// Dominio (PURO -- sin Prisma) -- validacion y resolucion de la zona
// horaria IANA usada por Stockout para calcular el dia calendario de cada
// observacion (src/engine/kpis/stockout.ts, regla 7: "la fecha de corte
// usa el dia calendario segun una ZONA HORARIA explicita"; ver
// diaEnZona() en src/engine/kpis/compartido.ts). Autorizado por Alex
// 2026-11-28 -- ver docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
//
// Resuelve `cadena.zonaHoraria ?? definicionKpi.zonaHoraria` -- el caller
// (src/infra/kpis/stockout/persistir.ts) ya resolvio ambas filas con
// Prisma; esta funcion es PURA (sin ningun import de Prisma/tenantClient,
// mismo criterio que el resto de src/infra/kpis/*/declarar.ts) para poder
// probarse sin ninguna base de datos.
//
// Reglas EXPLICITAS de Alex (2026-11-28), verificadas EMPIRICAMENTE antes
// de escribir este archivo (node -e con los casos reales, nunca
// supuestos -- ver el reporte de esta entrega para la transcripcion
// completa de la verificacion):
//   1. El fallback a DefinicionKpi.zonaHoraria SOLO aplica cuando
//      cadena.zonaHoraria es null/ausente -- si cadena.zonaHoraria TIENE
//      un valor pero es invalido (incluida una cadena vacia), esta
//      funcion debe FALLAR; nunca ocultarlo cayendo en silencio al
//      fallback.
//   2. Intl.DateTimeFormat por si solo NO alcanza para rechazar un offset
//      manual: `new Intl.DateTimeFormat("en-US", { timeZone: "-05:00" })`
//      NO lanza, y devuelve resolvedOptions().timeZone === "-05:00" sin
//      ningun cambio -- un chequeo que solo verificara "no lanza"
//      aceptaria un offset como zona valida. Por eso se exige PRIMERO una
//      FORMA de identificador IANA real (Area/Location, o los literales
//      UTC/GMT), antes de siquiera construir el formatter.
//   3. Una abreviatura ambigua como "EST" tampoco lanza -- Intl la
//      resuelve en silencio a OTRA zona distinta ("America/Panama" en el
//      runtime verificado). Por eso, ademas del chequeo de forma, se
//      exige que resolvedOptions().timeZone devuelva EXACTAMENTE el
//      mismo string recibido -- nunca se acepta una canonicalizacion
//      distinta (ver la nota de esZonaHorariaIanaValida() sobre el efecto
//      secundario de esta exigencia en alias legacy como
//      "America/Argentina/Buenos_Aires").
const FORMA_IDENTIFICADOR_IANA = /^(?:UTC|GMT)$|^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/;

/**
 * Valida que `valor` sea un identificador de zona horaria IANA real --
 * nunca un offset manual (`-05:00`), una abreviatura ambigua (`EST`,
 * `PET`) ni una cadena vacia/solo espacios.
 *
 * NOTA sobre alias legacy: una zona tecnicamente valida pero NO canonica
 * (ej. "America/Argentina/Buenos_Aires", alias de "America/Buenos_Aires")
 * se rechaza a proposito -- exigir coincidencia EXACTA con la forma
 * canonica que devuelve Intl es lo que permite detectar "EST" como
 * invalida (punto 3 de arriba); no hay forma de distinguir ambos casos
 * sin esa exigencia. Ninguna zona de Latinoamerica usada hoy por este
 * producto (America/Lima, America/Bogota, etc.) se ve afectada -- todas
 * ya son canonicas.
 */
export function esZonaHorariaIanaValida(valor: unknown): valor is string {
  if (typeof valor !== "string") return false;
  if (!FORMA_IDENTIFICADOR_IANA.test(valor)) return false;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", { timeZone: valor });
    return formatter.resolvedOptions().timeZone === valor;
  } catch {
    return false;
  }
}

export interface FuentesZonaHoraria {
  // null/ausente = la cadena no tiene zona configurada -> aplica el
  // fallback. Un string presente (incluida "") se valida como fuente
  // primaria -- nunca cae al fallback si es invalido (regla 1).
  cadenaZonaHoraria: string | null;
  definicionKpiZonaHoraria: string;
}

export type ResultadoResolverZonaHoraria =
  | { ok: true; zonaHoraria: string; origen: "CADENA" | "DEFINICION_KPI" }
  | { ok: false; error: "ZONA_HORARIA_NO_CONFIGURADA" };

/**
 * Resuelve `cadena.zonaHoraria ?? definicionKpi.zonaHoraria`. Nunca
 * refleja el valor recibido en el error (regla explicita de Alex:
 * "devolver un error fijo sin reflejar el valor recibido") -- evita
 * filtrar en el mensaje de error un dato que pudo originarse en un campo
 * libre de texto.
 */
export function resolverZonaHorariaEfectiva(fuentes: FuentesZonaHoraria): ResultadoResolverZonaHoraria {
  const { cadenaZonaHoraria, definicionKpiZonaHoraria } = fuentes;

  if (cadenaZonaHoraria !== null) {
    if (!esZonaHorariaIanaValida(cadenaZonaHoraria)) {
      return { ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" };
    }
    return { ok: true, zonaHoraria: cadenaZonaHoraria, origen: "CADENA" };
  }

  if (!esZonaHorariaIanaValida(definicionKpiZonaHoraria)) {
    return { ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" };
  }
  return { ok: true, zonaHoraria: definicionKpiZonaHoraria, origen: "DEFINICION_KPI" };
}
