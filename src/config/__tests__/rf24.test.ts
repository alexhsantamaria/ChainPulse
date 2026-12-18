// Pruebas -- src/config/rf24.ts (RF24 PR-B): defaults, override por
// variable de entorno, y fallo seguro ante un valor invalido.
//
// LIMITE_SOLICITUD_DERECHOS_ORIGEN / LIMITE_CONFIRMAR_DERECHOS_ORIGEN son
// constantes de MODULO (se leen una sola vez al cargar el modulo, igual
// criterio que el resto de LIMITE_* del proyecto en huella.ts) -- probar
// un valor de entorno distinto para ellas exige vi.resetModules() +
// reimportar. obtenerVersionClaveActivaRf24() en cambio lee la variable
// en CADA llamada (a proposito -- ver su propio comentario en rf24.ts),
// asi que no necesita resetModules().
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VARIABLES = [
  "RF24_LIMITE_SOLICITUD_ORIGEN_POR_HORA",
  "RF24_LIMITE_CONFIRMAR_ORIGEN_POR_HORA",
  "RF24_TOKEN_KEY_VERSION_ACTIVA",
  "RF24_CANAL_SOPORTE_HABILITADO",
] as const;

let respaldo: Record<string, string | undefined> = {};

beforeEach(() => {
  respaldo = {};
  for (const variable of VARIABLES) {
    respaldo[variable] = process.env[variable];
    delete process.env[variable];
  }
  vi.resetModules();
});

afterEach(() => {
  for (const variable of VARIABLES) {
    if (respaldo[variable] === undefined) delete process.env[variable];
    else process.env[variable] = respaldo[variable];
  }
  vi.resetModules();
});

describe("config/rf24", () => {
  it("valores por defecto (v5 Seccion 15) cuando no hay variables de entorno", async () => {
    const { LIMITE_SOLICITUD_DERECHOS_ORIGEN, LIMITE_CONFIRMAR_DERECHOS_ORIGEN, obtenerVersionClaveActivaRf24 } =
      await import("../rf24");
    expect(LIMITE_SOLICITUD_DERECHOS_ORIGEN).toBe(10);
    expect(LIMITE_CONFIRMAR_DERECHOS_ORIGEN).toBe(20);
    expect(obtenerVersionClaveActivaRf24()).toBe(1);
  });

  it("respeta el override por variable de entorno (constantes de modulo)", async () => {
    process.env.RF24_LIMITE_SOLICITUD_ORIGEN_POR_HORA = "7";
    process.env.RF24_LIMITE_CONFIRMAR_ORIGEN_POR_HORA = "15";
    const { LIMITE_SOLICITUD_DERECHOS_ORIGEN, LIMITE_CONFIRMAR_DERECHOS_ORIGEN } = await import("../rf24");
    expect(LIMITE_SOLICITUD_DERECHOS_ORIGEN).toBe(7);
    expect(LIMITE_CONFIRMAR_DERECHOS_ORIGEN).toBe(15);
  });

  it("obtenerVersionClaveActivaRf24() respeta el override en cada llamada (sin resetModules)", async () => {
    const { obtenerVersionClaveActivaRf24 } = await import("../rf24");
    expect(obtenerVersionClaveActivaRf24()).toBe(1);
    process.env.RF24_TOKEN_KEY_VERSION_ACTIVA = "3";
    expect(obtenerVersionClaveActivaRf24()).toBe(3);
  });

  it("falla de forma explicita ante un valor no entero o no positivo", async () => {
    process.env.RF24_TOKEN_KEY_VERSION_ACTIVA = "no-es-un-numero";
    const { obtenerVersionClaveActivaRf24 } = await import("../rf24");
    expect(() => obtenerVersionClaveActivaRf24()).toThrow(/entero positivo/);

    process.env.RF24_TOKEN_KEY_VERSION_ACTIVA = "0";
    expect(() => obtenerVersionClaveActivaRf24()).toThrow(/entero positivo/);

    process.env.RF24_TOKEN_KEY_VERSION_ACTIVA = "-1";
    expect(() => obtenerVersionClaveActivaRf24()).toThrow(/entero positivo/);
  });
});

describe("config/rf24 -- canalSoporteHabilitado (PR-D, gate del canal SOLICITUD_SOPORTE, Seccion 14)", () => {
  it("deshabilitado por defecto (fail-closed) sin variable de entorno", async () => {
    const { canalSoporteHabilitado } = await import("../rf24");
    expect(canalSoporteHabilitado()).toBe(false);
  });

  it("deshabilitado ante cualquier valor que no sea exactamente la cadena 'true' (nunca truthy laxo)", async () => {
    const { canalSoporteHabilitado } = await import("../rf24");
    for (const valor of ["1", "yes", "TRUE", "True", ""]) {
      process.env.RF24_CANAL_SOPORTE_HABILITADO = valor;
      expect(canalSoporteHabilitado()).toBe(false);
    }
  });

  it("habilitado unicamente con RF24_CANAL_SOPORTE_HABILITADO=\"true\" exacto", async () => {
    process.env.RF24_CANAL_SOPORTE_HABILITADO = "true";
    const { canalSoporteHabilitado } = await import("../rf24");
    expect(canalSoporteHabilitado()).toBe(true);
  });
});
