// Dominio (PURO -- sin Prisma) -- I2-23 ("Tiempo objetivo inicial 60-90
// segundos ... a validar con uso real, no un limite duro como RNF2").
//
// Hasta que exista EvaluacionExpresV2.completadaEn (ver
// prisma/migrations/20261217010000_incremento2_i2_23_evaluacion_completada_en/
// y src/infra/public/persistirHallazgos.ts) no habia NINGUN dato real con
// el que responder esta pregunta -- esta funcion es la mitad de analisis
// de ese mecanismo nuevo: toma pares (createdAt, completadaEn) ya leidos
// de la base y calcula las estadisticas que de verdad importan para el
// literal (mediana, p90, y que fraccion cae dentro del rango 60-90s),
// sin asumir nada sobre cuantas evaluaciones reales existen todavia --
// con cero evaluaciones completadas desde que la columna existe, el
// resultado es honesto (todo null/0), no un numero inventado.
//
// Separada de cualquier acceso a Prisma (igual que zonaHoraria.ts,
// fechaLocal.ts, etc. en esta misma carpeta) para poder probarla con
// datos sinteticos, sin base de datos.
export interface EvaluacionConTiempos {
  createdAt: Date;
  /** null si la evaluacion nunca se completo (no llamo a POST .../complete). */
  completadaEn: Date | null;
}

export interface ResumenTiempoCuestionario {
  totalCompletadas: number;
  medianaSegundos: number | null;
  p90Segundos: number | null;
  minSegundos: number | null;
  maxSegundos: number | null;
  /** Cuantas evaluaciones completadas cayeron en el rango [60, 90] segundos, ambos limites incluidos. */
  dentroDelRango6090: number;
  /** dentroDelRango6090 / totalCompletadas * 100, o null si totalCompletadas es 0. */
  porcentajeDentroDelRango: number | null;
}

function percentil(duracionesOrdenadas: readonly number[], fraccion: number): number {
  const indice = Math.min(duracionesOrdenadas.length - 1, Math.floor(fraccion * duracionesOrdenadas.length));
  // noUncheckedIndexedAccess exige el "!": indice siempre es valido aca
  // porque el unico caller (abajo) ya garantizo duracionesOrdenadas.length > 0
  // antes de llamar a esta funcion (ver el guard de array vacio).
  return duracionesOrdenadas[indice]!;
}

/**
 * Calcula el resumen de duracion real del cuestionario a partir de pares
 * (createdAt, completadaEn) ya leidos de EvaluacionExpresV2. Ignora las
 * evaluaciones sin completar (completadaEn null) y, defensivamente,
 * cualquier duracion negativa (reloj inconsistente entre filas -- nunca
 * debería pasar con createdAt/completadaEn del mismo proceso, pero esta
 * funcion no asume relojes perfectos).
 */
export function calcularResumenTiempoCuestionario(
  evaluaciones: readonly EvaluacionConTiempos[],
): ResumenTiempoCuestionario {
  const duraciones = evaluaciones
    .filter((evaluacion): evaluacion is EvaluacionConTiempos & { completadaEn: Date } => evaluacion.completadaEn !== null)
    .map((evaluacion) => (evaluacion.completadaEn.getTime() - evaluacion.createdAt.getTime()) / 1000)
    .filter((segundos) => segundos >= 0)
    .sort((a, b) => a - b);

  if (duraciones.length === 0) {
    return {
      totalCompletadas: 0,
      medianaSegundos: null,
      p90Segundos: null,
      minSegundos: null,
      maxSegundos: null,
      dentroDelRango6090: 0,
      porcentajeDentroDelRango: null,
    };
  }

  const dentroDelRango = duraciones.filter((segundos) => segundos >= 60 && segundos <= 90).length;

  return {
    totalCompletadas: duraciones.length,
    medianaSegundos: percentil(duraciones, 0.5),
    p90Segundos: percentil(duraciones, 0.9),
    // Mismo motivo que en percentil(): el guard de array vacio de arriba
    // ya garantiza que duraciones tiene al menos un elemento aca.
    minSegundos: duraciones[0]!,
    maxSegundos: duraciones[duraciones.length - 1]!,
    dentroDelRango6090: dentroDelRango,
    porcentajeDentroDelRango: (dentroDelRango / duraciones.length) * 100,
  };
}
