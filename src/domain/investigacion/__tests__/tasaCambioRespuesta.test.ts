import { describe, expect, it } from "vitest";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../anonimizacion";
import {
  TASA_CAMBIO_RESPUESTA_RULE_VERSION,
  calcularTasaCambioRespuesta,
  type RegistroRespuestaCambio,
} from "../tasaCambioRespuesta";

function registros(
  // [orgAnonimaId, preguntaCodigo, cambiada]
  filas: ReadonlyArray<readonly [string, string, boolean]>,
): RegistroRespuestaCambio[] {
  return filas.map(([orgAnonimaId, preguntaCodigo, cambiada]) => ({ orgAnonimaId, preguntaCodigo, cambiada }));
}

function orgsParaPregunta(n: number, preguntaCodigo: string, cambiadaCount: number): RegistroRespuestaCambio[] {
  return Array.from({ length: n }, (_, i) => ({
    orgAnonimaId: `org_${i}`,
    preguntaCodigo,
    cambiada: i < cambiadaCount,
  }));
}

describe("TASA_CAMBIO_RESPUESTA_RULE_VERSION -- caracterizacion", () => {
  it("version de regla es estable", () => {
    expect(TASA_CAMBIO_RESPUESTA_RULE_VERSION).toBe("investigacion-tasa-cambio-respuesta-v1");
  });
});

describe("calcularTasaCambioRespuesta -- fallar cerrado (k-anonimato) por pregunta", () => {
  it("no publica la tasa de una pregunta con menos organizaciones que el umbral", () => {
    const entrada = orgsParaPregunta(19, "Q1", 5);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: false });
    expect(resultado.totalRespuestasPorPregunta.get("Q1")).toBe(19);
  });

  it("publica la tasa de una pregunta que alcanza el umbral por defecto (20 organizaciones)", () => {
    const entrada = orgsParaPregunta(20, "Q1", 5);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 5 / 20 });
  });

  it("evalua cada pregunta de forma independiente -- una puede publicarse y otra no", () => {
    const entrada = [...orgsParaPregunta(20, "Q1", 4), ...orgsParaPregunta(10, "Q2", 2)];
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 4 / 20 });
    expect(resultado.tasaPorPregunta.get("Q2")).toEqual({ publicable: false });
  });

  it("respeta un umbral personalizado", () => {
    const entrada = orgsParaPregunta(5, "Q1", 1);
    const resultado = calcularTasaCambioRespuesta(entrada, 5);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 1 / 5 });
  });

  it("usa el umbral por defecto (20) cuando no se pasa explicitamente", () => {
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
    const entrada = orgsParaPregunta(20, "Q1", 0);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")?.publicable).toBe(true);
  });

  it("una organizacion con varias respuestas a la misma pregunta solo cuenta una vez para el umbral", () => {
    const entrada = registros([
      ["org_unica", "Q1", true],
      ["org_unica", "Q1", false],
      ["org_unica", "Q1", true],
    ]);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: false });
  });
});

describe("calcularTasaCambioRespuesta -- calculo y conteos", () => {
  it("calcula correctamente la proporcion de cambiada=true sobre el total de respuestas", () => {
    const entrada = orgsParaPregunta(20, "Q3", 7);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q3")).toEqual({ publicable: true, valor: 7 / 20 });
  });

  it("tasa 0 cuando nadie cambio su respuesta para una pregunta publicable", () => {
    const entrada = orgsParaPregunta(20, "Q1", 0);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 0 });
  });

  it("tasa 1 cuando todos cambiaron su respuesta para una pregunta publicable", () => {
    const entrada = orgsParaPregunta(20, "Q1", 20);
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 1 });
  });

  it("con cero registros devuelve mapas vacios, sin lanzar", () => {
    const resultado = calcularTasaCambioRespuesta([]);
    expect(resultado.tasaPorPregunta.size).toBe(0);
    expect(resultado.totalRespuestasPorPregunta.size).toBe(0);
  });

  it("agrupa correctamente varias preguntas distintas en el mismo lote de entrada", () => {
    const entrada = [
      ...orgsParaPregunta(20, "Q1", 3),
      ...orgsParaPregunta(25, "Q2", 10),
      ...orgsParaPregunta(30, "Q7", 0),
    ];
    const resultado = calcularTasaCambioRespuesta(entrada);
    expect(resultado.tasaPorPregunta.size).toBe(3);
    expect(resultado.totalRespuestasPorPregunta.get("Q1")).toBe(20);
    expect(resultado.totalRespuestasPorPregunta.get("Q2")).toBe(25);
    expect(resultado.totalRespuestasPorPregunta.get("Q7")).toBe(30);
    expect(resultado.tasaPorPregunta.get("Q2")).toEqual({ publicable: true, valor: 10 / 25 });
  });
});
