// Pruebas -- hashCorreoParaSolicitudDerechos (RF24 PR-B). Debe coincidir
// byte-a-byte con encode(sha256(convert_to(lower(trim(correo)),'UTF8')),'hex')
// de crear_solicitud_derechos (prisma/migrations/20261022100000_rf24_
// funciones_controladas/migration.sql) -- aca solo se prueba la parte de
// Node (normalizacion + sha256 hex), el equivalente en Postgres se prueba
// en las pruebas de integracion de PR-A/PR-B contra una base real.
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { hashCorreoParaSolicitudDerechos } from "../hashCorreo";

function shaRefencia(valor: string): string {
  return createHash("sha256").update(valor, "utf8").digest("hex");
}

describe("hashCorreoParaSolicitudDerechos", () => {
  it("normaliza a minusculas y recorta espacios antes de hashear", () => {
    const esperado = shaRefencia("persona@correo.com");
    expect(hashCorreoParaSolicitudDerechos("  Persona@Correo.com  ")).toBe(esperado);
    expect(hashCorreoParaSolicitudDerechos("PERSONA@CORREO.COM")).toBe(esperado);
    expect(hashCorreoParaSolicitudDerechos("persona@correo.com")).toBe(esperado);
  });

  it("dos correos distintos (tras normalizar) producen hashes distintos", () => {
    expect(hashCorreoParaSolicitudDerechos("a@correo.com")).not.toBe(hashCorreoParaSolicitudDerechos("b@correo.com"));
  });

  it("produce exactamente 64 caracteres hexadecimales (formato de tokenHash/correoHash)", () => {
    const hash = hashCorreoParaSolicitudDerechos("quien@correo.com");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
