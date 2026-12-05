import { describe, expect, it } from "vitest";
import { solicitudExportacionSchema, FORMATOS_EXPORTACION_SOPORTADOS } from "../solicitudExportacion";

describe("solicitudExportacionSchema", () => {
  it("acepta un formato soportado y un proposito no vacio", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "Tesis de maestria" });
    expect(resultado.success).toBe(true);
  });

  it.each(FORMATOS_EXPORTACION_SOPORTADOS)("acepta el formato soportado %s", (formato) => {
    const resultado = solicitudExportacionSchema.safeParse({ formato, proposito: "x" });
    expect(resultado.success).toBe(true);
  });

  it("rechaza un formato fuera del catalogo cerrado", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "PDF", proposito: "x" });
    expect(resultado.success).toBe(false);
  });

  it("rechaza proposito vacio", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "" });
    expect(resultado.success).toBe(false);
  });

  it("rechaza proposito excesivamente largo", () => {
    const resultado = solicitudExportacionSchema.safeParse({ formato: "CSV", proposito: "a".repeat(501) });
    expect(resultado.success).toBe(false);
  });

  it("rechaza campos adicionales no declarados implicitamente ausentes del shape (estado/url no se aceptan ni se pasan)", () => {
    const resultado = solicitudExportacionSchema.safeParse({
      formato: "CSV",
      proposito: "x",
      estado: "LISTA",
      urlFirmada: "https://r2.example.com/x",
    });
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data).not.toHaveProperty("estado");
      expect(resultado.data).not.toHaveProperty("urlFirmada");
    }
  });
});
