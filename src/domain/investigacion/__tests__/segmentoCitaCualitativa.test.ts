// Pruebas -- segmentoCitaCualitativaSchema (I6-24/I6-25, capa 2 de citas
// cualitativas). Mismas reglas que los 2 CHECK de la migracion
// (chk_cita_cualitativa_segmento_par_completo /
// chk_cita_cualitativa_segmento_catalogo_cerrado) -- ver cabecera de
// segmentoCitaCualitativa.ts.
import { describe, expect, it } from "vitest";
import {
  DIMENSIONES_SEGMENTO_CITA,
  SEGMENTO_CITA_VACIO,
  segmentoCitaCualitativaSchema,
} from "../segmentoCitaCualitativa";

describe("segmentoCitaCualitativaSchema", () => {
  it("acepta el segmento vacio (ninguna dimension adjunta) -- el valor por defecto", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse(SEGMENTO_CITA_VACIO);

    expect(resultado.success).toBe(true);
  });

  it("acepta una dimension del catalogo cerrado con su valor", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: "sector",
      valorSegmento: "Manufactura",
    });

    expect(resultado.success).toBe(true);
  });

  it.each(DIMENSIONES_SEGMENTO_CITA)("acepta la dimension '%s' del catalogo cerrado", (dimension) => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: dimension,
      valorSegmento: "algun-valor",
    });

    expect(resultado.success).toBe(true);
  });

  it("rechaza dimensionSegmento presente sin valorSegmento (par incompleto)", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: "pais",
      valorSegmento: null,
    });

    expect(resultado.success).toBe(false);
  });

  it("rechaza valorSegmento presente sin dimensionSegmento (par incompleto)", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: null,
      valorSegmento: "PE",
    });

    expect(resultado.success).toBe(false);
  });

  it("rechaza una dimension fuera del catalogo cerrado (nunca combina varias a la vez)", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: "subsector",
      valorSegmento: "Textil",
    });

    expect(resultado.success).toBe(false);
  });

  it("rechaza un campo adicional no declarado (.strict())", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: "pais",
      valorSegmento: "PE",
      rangoTamano: "GRANDE",
    });

    expect(resultado.success).toBe(false);
  });

  it("rechaza un valorSegmento vacio o solo espacios", () => {
    const resultado = segmentoCitaCualitativaSchema.safeParse({
      dimensionSegmento: "pais",
      valorSegmento: "   ",
    });

    expect(resultado.success).toBe(false);
  });
});
