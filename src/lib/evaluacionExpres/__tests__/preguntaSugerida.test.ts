// Pruebas unitarias -- helpers puros del formulario de captura de
// PreguntaSugerida posterior al resultado (Incremento 6, I6-01/I6-02).
import { describe, expect, it } from "vitest";
import {
  construirPayloadPreguntaSugerida,
  LONGITUD_MAXIMA_DECISION_AYUDA,
  LONGITUD_MAXIMA_ROL_SUGERIDO,
  LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA,
  RAZONES_PREGUNTA_SUGERIDA,
} from "../preguntaSugerida";

describe("RAZONES_PREGUNTA_SUGERIDA -- catalogo reutilizado del esquema del servidor", () => {
  it("expone exactamente las 6 razones del contrato vigente, en el mismo orden", () => {
    expect(RAZONES_PREGUNTA_SUGERIDA).toEqual([
      "RIESGO",
      "DEPENDENCIA",
      "COORDINACION",
      "DESEMPENO",
      "SECTOR",
      "OTRA",
    ]);
  });
});

describe("limites de longitud -- derivados del esquema del servidor, nunca redefinidos", () => {
  it("coinciden con los limites reales de ./schema.ts (500/200/1000)", () => {
    expect(LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA).toBe(500);
    expect(LONGITUD_MAXIMA_ROL_SUGERIDO).toBe(200);
    expect(LONGITUD_MAXIMA_DECISION_AYUDA).toBe(1000);
  });
});

describe("construirPayloadPreguntaSugerida", () => {
  it("texto vacio -- devuelve null (validacion local, nunca hace fetch el llamador)", () => {
    expect(
      construirPayloadPreguntaSugerida({ texto: "", razon: "RIESGO", rolSugerido: "", decisionAyuda: "" }),
    ).toBeNull();
  });

  it("texto solo con espacios -- devuelve null", () => {
    expect(
      construirPayloadPreguntaSugerida({ texto: "   \n  ", razon: "RIESGO", rolSugerido: "", decisionAyuda: "" }),
    ).toBeNull();
  });

  it("texto valido, sin opcionales -- devuelve EXACTAMENTE {texto, razon}, nunca mas claves", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "  ¿Por qué no preguntan por el lead time real?  ",
      razon: "DEPENDENCIA",
      rolSugerido: "",
      decisionAyuda: "",
    });
    expect(payload).not.toBeNull();
    expect(payload).toEqual({ texto: "¿Por qué no preguntan por el lead time real?", razon: "DEPENDENCIA" });
    expect(Object.keys(payload!).sort()).toEqual(["razon", "texto"]);
  });

  it("rolSugerido/decisionAyuda con solo espacios -- se omiten igual que si estuvieran vacios", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "texto valido",
      razon: "SECTOR",
      rolSugerido: "   ",
      decisionAyuda: "  \t ",
    });
    expect(Object.keys(payload!).sort()).toEqual(["razon", "texto"]);
  });

  it("rolSugerido/decisionAyuda presentes -- se incluyen recortados", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "texto valido",
      razon: "OTRA",
      rolSugerido: "  Logística  ",
      decisionAyuda: "  Negociar con el proveedor  ",
    });
    expect(payload).toEqual({
      texto: "texto valido",
      razon: "OTRA",
      rolSugerido: "Logística",
      decisionAyuda: "Negociar con el proveedor",
    });
  });

  it("evaluacionExpresV2Id presente -- se incluye recortado", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "texto valido",
      razon: "RIESGO",
      rolSugerido: "",
      decisionAyuda: "",
      evaluacionExpresV2Id: "  eval-123  ",
    });
    expect(payload).toEqual({ texto: "texto valido", razon: "RIESGO", evaluacionExpresV2Id: "eval-123" });
  });

  it("evaluacionExpresV2Id ausente -- nunca aparece como clave (ni siquiera undefined)", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "texto valido",
      razon: "RIESGO",
      rolSugerido: "",
      decisionAyuda: "",
    });
    expect("evaluacionExpresV2Id" in payload!).toBe(false);
  });

  it("nunca produce las claves prohibidas, cualquiera sea la entrada", () => {
    const payload = construirPayloadPreguntaSugerida({
      texto: "texto valido",
      razon: "RIESGO",
      rolSugerido: "rol",
      decisionAyuda: "decision",
      evaluacionExpresV2Id: "eval-1",
    });
    for (const campoProhibido of ["estado", "curadorId", "contextoSnapshot", "tenantId"]) {
      expect(payload).not.toHaveProperty(campoProhibido);
    }
  });
});
