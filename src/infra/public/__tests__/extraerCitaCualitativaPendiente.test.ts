// Pruebas -- extraerCitaCualitativaPendiente() (I6-24/I6-25).
import { describe, expect, it } from "vitest";
import {
  CODIGO_PREGUNTA_CITA_CUALITATIVA,
  extraerCitaCualitativaPendiente,
} from "../extraerCitaCualitativaPendiente";

describe("extraerCitaCualitativaPendiente", () => {
  it("devuelve null si la pregunta de citas cualitativas no existe en esta version del cuestionario", () => {
    const resultado = extraerCitaCualitativaPendiente(
      [{ id: "p1", codigo: "Q1" }],
      [{ preguntaVersionId: "p1", contextoLibre: "algo" }],
    );

    expect(resultado).toBeNull();
  });

  it("devuelve el texto libre cuando la pregunta existe y fue respondida con contextoLibre", () => {
    const resultado = extraerCitaCualitativaPendiente(
      [{ id: "p8", codigo: CODIGO_PREGUNTA_CITA_CUALITATIVA }],
      [{ preguntaVersionId: "p8", contextoLibre: "el proveedor no avisó a tiempo" }],
    );

    expect(resultado).toBe("el proveedor no avisó a tiempo");
  });

  it("devuelve null si la pregunta existe pero esta evaluacion no la respondio", () => {
    const resultado = extraerCitaCualitativaPendiente(
      [{ id: "p8", codigo: CODIGO_PREGUNTA_CITA_CUALITATIVA }],
      [],
    );

    expect(resultado).toBeNull();
  });

  it("devuelve null si la respuesta existe pero sin contextoLibre (ej. noSabe=true)", () => {
    const resultado = extraerCitaCualitativaPendiente(
      [{ id: "p8", codigo: CODIGO_PREGUNTA_CITA_CUALITATIVA }],
      [{ preguntaVersionId: "p8", contextoLibre: null }],
    );

    expect(resultado).toBeNull();
  });
});
