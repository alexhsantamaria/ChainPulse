// Pruebas (sin DB, sin jsdom) -- accesibilidadPollingCoberturaKpi.ts
// (incremento de accesibilidad, 2026-12-13). Funciones puras, sin
// fetch/temporizadores: se prueban aisladas, sin montar
// ImportadorCoberturaWizard.tsx ni simular el paso del tiempo real.
import { describe, expect, it } from "vitest";
import {
  calcularFaseResultadoImportacionCobertura,
  debeAnunciarNuevaFase,
  mensajeAnuncioFaseResultadoImportacionCobertura,
} from "../accesibilidadPollingCoberturaKpi";

describe("calcularFaseResultadoImportacionCobertura", () => {
  it("null/undefined (todavia no llego ninguna respuesta del polling) -- pendiente", () => {
    expect(calcularFaseResultadoImportacionCobertura(null)).toBe("pendiente");
    expect(calcularFaseResultadoImportacionCobertura(undefined)).toBe("pendiente");
  });

  it("PENDIENTE_REVISION -- pendiente", () => {
    expect(calcularFaseResultadoImportacionCobertura({ estado: "PENDIENTE_REVISION" })).toBe("pendiente");
  });

  it("ERROR -- error (sin importar procesadaEn)", () => {
    expect(calcularFaseResultadoImportacionCobertura({ estado: "ERROR", procesadaEn: null })).toBe("error");
  });

  it("CONFIRMADA con procesadaEn -- ok", () => {
    expect(calcularFaseResultadoImportacionCobertura({ estado: "CONFIRMADA", procesadaEn: "2026-12-13T00:00:00.000Z" })).toBe(
      "ok",
    );
  });

  it("CONFIRMADA SIN procesadaEn todavia (job en curso) -- sigue pendiente, NUNCA ok de forma prematura", () => {
    expect(calcularFaseResultadoImportacionCobertura({ estado: "CONFIRMADA", procesadaEn: null })).toBe("pendiente");
  });

  it("DESCARTADA -- pendiente (mismo criterio que el useEffect original: nunca corta el polling por este estado)", () => {
    expect(calcularFaseResultadoImportacionCobertura({ estado: "DESCARTADA" })).toBe("pendiente");
  });
});

describe("debeAnunciarNuevaFase", () => {
  it("nunca anuncia mientras la fase sigue pendiente, aunque la fase anterior sea null (primer poll)", () => {
    expect(debeAnunciarNuevaFase(null, "pendiente")).toBe(false);
    expect(debeAnunciarNuevaFase("pendiente", "pendiente")).toBe(false);
  });

  it("anuncia la PRIMERA vez que se llega a un estado terminal (error u ok)", () => {
    expect(debeAnunciarNuevaFase("pendiente", "error")).toBe(true);
    expect(debeAnunciarNuevaFase("pendiente", "ok")).toBe(true);
    expect(debeAnunciarNuevaFase(null, "error")).toBe(true);
  });

  it("NUNCA repite el mismo anuncio -- misma fase terminal en polls sucesivos no vuelve a anunciar (evita el anuncio cada 2.5s)", () => {
    expect(debeAnunciarNuevaFase("error", "error")).toBe(false);
    expect(debeAnunciarNuevaFase("ok", "ok")).toBe(false);
  });
});

describe("mensajeAnuncioFaseResultadoImportacionCobertura", () => {
  it("arma el texto del anuncio por fase", () => {
    expect(mensajeAnuncioFaseResultadoImportacionCobertura("error")).toBe("La importación terminó en error.");
    expect(mensajeAnuncioFaseResultadoImportacionCobertura("ok")).toBe("Importación procesada correctamente.");
    expect(mensajeAnuncioFaseResultadoImportacionCobertura("pendiente")).toBe("");
  });
});
