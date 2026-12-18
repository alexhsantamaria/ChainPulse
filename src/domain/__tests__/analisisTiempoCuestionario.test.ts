import { describe, expect, it } from "vitest";
import { calcularResumenTiempoCuestionario } from "../analisisTiempoCuestionario";

function hace(segundos: number, desde: Date): Date {
  return new Date(desde.getTime() + segundos * 1000);
}

describe("calcularResumenTiempoCuestionario", () => {
  it("sin ninguna evaluacion, devuelve un resumen vacio y honesto (nunca un numero inventado)", () => {
    expect(calcularResumenTiempoCuestionario([])).toEqual({
      totalCompletadas: 0,
      medianaSegundos: null,
      p90Segundos: null,
      minSegundos: null,
      maxSegundos: null,
      dentroDelRango6090: 0,
      porcentajeDentroDelRango: null,
    });
  });

  it("ignora evaluaciones sin completar (completadaEn null)", () => {
    const inicio = new Date("2026-12-17T10:00:00.000Z");
    const resumen = calcularResumenTiempoCuestionario([
      { createdAt: inicio, completadaEn: null },
      { createdAt: inicio, completadaEn: null },
    ]);
    expect(resumen.totalCompletadas).toBe(0);
  });

  it("con una sola evaluacion completada en 75s, la mediana es exactamente 75 y cae dentro del rango 60-90", () => {
    const inicio = new Date("2026-12-17T10:00:00.000Z");
    const resumen = calcularResumenTiempoCuestionario([{ createdAt: inicio, completadaEn: hace(75, inicio) }]);
    expect(resumen.totalCompletadas).toBe(1);
    expect(resumen.medianaSegundos).toBe(75);
    expect(resumen.minSegundos).toBe(75);
    expect(resumen.maxSegundos).toBe(75);
    expect(resumen.dentroDelRango6090).toBe(1);
    expect(resumen.porcentajeDentroDelRango).toBe(100);
  });

  it("con duraciones de 30s, 75s y 200s, solo una cae dentro de 60-90 (33.33%)", () => {
    const inicio = new Date("2026-12-17T10:00:00.000Z");
    const resumen = calcularResumenTiempoCuestionario([
      { createdAt: inicio, completadaEn: hace(30, inicio) },
      { createdAt: inicio, completadaEn: hace(75, inicio) },
      { createdAt: inicio, completadaEn: hace(200, inicio) },
    ]);
    expect(resumen.totalCompletadas).toBe(3);
    expect(resumen.medianaSegundos).toBe(75);
    expect(resumen.minSegundos).toBe(30);
    expect(resumen.maxSegundos).toBe(200);
    expect(resumen.dentroDelRango6090).toBe(1);
    expect(resumen.porcentajeDentroDelRango).toBeCloseTo(33.333, 2);
  });

  it("los limites 60 y 90 cuentan como dentro del rango (inclusivos)", () => {
    const inicio = new Date("2026-12-17T10:00:00.000Z");
    const resumen = calcularResumenTiempoCuestionario([
      { createdAt: inicio, completadaEn: hace(60, inicio) },
      { createdAt: inicio, completadaEn: hace(90, inicio) },
      { createdAt: inicio, completadaEn: hace(59.9, inicio) },
      { createdAt: inicio, completadaEn: hace(90.1, inicio) },
    ]);
    expect(resumen.dentroDelRango6090).toBe(2);
  });

  it("ignora defensivamente una duracion negativa (completadaEn antes que createdAt)", () => {
    const inicio = new Date("2026-12-17T10:00:00.000Z");
    const resumen = calcularResumenTiempoCuestionario([
      { createdAt: inicio, completadaEn: hace(-5, inicio) },
      { createdAt: inicio, completadaEn: hace(75, inicio) },
    ]);
    expect(resumen.totalCompletadas).toBe(1);
    expect(resumen.medianaSegundos).toBe(75);
  });
});
