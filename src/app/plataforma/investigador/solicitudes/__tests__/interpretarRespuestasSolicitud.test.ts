import { describe, expect, it } from "vitest";
import {
  interpretarRespuestaCancelacion,
  interpretarRespuestaConsultaSolicitud,
  interpretarRespuestaDescarga,
} from "../interpretarRespuestasSolicitud";

describe("interpretarRespuestaConsultaSolicitud", () => {
  it("ok -- devuelve la solicitud tal cual", () => {
    const r = interpretarRespuestaConsultaSolicitud(200, {
      ok: true,
      solicitud: { id: "s1", estado: "PROCESANDO", formato: "CSV" },
    });
    expect(r).toEqual({ tipo: "ok", solicitud: { id: "s1", estado: "PROCESANDO", formato: "CSV" } });
  });

  it("404 -- mensaje especifico de no disponible", () => {
    const r = interpretarRespuestaConsultaSolicitud(404, { ok: false, error: "SOLICITUD_NO_DISPONIBLE" });
    expect(r).toEqual({ tipo: "error", mensaje: "Esta solicitud ya no está disponible." });
  });

  it("500 -- mensaje generico de servicio", () => {
    const r = interpretarRespuestaConsultaSolicitud(500, null);
    expect(r.tipo).toBe("error");
  });
});

describe("interpretarRespuestaCancelacion", () => {
  it("ok -- devuelve la solicitud CANCELADA", () => {
    const r = interpretarRespuestaCancelacion(200, {
      ok: true,
      solicitud: { id: "s1", estado: "CANCELADA", formato: "CSV" },
    });
    expect(r).toEqual({ tipo: "ok", solicitud: { id: "s1", estado: "CANCELADA", formato: "CSV" } });
  });

  it("409 SOLICITUD_ESTADO_TERMINAL -- mensaje especifico sobre contrato de cancelacion", () => {
    const r = interpretarRespuestaCancelacion(409, { ok: false, error: "SOLICITUD_ESTADO_TERMINAL" });
    expect(r).toEqual({ tipo: "error", mensaje: "Esta solicitud ya no se puede cancelar (cambió de estado)." });
  });

  it("404 -- mensaje de no disponible", () => {
    const r = interpretarRespuestaCancelacion(404, { ok: false, error: "SOLICITUD_NO_DISPONIBLE" });
    expect(r).toEqual({ tipo: "error", mensaje: "Esta solicitud ya no está disponible." });
  });
});

describe("interpretarRespuestaDescarga", () => {
  it("ok -- devuelve la url firmada", () => {
    const r = interpretarRespuestaDescarga(200, { ok: true, descarga: { url: "https://r2.example/firmada" } });
    expect(r).toEqual({ tipo: "descargar", url: "https://r2.example/firmada" });
  });

  it("404 -- 'no disponible o expirado', nunca el codigo crudo", () => {
    const r = interpretarRespuestaDescarga(404, { ok: false });
    expect(r).toEqual({ tipo: "error", mensaje: "El archivo no está disponible o ya expiró." });
  });

  it("503 -- 'indisponibilidad temporal'", () => {
    const r = interpretarRespuestaDescarga(503, { ok: false });
    expect(r).toEqual({
      tipo: "error",
      mensaje: "Descarga no disponible temporalmente. Intentá de nuevo en unos minutos.",
    });
  });

  it("ok:true pero sin url (forma inesperada) -- se trata como error, nunca navega a undefined", () => {
    const r = interpretarRespuestaDescarga(200, { ok: true });
    expect(r.tipo).toBe("error");
  });
});
