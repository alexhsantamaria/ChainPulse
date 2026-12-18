// Dominio puro — Informe general de evaluaciones V2 (2026-12-18, a pedido
// de Alex): separa identificados de no identificados, y para los
// identificados cruza por sector (industria), region (ubicacion) y cargo.
// Logica de normalizacion/porcentajes aislada aqui (sin Prisma) para poder
// probarla sin base de datos -- src/infra/plataforma/informeGeneralEvaluaciones.ts
// es el unico que conoce Prisma y solo llama a estas funciones.

export interface ConteoValor {
  valor: string;
  total: number;
  porcentaje: number;
}

export interface ResumenIdentificacion {
  totalEvaluaciones: number;
  identificadas: number;
  noIdentificadas: number;
  porcentajeIdentificadas: number;
}

export interface InformeGeneralEvaluaciones {
  resumen: ResumenIdentificacion;
  identificadosPorSector: ConteoValor[];
  identificadosPorRegion: ConteoValor[];
  identificadosPorCargo: ConteoValor[];
}

const SIN_ESPECIFICAR = "Sin especificar";

/** Redondea a 1 decimal; 0/0 da 0 (nunca NaN ni Infinity) -- el informe
 * puede mostrarse con cero evaluaciones todavia (producto recien lanzado). */
function porcentaje(parte: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((parte / total) * 1000) / 10;
}

export function construirResumenIdentificacion(
  totalEvaluaciones: number,
  identificadas: number,
): ResumenIdentificacion {
  return {
    totalEvaluaciones,
    identificadas,
    noIdentificadas: totalEvaluaciones - identificadas,
    porcentajeIdentificadas: porcentaje(identificadas, totalEvaluaciones),
  };
}

/** Un grupo crudo de groupBy(): valor nulo (campo nunca completado) se
 * muestra como "Sin especificar" en vez de desaparecer silenciosamente --
 * el usuario no identificado NUNCA entra aca (el caller ya filtra por
 * detalleDesbloqueado=true), asi que "Sin especificar" siempre significa
 * "persona identificada que dejo el campo opcional vacio". */
export interface GrupoCrudo {
  valor: string | null;
  total: number;
}

/** Ordena de mayor a menor total; empates se ordenan alfabeticamente para
 * que la salida sea deterministica (sin depender del orden de Postgres). */
export function normalizarConteo(grupos: GrupoCrudo[]): ConteoValor[] {
  const totalGrupo = grupos.reduce((acumulado, g) => acumulado + g.total, 0);
  return [...grupos]
    .map((g) => ({
      valor: g.valor && g.valor.trim() !== "" ? g.valor : SIN_ESPECIFICAR,
      total: g.total,
      porcentaje: porcentaje(g.total, totalGrupo),
    }))
    .sort((a, b) => b.total - a.total || a.valor.localeCompare(b.valor));
}
