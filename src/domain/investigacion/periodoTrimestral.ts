// Incremento 6 -- Investigacion, ampliacion de filtros (I6-14/I6-21/I6-23,
// requerimiento ampliado 2026-12-15, MVP-DEFINITIVO.md Seccion 13
// §7.1.1). Dominio PURO -- sin Prisma, sin Next, sin I/O.
//
// Bucket trimestral de una fecha, usado como dimension de filtro
// "periodo" en DatasetContribution. Deliberadamente NUNCA la fecha
// exacta (dia o mes): un periodo demasiado granular puede re-identificar
// a una organizacion por si solo al cruzarse con otras dimensiones, el
// mismo riesgo que ya motiva que sector/pais/etc. se generalicen en
// exportacionDataset.ts. Un trimestre calendario (UTC, para evitar que
// el bucket dependa del timezone del servidor) es la granularidad mas
// fina que el equipo considero razonable para este filtro.
//
// Formato: "AAAA-Tn" (ej. "2026-T4" para octubre-diciembre 2026).

export function calcularPeriodoTrimestral(fecha: Date): string {
  const anio = fecha.getUTCFullYear();
  const mes = fecha.getUTCMonth(); // 0-11
  const trimestre = Math.floor(mes / 3) + 1; // 1-4
  return `${anio}-T${trimestre}`;
}
