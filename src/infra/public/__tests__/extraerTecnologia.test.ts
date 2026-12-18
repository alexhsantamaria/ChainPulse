import { describe, expect, it } from "vitest";
import { extraerTecnologia } from "../extraerTecnologia";
import type { PreguntaVersionDb, RespuestaDb } from "../construirRespuestasV2";

function pregunta(overrides: Partial<PreguntaVersionDb> = {}): PreguntaVersionDb {
  return {
    id: "preg-otra",
    codigo: "Q1",
    dimension: "ALINEACION",
    esNoPuntuable: false,
    opciones: [],
    ...overrides,
  };
}

function respuesta(overrides: Partial<RespuestaDb> = {}): RespuestaDb {
  return {
    id: "resp-1",
    preguntaVersionId: "preg-otra",
    opcionSeleccionada: null,
    noSabe: false,
    ...overrides,
  };
}

describe("extraerTecnologia", () => {
  it("devuelve el codigo cerrado cuando Q5-fuente fue respondida", () => {
    const preguntas = [
      pregunta({ id: "preg-q5-fuente", codigo: "Q5-fuente", esNoPuntuable: true }),
      pregunta({ id: "preg-q5", codigo: "Q5" }),
    ];
    const respuestas = [
      respuesta({ preguntaVersionId: "preg-q5-fuente", opcionSeleccionada: "sap_erp" }),
    ];
    expect(extraerTecnologia(preguntas, respuestas)).toBe("sap_erp");
  });

  it("devuelve null si Q5-fuente no existe en esta CuestionarioVersion", () => {
    const preguntas = [pregunta({ id: "preg-q1", codigo: "Q1" })];
    expect(extraerTecnologia(preguntas, [])).toBeNull();
  });

  it("devuelve null si Q5-fuente existe pero no fue respondida (subpregunta no puntuable, opcional)", () => {
    const preguntas = [pregunta({ id: "preg-q5-fuente", codigo: "Q5-fuente", esNoPuntuable: true })];
    expect(extraerTecnologia(preguntas, [])).toBeNull();
  });

  it("devuelve null si la Respuesta existe pero opcionSeleccionada es null", () => {
    const preguntas = [pregunta({ id: "preg-q5-fuente", codigo: "Q5-fuente", esNoPuntuable: true })];
    const respuestas = [
      respuesta({ preguntaVersionId: "preg-q5-fuente", opcionSeleccionada: null, noSabe: true }),
    ];
    expect(extraerTecnologia(preguntas, respuestas)).toBeNull();
  });

  it("no se confunde con otras respuestas de la misma evaluacion", () => {
    const preguntas = [
      pregunta({ id: "preg-q5", codigo: "Q5" }),
      pregunta({ id: "preg-q5-fuente", codigo: "Q5-fuente", esNoPuntuable: true }),
    ];
    const respuestas = [
      respuesta({ preguntaVersionId: "preg-q5", opcionSeleccionada: "opcion-q5-normal" }),
      respuesta({ preguntaVersionId: "preg-q5-fuente", opcionSeleccionada: "wms_tms_aps" }),
    ];
    expect(extraerTecnologia(preguntas, respuestas)).toBe("wms_tms_aps");
  });
});
