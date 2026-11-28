// Limites explicitos para la declaracion de Stockout, modo "pegado"
// (varias observaciones SKU+ubicacion+fecha de corte) -- mismo criterio
// que limitesDeclaracionLeadTime.ts/limitesDeclaracionOtif.ts (no se
// reutiliza limitesImportacionCsv.ts: esta declaracion es SINCRONICA
// dentro de la misma peticion POST, un payload mucho mas chico que un CSV
// por job). Stockout tiene 5 campos por fila (sku, ubicacion, fechaCorte,
// stockDisponible, activo) -- mismos techos de partida que Lead
// time/OTIF (no una medicion real de uso todavia) para no introducir un
// criterio distinto sin evidencia.
//
// Autorizado por Alex 2026-11-28 -- ver
// docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.

/** 2.000 filas -- mismo razonamiento que MAX_FILAS_PEGADO_LEAD_TIME. */
export const MAX_FILAS_PEGADO_STOCKOUT = 2_000;

/** 1 MB -- mismo razonamiento que MAX_TAMANO_BODY_LEAD_TIME_BYTES. */
export const MAX_TAMANO_BODY_STOCKOUT_BYTES = 1 * 1024 * 1024;

/** 100 caracteres -- un SKU es un codigo corto, mismo orden de magnitud
 * que el `pedido` de OTIF. */
export const MAX_LONGITUD_SKU = 100;

/** 100 caracteres -- una ubicacion (almacen/tienda/codigo de bodega) es
 * tambien una etiqueta corta, mismo techo que MAX_LONGITUD_SKU. */
export const MAX_LONGITUD_UBICACION = 100;

export interface ResultadoValidacionLimiteFilasStockout {
  valido: boolean;
  motivo?: "DEMASIADAS_FILAS";
  limite?: number;
  recibidas?: number;
}

/** Pura -- valida el NUMERO de filas de un payload "pegado" contra
 * MAX_FILAS_PEGADO_STOCKOUT, antes de procesar ninguna fila individual. */
export function validarLimiteFilasPegadoStockout(numeroFilas: number): ResultadoValidacionLimiteFilasStockout {
  if (numeroFilas > MAX_FILAS_PEGADO_STOCKOUT) {
    return { valido: false, motivo: "DEMASIADAS_FILAS", limite: MAX_FILAS_PEGADO_STOCKOUT, recibidas: numeroFilas };
  }
  return { valido: true };
}
