// Pruebas focalizadas (Incremento 6, PR10) -- cubren exclusivamente
// validarEntradaAprovisionamiento(), la funcion pura extraida de
// main() (ver nota de cabecera del script). Nunca invoca main() ni
// construye un PrismaClient real -- eso exigiria variables de entorno
// reales, confirmacion de destino y una conexion Postgres real, fuera
// de alcance de una prueba unitaria (mismo criterio que
// restablecer-mfa-plataforma-mantenimiento.test.ts).
import { describe, expect, it } from "vitest";
import { ROLES_VALIDOS, validarEntradaAprovisionamiento } from "../aprovisionar-usuario-plataforma";

function entradaValida(rol: string): Parameters<typeof validarEntradaAprovisionamiento>[0] {
  return {
    email: "nueva-cuenta@example.com",
    rol,
    rolConfirmacion: rol,
    passwordTemporal: "temporal-no-real-123",
    databaseUrlAdmin: "postgresql://neondb_owner@host/base?schema=public",
  };
}

describe("ROLES_VALIDOS", () => {
  it("contiene exactamente los tres roles de plataforma esperados, ni mas ni menos", () => {
    expect(ROLES_VALIDOS).toEqual(new Set(["CURADOR_METODOLOGICO", "ADMINISTRADOR_PLATAFORMA", "INVESTIGADOR"]));
  });
});

describe("validarEntradaAprovisionamiento -- los tres roles validos", () => {
  it.each(["CURADOR_METODOLOGICO", "ADMINISTRADOR_PLATAFORMA", "INVESTIGADOR"])(
    "acepta el rol %s con datos completos y rolConfirmacion identica",
    (rol) => {
      expect(validarEntradaAprovisionamiento(entradaValida(rol))).toEqual({ ok: true });
    },
  );
});

describe("validarEntradaAprovisionamiento -- rechazos", () => {
  it("email vacio -- EMAIL_FALTANTE", () => {
    expect(validarEntradaAprovisionamiento({ ...entradaValida("INVESTIGADOR"), email: "" })).toEqual({
      ok: false,
      motivo: "EMAIL_FALTANTE",
    });
  });

  it("rol fuera del conjunto valido -- ROL_INVALIDO (nunca se confunde con un rol de usuario tenant)", () => {
    expect(
      validarEntradaAprovisionamiento({
        ...entradaValida("USUARIO_TENANT"),
        rol: "USUARIO_TENANT",
        rolConfirmacion: "USUARIO_TENANT",
      }),
    ).toEqual({ ok: false, motivo: "ROL_INVALIDO" });
  });

  it("rol vacio -- ROL_INVALIDO", () => {
    expect(validarEntradaAprovisionamiento({ ...entradaValida(""), rol: "", rolConfirmacion: "" })).toEqual({
      ok: false,
      motivo: "ROL_INVALIDO",
    });
  });

  it("rolConfirmacion vacia con rol valido -- ROL_CONFIRMACION_FALTANTE (no ROL_MISMATCH)", () => {
    expect(
      validarEntradaAprovisionamiento({ ...entradaValida("INVESTIGADOR"), rolConfirmacion: "" }),
    ).toEqual({ ok: false, motivo: "ROL_CONFIRMACION_FALTANTE" });
  });

  it("rol e INVESTIGADOR vs rolConfirmacion CURADOR_METODOLOGICO (mismatch entre dos roles validos) -- ROL_MISMATCH", () => {
    expect(
      validarEntradaAprovisionamiento({
        ...entradaValida("INVESTIGADOR"),
        rolConfirmacion: "CURADOR_METODOLOGICO",
      }),
    ).toEqual({ ok: false, motivo: "ROL_MISMATCH" });
  });

  it("mismatch por un solo caracter (typo) -- ROL_MISMATCH, nunca se acepta por aproximacion", () => {
    expect(
      validarEntradaAprovisionamiento({
        ...entradaValida("ADMINISTRADOR_PLATAFORMA"),
        rolConfirmacion: "ADMINISTRADOR_PLATAFORM", // falta la "A" final
      }),
    ).toEqual({ ok: false, motivo: "ROL_MISMATCH" });
  });

  it("passwordTemporal vacia -- PASSWORD_TEMPORAL_FALTANTE", () => {
    expect(
      validarEntradaAprovisionamiento({ ...entradaValida("CURADOR_METODOLOGICO"), passwordTemporal: "" }),
    ).toEqual({ ok: false, motivo: "PASSWORD_TEMPORAL_FALTANTE" });
  });

  it("databaseUrlAdmin ausente -- DATABASE_URL_ADMIN_FALTANTE", () => {
    expect(
      validarEntradaAprovisionamiento({ ...entradaValida("ADMINISTRADOR_PLATAFORMA"), databaseUrlAdmin: undefined }),
    ).toEqual({ ok: false, motivo: "DATABASE_URL_ADMIN_FALTANTE" });
  });

  it("prioriza EMAIL_FALTANTE sobre un rol tambien invalido (orden de validacion: abortar lo antes posible)", () => {
    expect(
      validarEntradaAprovisionamiento({ ...entradaValida(""), email: "", rol: "", rolConfirmacion: "" }),
    ).toEqual({ ok: false, motivo: "EMAIL_FALTANTE" });
  });
});
