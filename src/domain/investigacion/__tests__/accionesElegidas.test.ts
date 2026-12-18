import { describe, expect, it } from "vitest";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../anonimizacion";
import {
  ACCIONES_ELEGIDAS_RULE_VERSION,
  calcularPrevalenciaAccionesElegidas,
  construirClaveParAccion,
  type EstadoAccion,
  type PrioridadAccion,
  type RegistroAccionElegida,
} from "../accionesElegidas";

function orgsParaPar(n: number, prioridadOrigen: PrioridadAccion, estado: EstadoAccion): RegistroAccionElegida[] {
  return Array.from({ length: n }, (_, i) => ({ orgAnonimaId: `org_${i}`, prioridadOrigen, estado }));
}

describe("ACCIONES_ELEGIDAS_RULE_VERSION -- caracterizacion", () => {
  it("version de regla es estable", () => {
    expect(ACCIONES_ELEGIDAS_RULE_VERSION).toBe("investigacion-acciones-elegidas-v1");
  });
});

describe("construirClaveParAccion", () => {
  it("construye una clave legible 'prioridad->estado'", () => {
    expect(construirClaveParAccion("ALTA", "COMPLETADA")).toBe("ALTA->COMPLETADA");
  });

  it("dos combinaciones distintas producen claves distintas", () => {
    expect(construirClaveParAccion("ALTA", "COMPLETADA")).not.toBe(construirClaveParAccion("ALTA", "DESCARTADA"));
  });
});

describe("calcularPrevalenciaAccionesElegidas -- fallar cerrado (k-anonimato) por par", () => {
  it("no publica la prevalencia de un par con menos organizaciones que el umbral", () => {
    const entrada = orgsParaPar(19, "ALTA", "COMPLETADA");
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO",
    });
  });

  it("publica la prevalencia de un par que alcanza el umbral por defecto (20 organizaciones)", () => {
    const entrada = orgsParaPar(20, "ALTA", "COMPLETADA");
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")).toEqual({
      publicable: true,
      totalOrganizaciones: 20,
      totalContribuciones: 20,
    });
  });

  it("evalua cada par de forma independiente -- uno puede publicarse y otro no", () => {
    const entrada = [...orgsParaPar(20, "ALTA", "COMPLETADA"), ...orgsParaPar(10, "BAJA", "DESCARTADA")];
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")?.publicable).toBe(true);
    expect(resultado.prevalenciaPorPar.get("BAJA->DESCARTADA")?.publicable).toBe(false);
  });

  it("misma prioridad, estados distintos: se cuentan como pares independientes, nunca sumados", () => {
    const entrada = [...orgsParaPar(15, "MEDIA", "PENDIENTE"), ...orgsParaPar(15, "MEDIA", "EN_PROGRESO")];
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("MEDIA->PENDIENTE")?.publicable).toBe(false);
    expect(resultado.prevalenciaPorPar.get("MEDIA->EN_PROGRESO")?.publicable).toBe(false);
  });

  it("respeta un umbral personalizado", () => {
    const entrada = orgsParaPar(5, "ALTA", "COMPLETADA");
    const resultado = calcularPrevalenciaAccionesElegidas(entrada, 5);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")).toEqual({
      publicable: true,
      totalOrganizaciones: 5,
      totalContribuciones: 5,
    });
  });

  it("usa el umbral por defecto (20) cuando no se pasa explicitamente", () => {
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
    const entrada = orgsParaPar(20, "ALTA", "COMPLETADA");
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")?.publicable).toBe(true);
  });

  it("una organizacion con varias acciones de la misma combinacion solo cuenta una vez para el umbral", () => {
    const entrada: RegistroAccionElegida[] = [
      { orgAnonimaId: "org_unica", prioridadOrigen: "ALTA", estado: "COMPLETADA" },
      { orgAnonimaId: "org_unica", prioridadOrigen: "ALTA", estado: "COMPLETADA" },
    ];
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO",
    });
  });

  it("con cero registros devuelve un mapa vacio, sin lanzar", () => {
    const resultado = calcularPrevalenciaAccionesElegidas([]);
    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });

  it("agrupa correctamente varias combinaciones distintas en el mismo lote de entrada", () => {
    const entrada = [
      ...orgsParaPar(20, "ALTA", "COMPLETADA"),
      ...orgsParaPar(25, "MEDIA", "PENDIENTE"),
      ...orgsParaPar(30, "BAJA", "DESCARTADA"),
    ];
    const resultado = calcularPrevalenciaAccionesElegidas(entrada);
    expect(resultado.prevalenciaPorPar.size).toBe(3);
    expect(resultado.prevalenciaPorPar.get("MEDIA->PENDIENTE")).toEqual({
      publicable: true,
      totalOrganizaciones: 25,
      totalContribuciones: 25,
    });
  });
});
