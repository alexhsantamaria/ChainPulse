import { describe, expect, it } from "vitest";
import { calcularDesdeIncidentesTiempoDeteccion, parsearPeriodoTiempoDeteccion } from "../declarar";

describe("parsearPeriodoTiempoDeteccion", () => {
  it("acepta un periodo inclusivo y construye el limite exclusivo", () => {
    const resultado = parsearPeriodoTiempoDeteccion({
      cadenaId: " cadena-1 ",
      periodoInicio: "2026-11-01",
      periodoFin: "2026-11-30",
    });
    expect(resultado).toMatchObject({ ok: true, cadenaId: "cadena-1" });
    if (!resultado.ok) return;
    expect(resultado.inicio.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(resultado.finInclusivo.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(resultado.finExclusivo.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it.each([
    { entrada: {}, descripcion: "faltan campos" },
    {
      entrada: { cadenaId: "c", periodoInicio: "2026-02-30", periodoFin: "2026-03-01" },
      descripcion: "fecha inexistente",
    },
    {
      entrada: { cadenaId: "c", periodoInicio: "2026-12-02", periodoFin: "2026-12-01" },
      descripcion: "orden invertido",
    },
  ])("rechaza datos invalidos: $descripcion", ({ entrada }) => {
    expect(parsearPeriodoTiempoDeteccion(entrada)).toEqual({ ok: false, error: "DATOS_INVALIDOS" });
  });
});

describe("calcularDesdeIncidentesTiempoDeteccion", () => {
  it("promedia horas y excluye incidentes sin deteccion", () => {
    const resultado = calcularDesdeIncidentesTiempoDeteccion([
      { referencia: "INC-1", ocurrioEn: new Date("2026-11-01T10:00:00Z"), detectadoEn: new Date("2026-11-01T12:00:00Z") },
      { referencia: "INC-2", ocurrioEn: new Date("2026-11-02T10:00:00Z"), detectadoEn: new Date("2026-11-02T14:00:00Z") },
      { referencia: "INC-3", ocurrioEn: new Date("2026-11-03T10:00:00Z"), detectadoEn: null },
    ]);
    expect(resultado).toMatchObject({
      valor: 3,
      numerador: 6,
      denominador: 2,
      filasEvaluadas: 2,
      filasExcluidas: 1,
    });
  });

  it("no convierte la ausencia de incidentes evaluables en cero", () => {
    const resultado = calcularDesdeIncidentesTiempoDeteccion([]);
    expect(resultado.valor).toBeNull();
    expect(resultado.filasEvaluadas).toBe(0);
  });
});
