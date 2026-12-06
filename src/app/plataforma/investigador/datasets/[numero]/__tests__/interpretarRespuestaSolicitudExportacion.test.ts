import { describe, expect, it } from "vitest";
import { interpretarRespuestaSolicitudExportacion } from "../interpretarRespuestaSolicitudExportacion";

describe("interpretarRespuestaSolicitudExportacion", () => {
  it("202 + ok -- creada", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(202, {
      ok: true,
      solicitud: { id: "s1", estado: "PENDIENTE", formato: "CSV" },
    });
    expect(resultado).toEqual({ tipo: "creada", solicitud: { id: "s1", estado: "PENDIENTE", formato: "CSV" } });
  });

  it("200 + ok -- reutilizada (repeticion idempotente), nunca creada", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(200, {
      ok: true,
      solicitud: { id: "s1", estado: "PENDIENTE", formato: "CSV" },
    });
    expect(resultado.tipo).toBe("reutilizada");
  });

  it("409 SOLICITUD_EXPORTACION_ACTIVA -- mensaje especifico, nunca el generico", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(409, {
      ok: false,
      error: "SOLICITUD_EXPORTACION_ACTIVA",
    });
    expect(resultado).toEqual({
      tipo: "error",
      mensaje: "Ya tenés una solicitud activa para este dataset. Esperá a que termine o cancelala.",
    });
  });

  it("motivo desconocido -- mensaje generico, nunca expone el codigo crudo", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(500, { ok: false, error: "ALGO_NUEVO_NO_MAPEADO" });
    expect(resultado).toEqual({ tipo: "error", mensaje: "No se pudo enviar la solicitud. Intentá de nuevo en unos minutos." });
  });

  it("body nulo (JSON invalido) -- mensaje generico, nunca lanza", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(500, null);
    expect(resultado.tipo).toBe("error");
  });

  it("ok:true pero sin campo solicitud (forma inesperada) -- se trata como error, nunca accede a campos inexistentes", () => {
    const resultado = interpretarRespuestaSolicitudExportacion(202, { ok: true });
    expect(resultado.tipo).toBe("error");
  });
});
