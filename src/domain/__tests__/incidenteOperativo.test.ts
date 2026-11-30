import { describe, expect, it } from "vitest";
import { normalizarReferenciaIncidente, validarIncidenteOperativo } from "../incidenteOperativo";

const BASE = {
  cadenaId: "cadena-1",
  referencia: " INC  001 ",
  titulo: " Corte de energía ",
  ocurrioEn: "2026-11-30T10:00:00.000Z",
};

describe("incidenteOperativo", () => {
  it("normaliza la referencia para identidad estable", () => {
    expect(normalizarReferenciaIncidente(" INC   001 ")).toBe("inc 001");
  });

  it("acepta un incidente abierto y conserva hitos faltantes como null", () => {
    const resultado = validarIncidenteOperativo(BASE);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.datos.referenciaClave).toBe("inc 001");
      expect(resultado.datos.detectadoEn).toBeNull();
    }
  });

  it("rechaza deteccion anterior a ocurrencia", () => {
    expect(validarIncidenteOperativo({ ...BASE, detectadoEn: "2026-11-30T09:00:00.000Z" })).toEqual({
      ok: false,
      error: "LINEA_TEMPORAL_INVALIDA",
    });
  });

  it("rechaza interrupcion anterior a ocurrencia", () => {
    expect(validarIncidenteOperativo({ ...BASE, interrumpioEn: "2026-11-30T09:00:00.000Z" })).toEqual({
      ok: false,
      error: "LINEA_TEMPORAL_INVALIDA",
    });
  });

  it("rechaza decision sin deteccion", () => {
    expect(validarIncidenteOperativo({ ...BASE, decididoEn: "2026-11-30T11:00:00.000Z" })).toEqual({
      ok: false,
      error: "LINEA_TEMPORAL_INVALIDA",
    });
  });

  it("rechaza recuperacion sin interrupcion", () => {
    expect(validarIncidenteOperativo({ ...BASE, recuperadoEn: "2026-11-30T12:00:00.000Z" })).toEqual({
      ok: false,
      error: "LINEA_TEMPORAL_INVALIDA",
    });
  });

  it("acepta ocurrencia e interrupcion distintas", () => {
    const resultado = validarIncidenteOperativo({
      ...BASE,
      interrumpioEn: "2026-11-30T10:30:00.000Z",
      recuperadoEn: "2026-11-30T12:00:00.000Z",
    });
    expect(resultado.ok).toBe(true);
  });
});
