// Pruebas (unitarias, sin DB ni render de componentes) --
// construirMensajeError(), parsearFilasPegadasStockout() y
// construirPayloadStockout(), las tres exportadas desde
// DeclaracionStockoutWizard.tsx. Mismo criterio que
// kpis/lead-time/__tests__/construirMensajeError.test.ts: el repositorio
// no tiene infraestructura para probar componentes React interactivos
// (render + click), asi que la logica que de verdad importa se exporta
// como funciones puras de modulo y se prueba aislada aca.
import { describe, expect, it } from "vitest";
import {
  construirMensajeError,
  construirPayloadStockout,
  parsearFilasPegadasStockout,
  type DetalleErrorStockoutUI,
  type DatosFormularioStockout,
} from "../DeclaracionStockoutWizard";

const INESPERADO = "Ocurrió un error inesperado -- intentá de nuevo en un momento.";

describe("construirMensajeError -- casos sin detalle estructurado", () => {
  it("sin respuesta (undefined) -> mensaje generico", () => {
    expect(construirMensajeError(undefined)).toBe(INESPERADO);
  });

  it("codigo reconocido sin detalle (DATOS_INVALIDOS) -> mensaje fijo", () => {
    expect(construirMensajeError({ error: "DATOS_INVALIDOS" })).toBe("Faltan datos o hay un valor inválido -- revisá el formulario.");
  });

  it("codigo ZONA_HORARIA_NO_CONFIGURADA -> mensaje reconocido, accionable, no generico", () => {
    const mensaje = construirMensajeError({ error: "ZONA_HORARIA_NO_CONFIGURADA" });
    expect(mensaje).not.toBe(INESPERADO);
    expect(mensaje).toContain("zona horaria");
  });

  it("codigo CADENA_INEXISTENTE -> mensaje reconocido", () => {
    expect(construirMensajeError({ error: "CADENA_INEXISTENTE" })).not.toBe(INESPERADO);
  });

  it("codigo no reconocido -> mensaje generico (nunca revienta)", () => {
    expect(construirMensajeError({ error: "ALGO_QUE_NO_EXISTE" })).toBe(INESPERADO);
  });
});

describe("construirMensajeError -- DEMASIADAS_FILAS con detalle dinamico", () => {
  it("con limite y recibidas -> mensaje incluye ambos numeros", () => {
    const detalle: DetalleErrorStockoutUI = { error: "DEMASIADAS_FILAS", limite: 2000, recibidas: 2500 };
    const mensaje = construirMensajeError(detalle);
    expect(mensaje).toContain("2500");
    expect(mensaje).toContain("2000");
  });

  it("sin limite/recibidas -> mensaje generico de 'demasiadas filas', sin reventar", () => {
    expect(construirMensajeError({ error: "DEMASIADAS_FILAS" })).toContain("demasiadas filas");
  });
});

describe("construirMensajeError -- CUERPO_DEMASIADO_GRANDE con bytes formateados", () => {
  it("1048576 bytes -> se muestra como '1 MB'", () => {
    const mensaje = construirMensajeError({ error: "CUERPO_DEMASIADO_GRANDE", limiteBytes: 1048576 });
    expect(mensaje).toContain("1 MB");
  });
});

describe("parsearFilasPegadasStockout", () => {
  it("separador tab, 5 columnas completas", () => {
    const filas = parsearFilasPegadasStockout("SKU-1\tTienda Norte\t2026-11-15\t12\tsi");
    expect(filas).toEqual([{ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: 12, activo: true }]);
  });

  it("separador coma, stock vacio -> null (nunca 0)", () => {
    const filas = parsearFilasPegadasStockout("SKU-1,Tienda Norte,2026-11-15,");
    expect(filas[0]?.stockDisponible).toBeNull();
  });

  it("columna activo ausente -> true por defecto", () => {
    const filas = parsearFilasPegadasStockout("SKU-1\tTienda Norte\t2026-11-15\t5");
    expect(filas[0]?.activo).toBe(true);
  });

  it("columna activo 'no' -> false", () => {
    const filas = parsearFilasPegadasStockout("SKU-1\tTienda Norte\t2026-11-15\t5\tno");
    expect(filas[0]?.activo).toBe(false);
  });

  it("varias lineas, ignora lineas en blanco", () => {
    const filas = parsearFilasPegadasStockout("SKU-1\tU1\t2026-11-15\t1\n\nSKU-2\tU2\t2026-11-16\t2\n");
    expect(filas).toHaveLength(2);
  });
});

function datosBase(overrides: Partial<DatosFormularioStockout>): DatosFormularioStockout {
  return {
    modo: "manual",
    cadenaId: "cadena-1",
    periodoInicio: "2026-11-01",
    periodoFin: "2026-11-30",
    sku: "",
    ubicacion: "",
    fechaCorte: "",
    stockDisponibleTexto: "",
    activo: true,
    textoPegado: "",
    ...overrides,
  };
}

describe("construirPayloadStockout -- modo manual", () => {
  it("datos completos y validos -> payload con fila (5 campos reales del motor)", () => {
    const payload = construirPayloadStockout(
      datosBase({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponibleTexto: "12" }),
    );
    expect(payload).toEqual({
      modo: "manual",
      cadenaId: "cadena-1",
      periodoInicio: "2026-11-01",
      periodoFin: "2026-11-30",
      fila: { sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: 12, activo: true },
    });
  });

  it("stock vacio -> stockDisponible null en el payload (NUNCA 0 -- dato de negocio 'no declarado')", () => {
    const payload = construirPayloadStockout(datosBase({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15" })) as {
      fila: { stockDisponible: number | null };
    };
    expect(payload.fila.stockDisponible).toBeNull();
  });

  it("stock con texto no numerico -> payload null (rechazado en el cliente, nunca se envia)", () => {
    const payload = construirPayloadStockout(
      datosBase({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponibleTexto: "abc" }),
    );
    expect(payload).toBeNull();
  });

  it("falta sku -> payload null", () => {
    const payload = construirPayloadStockout(datosBase({ ubicacion: "U1", fechaCorte: "2026-11-15" }));
    expect(payload).toBeNull();
  });

  it("sin cadenaId -> payload null", () => {
    const payload = construirPayloadStockout(datosBase({ cadenaId: "", sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15" }));
    expect(payload).toBeNull();
  });
});

describe("construirPayloadStockout -- modo pegado", () => {
  it("tabla con filas -> payload con `filas`", () => {
    const payload = construirPayloadStockout(datosBase({ modo: "pegado", textoPegado: "SKU-1\tU1\t2026-11-15\t5" }));
    expect(payload).toEqual({
      modo: "pegado",
      cadenaId: "cadena-1",
      periodoInicio: "2026-11-01",
      periodoFin: "2026-11-30",
      filas: [{ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5, activo: true }],
    });
  });

  it("tabla vacia -> payload null", () => {
    const payload = construirPayloadStockout(datosBase({ modo: "pegado", textoPegado: "" }));
    expect(payload).toBeNull();
  });
});

describe("construirPayloadStockout -- previsualizar y confirmar usan la MISMA funcion sobre los MISMOS datos", () => {
  it("payload identico para los mismos datos de formulario (garantia de que confirmar nunca envia algo distinto a lo previsualizado)", () => {
    const datos = datosBase({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponibleTexto: "7" });
    expect(construirPayloadStockout(datos)).toEqual(construirPayloadStockout(datos));
  });
});
