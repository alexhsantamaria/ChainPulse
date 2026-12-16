import { describe, expect, it } from "vitest";
import {
  solicitudExportacionSchema,
  FORMATOS_EXPORTACION_SOPORTADOS,
  filtrosExportacionSchema,
  normalizarFiltros,
  filtrosIguales,
  construirWhereFiltrosExportacion,
} from "../solicitudExportacion";

describe("solicitudExportacionSchema", () => {
  it("acepta un formato soportado y un proposito no vacio", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "Tesis de maestria" });
    expect(resultado.success).toBe(true);
  });

  it.each(FORMATOS_EXPORTACION_SOPORTADOS)("acepta el formato soportado %s", (formato) => {
    const resultado = solicitudExportacionSchema.safeParse({ formato, proposito: "x" });
    expect(resultado.success).toBe(true);
  });

  it("rechaza un formato fuera del catalogo cerrado", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "PDF", proposito: "x" });
    expect(resultado.success).toBe(false);
  });

  it("rechaza proposito vacio", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "" });
    expect(resultado.success).toBe(false);
  });

  it("rechaza proposito excesivamente largo", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "a".repeat(501) });
    expect(resultado.success).toBe(false);
  });

  it("rechaza campos adicionales no declarados implicitamente ausentes del shape (estado/url no se aceptan ni se pasan)", () => {
    const resultado = solicitudExportacionSchema.safeParse({
      formato: "CSV",
      proposito: "x",
      estado: "LISTA",
      urlFirmada: "https://r2.example.com/x",
    });
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data).not.toHaveProperty("estado");
      expect(resultado.data).not.toHaveProperty("urlFirmada");
    }
  });
});

// I6-21 -- filtros reales de la solicitud de exportacion.
describe("filtrosExportacionSchema", () => {
  it("acepta ausente (undefined)", () => {
    expect(filtrosExportacionSchema.safeParse(undefined).success).toBe(true);
  });

  it("acepta objeto vacio", () => {
    expect(filtrosExportacionSchema.safeParse({}).success).toBe(true);
  });

  it("acepta las 7 dimensiones reales con arrays de strings (incluye tecnologia/periodo, agregadas en el follow-up del 2026-12-16)", () => {
    const resultado = filtrosExportacionSchema.safeParse({
      pais: ["Peru"],
      sector: ["Manufactura"],
      subsector: ["Textil"],
      rangoTamano: ["PEQUENA"],
      rolParticipante: ["PROVEEDOR"],
      tecnologia: ["sap_erp"],
      periodo: ["2026-T4"],
    });
    expect(resultado.success).toBe(true);
  });

  it("acepta desde/hasta en formato YYYY-MM-DD con desde <= hasta", () => {
    const resultado = filtrosExportacionSchema.safeParse({ desde: "2026-01-01", hasta: "2026-12-31" });
    expect(resultado.success).toBe(true);
  });

  it("rechaza un nombre de dimension no reconocido (typo/inventado) -- .strict() lo rechaza explicitamente en vez de ignorarlo en silencio", () => {
    const resultado = filtrosExportacionSchema.safeParse({ dimensionInventada: ["x"] });
    expect(resultado.success).toBe(false);
  });

  it("rechaza un array vacio para una dimension declarada", () => {
    const resultado = filtrosExportacionSchema.safeParse({ pais: [] });
    expect(resultado.success).toBe(false);
  });

  it("rechaza mas de 10 valores en una misma dimension", () => {
    const resultado = filtrosExportacionSchema.safeParse({ pais: Array.from({ length: 11 }, (_, i) => `pais-${i}`) });
    expect(resultado.success).toBe(false);
  });

  it("rechaza una fecha con formato invalido", () => {
    expect(filtrosExportacionSchema.safeParse({ desde: "01-01-2026" }).success).toBe(false);
  });

  it("rechaza una fecha calendario inexistente (2026-02-30, nunca la 'normaliza' en silencio a marzo)", () => {
    expect(filtrosExportacionSchema.safeParse({ desde: "2026-02-30" }).success).toBe(false);
  });

  it("rechaza desde posterior a hasta", () => {
    const resultado = filtrosExportacionSchema.safeParse({ desde: "2026-12-31", hasta: "2026-01-01" });
    expect(resultado.success).toBe(false);
  });

  it("acepta desde === hasta (un solo dia)", () => {
    expect(filtrosExportacionSchema.safeParse({ desde: "2026-06-01", hasta: "2026-06-01" }).success).toBe(true);
  });
});

describe("solicitudExportacionSchema con filtros", () => {
  it("acepta la solicitud completa con filtros", () => {
    const resultado = solicitudExportacionSchema.safeParse({
      formato: "CSV",
      proposito: "x",
      filtros: { pais: ["Peru"] },
    });
    expect(resultado.success).toBe(true);
  });

  it("sigue aceptando la solicitud sin filtros (compatibilidad con PR5/PR6)", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "x" });
    expect(resultado.success).toBe(true);
  });
});

