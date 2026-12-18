import { describe, expect, it } from "vitest";
import {
  listarCitasPublicadasQuerySchema,
  codificarCitaCualitativaSchema,
  normalizarEtiquetaCodigoCualitativo,
  LIMITE_LISTADO_CITAS_PUBLICADAS_MAXIMO,
} from "../codificacionCitaCualitativa";

describe("listarCitasPublicadasQuerySchema", () => {
  it("sin parametros -- aplica page=1, limit=20 por defecto", () => {
    const resultado = listarCitasPublicadasQuerySchema.parse({});
    expect(resultado).toEqual({ page: 1, limit: 20 });
  });

  it("page/limit explicitos validos se aceptan", () => {
    const resultado = listarCitasPublicadasQuerySchema.parse({ page: "3", limit: "50" });
    expect(resultado).toEqual({ page: 3, limit: 50 });
  });

  it("limit por encima del maximo -- rechazado", () => {
    expect(() =>
      listarCitasPublicadasQuerySchema.parse({ limit: String(LIMITE_LISTADO_CITAS_PUBLICADAS_MAXIMO + 1) }),
    ).toThrow();
  });

  it("page 0 -- rechazado", () => {
    expect(() => listarCitasPublicadasQuerySchema.parse({ page: "0" })).toThrow();
  });

  it("campo adicional desconocido -- rechazado (.strict())", () => {
    expect(() => listarCitasPublicadasQuerySchema.parse({ datasetVersionId: "x" })).toThrow();
  });
});

describe("codificarCitaCualitativaSchema", () => {
  it("etiqueta valida -- aceptada", () => {
    const resultado = codificarCitaCualitativaSchema.parse({ etiqueta: "retraso por aduanas" });
    expect(resultado).toEqual({ etiqueta: "retraso por aduanas" });
  });

  it("etiqueta vacia tras trim -- rechazada", () => {
    expect(() => codificarCitaCualitativaSchema.parse({ etiqueta: "   " })).toThrow();
  });

  it("etiqueta de mas de 80 caracteres -- rechazada", () => {
    expect(() => codificarCitaCualitativaSchema.parse({ etiqueta: "x".repeat(81) })).toThrow();
  });

  it("etiqueta con exactamente 80 caracteres -- aceptada (limite inclusivo)", () => {
    expect(() => codificarCitaCualitativaSchema.parse({ etiqueta: "x".repeat(80) })).not.toThrow();
  });

  it("nunca acepta citaId, investigadorId ni origen desde el cliente (.strict())", () => {
    for (const campoProhibido of [
      { etiqueta: "x", citaId: "cita-1" },
      { etiqueta: "x", investigadorId: "otro" },
      { etiqueta: "x", origen: "MANUAL" },
    ]) {
      expect(() => codificarCitaCualitativaSchema.parse(campoProhibido)).toThrow();
    }
  });

  it("trim automatico en los bordes", () => {
    const resultado = codificarCitaCualitativaSchema.parse({ etiqueta: "  retraso  " });
    expect(resultado.etiqueta).toBe("retraso");
  });

  // I6-25 ("notas", matriz v12 S14.2): opcional, nunca obligatorio.
  it("notas ausente -- valido, no aparece en el resultado parseado", () => {
    const resultado = codificarCitaCualitativaSchema.parse({ etiqueta: "x" });
    expect(resultado).toEqual({ etiqueta: "x" });
    expect("notas" in resultado).toBe(false);
  });

  it("notas presente y valida -- aceptada y trimeada", () => {
    const resultado = codificarCitaCualitativaSchema.parse({ etiqueta: "x", notas: "  contexto adicional  " });
    expect(resultado.notas).toBe("contexto adicional");
  });

  it("notas vacia tras trim -- valida (a diferencia de etiqueta, aqui una cadena vacia SI se acepta)", () => {
    expect(() => codificarCitaCualitativaSchema.parse({ etiqueta: "x", notas: "   " })).not.toThrow();
  });

  it("notas de mas de 2000 caracteres -- rechazada", () => {
    expect(() => codificarCitaCualitativaSchema.parse({ etiqueta: "x", notas: "n".repeat(2001) })).toThrow();
  });
});

describe("normalizarEtiquetaCodigoCualitativo", () => {
  it("minusculas, trim y colapso de espacios repetidos", () => {
    expect(normalizarEtiquetaCodigoCualitativo("  Retraso   por   Aduanas  ")).toBe("retraso por aduanas");
  });

  it("dos variantes de mayusculas/espacios normalizan al mismo valor", () => {
    const a = normalizarEtiquetaCodigoCualitativo("Falta de Visibilidad");
    const b = normalizarEtiquetaCodigoCualitativo("falta  de visibilidad");
    expect(a).toBe(b);
  });

  it("nunca elimina acentos ni cambia el orden de las palabras", () => {
    expect(normalizarEtiquetaCodigoCualitativo("Demora en Aduana")).toBe("demora en aduana");
  });
});
