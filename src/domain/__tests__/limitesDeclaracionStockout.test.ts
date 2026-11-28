import { describe, expect, it } from "vitest";
import {
  MAX_FILAS_PEGADO_STOCKOUT,
  validarLimiteFilasPegadoStockout,
} from "../limitesDeclaracionStockout";

describe("validarLimiteFilasPegadoStockout", () => {
  it("dentro del limite -> valido", () => {
    expect(validarLimiteFilasPegadoStockout(10)).toEqual({ valido: true });
    expect(validarLimiteFilasPegadoStockout(MAX_FILAS_PEGADO_STOCKOUT)).toEqual({ valido: true });
  });

  it("por encima del limite -> invalido, con limite/recibidas explicitos", () => {
    const resultado = validarLimiteFilasPegadoStockout(MAX_FILAS_PEGADO_STOCKOUT + 1);
    expect(resultado).toEqual({
      valido: false,
      motivo: "DEMASIADAS_FILAS",
      limite: MAX_FILAS_PEGADO_STOCKOUT,
      recibidas: MAX_FILAS_PEGADO_STOCKOUT + 1,
    });
  });
});
