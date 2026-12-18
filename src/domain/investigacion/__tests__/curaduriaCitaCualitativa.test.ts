// Pruebas -- esquemas de curaduriaCitaCualitativa.ts (I6-24/I6-25, capa 4).
import { describe, expect, it } from "vitest";
import {
  listarCitasCualitativasQuerySchema,
  editarCitaCualitativaSchema,
  transicionarCitaCualitativaSchema,
  ESTADOS_CITA_CUALITATIVA,
  LIMITE_LISTADO_CITAS_CUALITATIVAS_PREDETERMINADO,
  LIMITE_LISTADO_CITAS_CUALITATIVAS_MAXIMO,
} from "../curaduriaCitaCualitativa";

describe("listarCitasCualitativasQuerySchema", () => {
  it("query vacia -- usa page=1 y el limite por defecto", () => {
    const resultado = listarCitasCualitativasQuerySchema.parse({});
    expect(resultado).toEqual({ page: 1, limit: LIMITE_LISTADO_CITAS_CUALITATIVAS_PREDETERMINADO });
  });

  it("acepta estado dentro del catalogo cerrado", () => {
    const resultado = listarCitasCualitativasQuerySchema.parse({ estado: "PENDIENTE_REVISION" });
    expect(resultado.estado).toBe("PENDIENTE_REVISION");
  });

  it("rechaza un estado fuera del catalogo", () => {
    expect(listarCitasCualitativasQuerySchema.safeParse({ estado: "NO_EXISTE" }).success).toBe(false);
  });

  it("rechaza limit por encima del maximo", () => {
    expect(
      listarCitasCualitativasQuerySchema.safeParse({ limit: String(LIMITE_LISTADO_CITAS_CUALITATIVAS_MAXIMO + 1) })
        .success,
    ).toBe(false);
  });

  it("rechaza un parametro adicional no declarado -- .strict(), nunca se ignora en silencio", () => {
    expect(listarCitasCualitativasQuerySchema.safeParse({ foo: "bar" }).success).toBe(false);
  });
});

describe("editarCitaCualitativaSchema", () => {
  it("acepta texto sin segmento (ambos null)", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "el proveedor [REDACTADO] no avisó a tiempo",
      dimensionSegmento: null,
      valorSegmento: null,
    });
    expect(resultado.success).toBe(true);
  });

  it("acepta texto con el par de segmento completo", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "retraso recurrente en la entrega",
      dimensionSegmento: "sector",
      valorSegmento: "Manufactura",
    });
    expect(resultado.success).toBe(true);
  });

  it("rechaza dimensionSegmento presente con valorSegmento null (par incompleto)", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "texto",
      dimensionSegmento: "sector",
      valorSegmento: null,
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza valorSegmento presente con dimensionSegmento null (par incompleto)", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "texto",
      dimensionSegmento: null,
      valorSegmento: "Manufactura",
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza textoRedactado vacio", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "   ",
      dimensionSegmento: null,
      valorSegmento: null,
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza un campo adicional (curadorId/revisadaEn/estado) -- .strict()", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "texto",
      dimensionSegmento: null,
      valorSegmento: null,
      curadorId: "otro-curador",
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza dimensionSegmento fuera del catalogo cerrado", () => {
    const resultado = editarCitaCualitativaSchema.safeParse({
      textoRedactado: "texto",
      dimensionSegmento: "subsector",
      valorSegmento: "x",
    });
    expect(resultado.success).toBe(false);
  });
});

describe("transicionarCitaCualitativaSchema", () => {
  it("acepta PUBLICADA", () => {
    expect(transicionarCitaCualitativaSchema.safeParse({ estadoNuevo: "PUBLICADA" }).success).toBe(true);
  });

  it("acepta RECHAZADA", () => {
    expect(transicionarCitaCualitativaSchema.safeParse({ estadoNuevo: "RECHAZADA" }).success).toBe(true);
  });

  it("rechaza un estado fuera del catalogo", () => {
    expect(transicionarCitaCualitativaSchema.safeParse({ estadoNuevo: "NO_EXISTE" }).success).toBe(false);
  });

  it("rechaza un campo adicional (curadorId/revisadaEn) -- .strict()", () => {
    const resultado = transicionarCitaCualitativaSchema.safeParse({
      estadoNuevo: "PUBLICADA",
      curadorId: "otro-curador",
    });
    expect(resultado.success).toBe(false);
  });

  it("ESTADOS_CITA_CUALITATIVA tiene exactamente los 3 valores del enum de Prisma, en el mismo orden del ciclo de vida", () => {
    expect(ESTADOS_CITA_CUALITATIVA).toEqual(["PENDIENTE_REVISION", "PUBLICADA", "RECHAZADA"]);
  });
});