describe("normalizarFiltros", () => {
  it("undefined/null/{} normalizan a undefined", () => {
    expect(normalizarFiltros(undefined)).toBeUndefined();
    expect(normalizarFiltros(null)).toBeUndefined();
    expect(normalizarFiltros({})).toBeUndefined();
  });

  it("deduplica y ordena los arrays de cada dimension", () => {
    expect(normalizarFiltros({ pais: ["Peru", "Colombia", "Peru"] })).toEqual({ pais: ["Colombia", "Peru"] });
  });

  it("descarta una dimension con array vacio", () => {
    expect(normalizarFiltros({ pais: [] })).toBeUndefined();
  });

  it("conserva desde/hasta tal cual", () => {
    expect(normalizarFiltros({ desde: "2026-01-01", hasta: "2026-12-31" })).toEqual({
      desde: "2026-01-01",
      hasta: "2026-12-31",
    });
  });

  it("defensivo: un valor corrupto (string en vez de array) en una dimension se descarta, nunca se trata como lista de caracteres", () => {
    // Simula lo que podria volver de una columna JSONB corrupta -- cast
    // deliberado, ver construirWhereFiltrosExportacion() en
    // generacionExportacion.ts.
    const corrupto = { pais: "Peru" } as unknown as Parameters<typeof normalizarFiltros>[0];
    expect(normalizarFiltros(corrupto)).toBeUndefined();
  });

  it("defensivo: un valor no-objeto (string, numero, array) en la raiz normaliza a undefined sin lanzar", () => {
    expect(normalizarFiltros("oops" as unknown as Parameters<typeof normalizarFiltros>[0])).toBeUndefined();
    expect(normalizarFiltros(5 as unknown as Parameters<typeof normalizarFiltros>[0])).toBeUndefined();
  });
});

describe("filtrosIguales", () => {
  it("undefined y {} son iguales (ambos 'sin filtro')", () => {
    expect(filtrosIguales(undefined, {})).toBe(true);
  });

  it("el mismo contenido en otro orden/con duplicados es igual", () => {
    expect(filtrosIguales({ pais: ["Peru", "Colombia"] }, { pais: ["Colombia", "Peru", "Peru"] })).toBe(true);
  });

  it("contenido distinto no es igual", () => {
    expect(filtrosIguales({ pais: ["Peru"] }, { pais: ["Colombia"] })).toBe(false);
  });
});

describe("construirWhereFiltrosExportacion", () => {
  it("sin filtros devuelve {} (ningun WHERE adicional)", () => {
    expect(construirWhereFiltrosExportacion(undefined)).toEqual({});
    expect(construirWhereFiltrosExportacion(null)).toEqual({});
  });

  it("una dimension categorica se traduce a { in: [...] }", () => {
    expect(construirWhereFiltrosExportacion({ pais: ["Peru", "Colombia"] })).toEqual({
      pais: { in: ["Colombia", "Peru"] },
    });
  });

  it("varias dimensiones categoricas se combinan en el mismo where", () => {
    expect(construirWhereFiltrosExportacion({ pais: ["Peru"], sector: ["Manufactura"] })).toEqual({
      pais: { in: ["Peru"] },
      sector: { in: ["Manufactura"] },
    });
  });

  it("desde/hasta se traducen a createdAt.gte/lte en limites de dia calendario UTC", () => {
    expect(construirWhereFiltrosExportacion({ desde: "2026-01-01", hasta: "2026-01-31" })).toEqual({
      createdAt: { gte: new Date("2026-01-01T00:00:00.000Z"), lte: new Date("2026-01-31T23:59:59.999Z") },
    });
  });

  it("solo desde (sin hasta) deja un rango abierto hacia adelante", () => {
    expect(construirWhereFiltrosExportacion({ desde: "2026-01-01" })).toEqual({
      createdAt: { gte: new Date("2026-01-01T00:00:00.000Z") },
    });
  });

  it("tecnologia y periodo (agregadas en el follow-up del 2026-12-16) se traducen a { in: [...] } igual que las demas dimensiones categoricas, nunca como un rango", () => {
    expect(construirWhereFiltrosExportacion({ tecnologia: ["sap_erp"], periodo: ["2026-T4", "2026-T3"] })).toEqual({
      tecnologia: { in: ["sap_erp"] },
      periodo: { in: ["2026-T3", "2026-T4"] },
    });
  });

  it("tecnologia/periodo combinados con desde/hasta producen las dos formas de restriccion a la vez (no son alternativas entre si)", () => {
    expect(
      construirWhereFiltrosExportacion({ periodo: ["2026-T4"], desde: "2026-10-01", hasta: "2026-12-31" }),
    ).toEqual({
      periodo: { in: ["2026-T4"] },
      createdAt: { gte: new Date("2026-10-01T00:00:00.000Z"), lte: new Date("2026-12-31T23:59:59.999Z") },
    });
  });
});
