// Pruebas -- crearSolicitudDerechosSchema (RF24 PR-B). La coherencia
// tipo/alcanceRetiro probada aca es un ESPEJO de la CHECK constraint real
// "alcance_retiro_coherente" (migracion de tabla de PR-A) -- defensa en
// profundidad, nunca el unico guardian (ver cabecera de schema.ts).
import { describe, expect, it } from "vitest";
import { crearSolicitudDerechosSchema } from "../schema";

function base() {
  return { evaluacionId: "eval-1", correo: "persona@correo.com" };
}

describe("crearSolicitudDerechosSchema", () => {
  it("RETIRO_CONSENTIMIENTO con alcanceRetiro -- valido", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "RETIRO_CONSENTIMIENTO", alcanceRetiro: "DIAGNOSTICO" });
    expect(r.success).toBe(true);
  });

  it("RETIRO_Y_ELIMINACION con alcanceRetiro -- valido", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "RETIRO_Y_ELIMINACION", alcanceRetiro: "AMBAS_FINALIDADES" });
    expect(r.success).toBe(true);
  });

  it("ELIMINACION_CONTACTO sin alcanceRetiro -- valido", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "ELIMINACION_CONTACTO" });
    expect(r.success).toBe(true);
  });

  it("RETIRO_CONSENTIMIENTO SIN alcanceRetiro -- invalido (espejo de la CHECK)", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "RETIRO_CONSENTIMIENTO" });
    expect(r.success).toBe(false);
  });

  it("ELIMINACION_CONTACTO CON alcanceRetiro -- invalido (espejo de la CHECK)", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "ELIMINACION_CONTACTO", alcanceRetiro: "DIAGNOSTICO" });
    expect(r.success).toBe(false);
  });

  it("correo invalido -- rechazado", () => {
    const r = crearSolicitudDerechosSchema.safeParse({
      evaluacionId: "eval-1",
      correo: "no-es-un-correo",
      tipo: "ELIMINACION_CONTACTO",
    });
    expect(r.success).toBe(false);
  });

  it("tipo fuera del catalogo -- rechazado", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), tipo: "ALGO_INVENTADO" });
    expect(r.success).toBe(false);
  });

  it("evaluacionId vacio -- rechazado", () => {
    const r = crearSolicitudDerechosSchema.safeParse({ ...base(), evaluacionId: "", tipo: "ELIMINACION_CONTACTO" });
    expect(r.success).toBe(false);
  });
});
