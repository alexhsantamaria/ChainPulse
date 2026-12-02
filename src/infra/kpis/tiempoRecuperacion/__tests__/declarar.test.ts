import { describe, expect, it } from "vitest";
import { calcularDesdeIncidentesTiempoRecuperacion, parsearPeriodoTiempoRecuperacion } from "../declarar";

describe("parsearPeriodoTiempoRecuperacion", () => {
  it("acepta un periodo inclusivo y construye el limite exclusivo", () => {
    const resultado = parsearPeriodoTiempoRecuperacion({ cadenaId: " cadena-1 ", periodoInicio: "2026-12-01", periodoFin: "2026-12-31" });
    expect(resultado).toMatchObject({ ok: true, cadenaId: "cadena-1" });
    if (!resultado.ok) return;
    expect(resultado.inicio.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(resultado.finExclusivo.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it.each([
    { entrada: {}, descripcion: "faltan campos" },
    { entrada: { cadenaId: "c", periodoInicio: "2026-02-30", periodoFin: "2026-03-01" }, descripcion: "fecha inexistente" },
    { entrada: { cadenaId: "c", periodoInicio: "2026-12-02", periodoFin: "2026-12-01" }, descripcion: "orden invertido" },
  ])("rechaza datos invalidos: $descripcion", ({ entrada }) => {
    expect(parsearPeriodoTiempoRecuperacion(entrada)).toEqual({ ok: false, error: "DATOS_INVALIDOS" });
  });
});

describe("calcularDesdeIncidentesTiempoRecuperacion", () => {
  it("promedia horas y excluye incidentes sin recuperacion", () => {
    const resultado = calcularDesdeIncidentesTiempoRecuperacion([
      { referencia: "INC-1", interrumpioEn: new Date("2026-12-01T10:00:00Z"), recuperadoEn: new Date("2026-12-01T12:00:00Z") },
      { referencia: "INC-2", interrumpioEn: new Date("2026-12-02T10:00:00Z"), recuperadoEn: new Date("2026-12-02T14:00:00Z") },
      { referencia: "INC-3", interrumpioEn: new Date("2026-12-03T10:00:00Z"), recuperadoEn: null },
    ]);
    expect(resultado).toMatchObject({ valor: 3, numerador: 6, denominador: 2, filasEvaluadas: 2, filasExcluidas: 1 });
  });

  it("no convierte la ausencia de incidentes evaluables en cero", () => {
    expect(calcularDesdeIncidentesTiempoRecuperacion([]).valor).toBeNull();
  });
});
