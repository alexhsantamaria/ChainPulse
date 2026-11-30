// Limites explicitos para la declaracion Variabilidad de lead time
// nivel 2 (modo "pegado"), tercer KPI del pipeline de los seis
// pendientes (auditoria aprobada 2026-11-28,
// docs/engineering/diseno-leadtime-implementacion-2026-11-27.md Seccion
// 11 + chainpulse/auditoria-diseno-variabilidad-leadtime-2026-11-28.md).
//
// Archivo PROPIO, no compartido con limitesDeclaracionLeadTime.ts
// (decision de Alex, 2026-11-28): mismo criterio de "un archivo de
// limites por KPI" ya usado 4 veces (OTIF, Fill Rate, Stockout, Lead
// time) -- los valores de partida son identicos a Lead time hoy (misma
// forma de fila {proceso, inicio, fin}), pero cada KPI mantiene su
// propio knob para poder evolucionar de forma independiente en el
// futuro, sin acoplar los dos KPIs entre si.

/** 2.000 filas -- mismo razonamiento que MAX_FILAS_PEGADO_LEAD_TIME: un
 * conjunto de lead times comparables para medir dispersion no deberia
 * necesitar mas filas que un pegado manual de Lead time mismo. */
export const MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME = 2_000;

/** 1 MB -- mismo razonamiento que MAX_TAMANO_BODY_LEAD_TIME_BYTES:
 * misma forma de fila (proceso, 2 fechas ISO), mismo margen. */
export const MAX_TAMANO_BODY_VARIABILIDAD_LEAD_TIME_BYTES = 1 * 1024 * 1024;

/** 200 caracteres -- identico criterio que MAX_LONGITUD_PROCESO de Lead
 * time (etiqueta descriptiva, no un codigo corto). */
export const MAX_LONGITUD_PROCESO = 200;

export interface ResultadoValidacionLimiteFilasVariabilidadLeadTime {
  valido: boolean;
  motivo?: "DEMASIADAS_FILAS";
  limite?: number;
  recibidas?: number;
}

/** Pura -- valida el NUMERO de filas de un payload "pegado" contra
 * MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME, antes de procesar ninguna
 * fila individual. */
export function validarLimiteFilasPegadoVariabilidadLeadTime(
  numeroFilas: number,
): ResultadoValidacionLimiteFilasVariabilidadLeadTime {
  if (numeroFilas > MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME) {
    return {
      valido: false,
      motivo: "DEMASIADAS_FILAS",
      limite: MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME,
      recibidas: numeroFilas,
    };
  }
  return { valido: true };
}
