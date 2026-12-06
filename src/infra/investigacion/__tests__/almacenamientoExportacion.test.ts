// Pruebas -- almacenamientoExportacion.ts (Incremento 6, PR7). Cubre las
// pruebas obligatorias #18, #19, #20 del contrato de PR7 (clave fuera
// del prefijo, traversal, Content-Type correcto por formato), mas el
// contrato basico de ClienteAlmacenamientoExportacionMemoria (subir
// idempotente a clave determinista, existe/eliminar). Nunca toca red.
import { describe, expect, it } from "vitest";
import {
  esClaveExportacionValida,
  construirClaveExportacion,
  contentTypeExportacion,
  ClienteAlmacenamientoExportacionMemoria,
} from "../almacenamientoExportacion";

describe("esClaveExportacionValida", () => {
  it("acepta una clave canonica bien formada (CSV y JSON)", () => {
    expect(esClaveExportacionValida("research/exports/dv1abc/exp1xyz.csv")).toBe(true);
    expect(esClaveExportacionValida("research/exports/dv1abc/exp1xyz.json")).toBe(true);
  });

  it("18. rechaza una clave fuera del prefijo autorizado", () => {
    expect(esClaveExportacionValida("otra/ruta/archivo.csv")).toBe(false);
    expect(esClaveExportacionValida("empresas/empresa-1/imports/import-1/cifrado.bin")).toBe(false);
  });

  it("19. rechaza traversal (..), barra invertida y clave absoluta", () => {
    expect(esClaveExportacionValida("research/exports/../../etc/passwd")).toBe(false);
    expect(esClaveExportacionValida("research/exports/dv1\\..\\secreto.csv")).toBe(false);
    expect(esClaveExportacionValida("/research/exports/dv1/exp1.csv")).toBe(false);
  });

  it("rechaza caracteres de control y una extension no soportada", () => {
    expect(esClaveExportacionValida("research/exports/dv1/exp1.csv\u0000")).toBe(false);
    expect(esClaveExportacionValida("research/exports/dv1/exp1.exe")).toBe(false);
  });
});

describe("construirClaveExportacion", () => {
  it("produce la clave canonica research/exports/{datasetVersionId}/{solicitudId}.{ext}", () => {
    expect(construirClaveExportacion("dv1abc", "exp1xyz", "CSV")).toBe("research/exports/dv1abc/exp1xyz.csv");
    expect(construirClaveExportacion("dv1abc", "exp1xyz", "JSON")).toBe("research/exports/dv1abc/exp1xyz.json");
  });

  it("lanza si algun ID trae un caracter fuera de [A-Za-z0-9] (traversal/inyeccion defensiva)", () => {
    expect(() => construirClaveExportacion("../etc", "exp1", "CSV")).toThrow();
    expect(() => construirClaveExportacion("dv1", "exp1/../../x", "CSV")).toThrow();
  });
});

describe("20. contentTypeExportacion", () => {
  it("CSV -> text/csv; charset=utf-8", () => {
    expect(contentTypeExportacion("CSV")).toBe("text/csv; charset=utf-8");
  });
  it("JSON -> application/json; charset=utf-8", () => {
    expect(contentTypeExportacion("JSON")).toBe("application/json; charset=utf-8");
  });
});

describe("ClienteAlmacenamientoExportacionMemoria", () => {
  it("subir() es idempotente a la misma clave -- la segunda subida sobrescribe, nunca duplica", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const clave = construirClaveExportacion("dv1", "exp1", "CSV");
    await cliente.subir(clave, Buffer.from("version-1"), "text/csv; charset=utf-8");
    await cliente.subir(clave, Buffer.from("version-2"), "text/csv; charset=utf-8");

    expect(cliente.cantidadObjetos()).toBe(1);
    expect(cliente.leerParaPrueba(clave)?.contenido.toString("utf8")).toBe("version-2");
  });

  it("existe()/eliminar() reflejan el estado real del objeto", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const clave = construirClaveExportacion("dv1", "exp1", "JSON");
    expect(await cliente.existe(clave)).toBe(false);
    await cliente.subir(clave, Buffer.from("{}"), "application/json; charset=utf-8");
    expect(await cliente.existe(clave)).toBe(true);
    await cliente.eliminar(clave);
    expect(await cliente.existe(clave)).toBe(false);
  });

  it("rechaza subir/existe/eliminar sobre una clave fuera del prefijo autorizado", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    await expect(cliente.subir("otra/ruta.csv", Buffer.from("x"), "text/csv")).rejects.toThrow();
    await expect(cliente.existe("otra/ruta.csv")).rejects.toThrow();
    await expect(cliente.eliminar("otra/ruta.csv")).rejects.toThrow();
  });

  it("Content-Type incompatible con la extension de la clave es rechazado (correccion 2026-12-06)", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const claveCsv = construirClaveExportacion("dv1", "exp1", "CSV");
    const claveJson = construirClaveExportacion("dv1", "exp2", "JSON");

    await expect(cliente.subir(claveCsv, Buffer.from("x"), "application/json; charset=utf-8")).rejects.toThrow(
      /Content-Type/,
    );
    await expect(cliente.subir(claveJson, Buffer.from("{}"), "text/csv; charset=utf-8")).rejects.toThrow(
      /Content-Type/,
    );
    // Ningun objeto quedo subido tras el rechazo.
    expect(cliente.cantidadObjetos()).toBe(0);

    // El Content-Type EXACTO esperado (contentTypeExportacion) si se acepta.
    await expect(cliente.subir(claveCsv, Buffer.from("x"), contentTypeExportacion("CSV"))).resolves.toBeUndefined();
  });
});
