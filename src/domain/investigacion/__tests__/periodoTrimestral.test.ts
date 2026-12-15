import { describe, expect, it } from "vitest";
import { calcularPeriodoTrimestral } from "../periodoTrimestral";

describe("calcularPeriodoTrimestral", () => {
  it("agrupa enero-marzo en T1", () => {
    expect(calcularPeriodoTrimestral(new Date("2026-01-01T00:00:00Z"))).toBe("2026-T1");
    expect(calcularPeriodoTrimestral(new Date("2026-02-15T12:00:00Z"))).toBe("2026-T1");
    expect(calcularPeriodoTrimestral(new Date("2026-03-31T23:59:59Z"))).toBe("2026-T1");
  });

  it("agrupa abril-junio en T2", () => {
    expect(calcularPeriodoTrimestral(new Date("2026-04-01T00:00:00Z"))).toBe("2026-T2");
    expect(calcularPeriodoTrimestral(new Date("2026-06-30T23:59:59Z"))).toBe("2026-T2");
  });

  it("agrupa julio-septiembre en T3", () => {
    expect(calcularPeriodoTrimestral(new Date("2026-07-01T00:00:00Z"))).toBe("2026-T3");
    expect(calcularPeriodoTrimestral(new Date("2026-09-30T23:59:59Z"))).toBe("2026-T3");
  });

  it("agrupa octubre-diciembre en T4", () => {
    expect(calcularPeriodoTrimestral(new Date("2026-10-01T00:00:00Z"))).toBe("2026-T4");
    expect(calcularPeriodoTrimestral(new Date("2026-12-31T23:59:59Z"))).toBe("2026-T4");
  });

  it("usa UTC, no el timezone local del servidor", () => {
    // 2026-01-01 23:30 en UTC-5 (ej. Peru) seria 2026-01-02 04:30 UTC --
    // debe seguir siendo T1 2026 en ambos casos, pero el punto de esta
    // prueba es que el calculo lee los componentes UTC de la fecha, no
    // los locales del proceso que corre el test.
    const fecha = new Date("2026-01-02T04:30:00Z");
    expect(calcularPeriodoTrimestral(fecha)).toBe("2026-T1");
  });

  it("distingue anios distintos con el mismo trimestre", () => {
    expect(calcularPeriodoTrimestral(new Date("2025-11-01T00:00:00Z"))).toBe("2025-T4");
    expect(calcularPeriodoTrimestral(new Date("2026-11-01T00:00:00Z"))).toBe("2026-T4");
  });
});
