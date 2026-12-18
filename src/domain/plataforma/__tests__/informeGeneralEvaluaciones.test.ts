import { describe, expect, it } from "vitest";
import {
  construirResumenIdentificacion,
  normalizarConteo,
  type GrupoCrudo,
} from "../informeGeneralEvaluaciones";

describe("construirResumenIdentificacion", () => {
  it("deriva noIdentificadas por resta y calcula el porcentaje", () => {
    const resumen = construirResumenIdentificacion(120, 45);
    expect(resumen).toEqual({
      totalEvaluaciones: 120,
      identificadas: 45,
      noIdentificadas: 75,
      porcentajeIdentificadas: 37.5,
    });
  });

  it("con 0 evaluaciones totales, el porcentaje es 0 (nunca NaN)", () => {
    const resumen = construirResumenIdentificacion(0, 0);
    expect(resumen.porcentajeIdentificadas).toBe(0);
  });
});

describe("normalizarConteo", () => {
  it("convierte valor null a 'Sin especificar', nunca lo descarta", () => {
    const grupos: GrupoCrudo[] = [
      { valor: "Manufactura", total: 8 },
      { valor: null, total: 2 },
    ];
    const resultado = normalizarConteo(grupos);
    expect(resultado).toEqual([
      { valor: "Manufactura", total: 8, porcentaje: 80 },
      { valor: "Sin especificar", total: 2, porcentaje: 20 },
    ]);
  });

  it("un string vacio tambien cuenta como 'Sin especificar'", () => {
    const resultado = normalizarConteo([{ valor: "", total: 1 }]);
    expect(resultado[0]!.valor).toBe("Sin especificar");
  });

  it("ordena de mayor a menor total; empates se ordenan alfabeticamente", () => {
    const grupos: GrupoCrudo[] = [
      { valor: "Retail", total: 5 },
      { valor: "Manufactura", total: 5 },
      { valor: "Logística", total: 9 },
    ];
    const resultado = normalizarConteo(grupos);
    expect(resultado.map((r) => r.valor)).toEqual(["Logística", "Manufactura", "Retail"]);
  });

  it("con una lista vacia, no rompe (0 evaluaciones identificadas todavia)", () => {
    expect(normalizarConteo([])).toEqual([]);
  });
});
