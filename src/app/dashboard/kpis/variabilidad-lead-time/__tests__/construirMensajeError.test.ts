// Pruebas (unitarias, sin DB ni render de componentes) --
// construirMensajeError(), parsearFilasPegadasVariabilidadLeadTime() y
// construirPayloadVariabilidadLeadTime(), las tres exportadas desde
// DeclaracionVariabilidadLeadTimeWizard.tsx. Mismo criterio y mismo
// motivo que kpis/lead-time/__tests__/construirMensajeError.test.ts: el
// repositorio no tiene infraestructura para probar componentes React
// interactivos (render + click), asi que la logica que de verdad
// importa se exporta como funciones puras de modulo y se prueba aislada
// aca.
import { describe, expect, it } from "vitest";
import {
  construirMensajeError,
  construirPayloadVariabilidadLeadTime,
  parsearFilasPegadasVariabilidadLeadTime,
  type DetalleErrorVariabilidadLeadTimeUI,
  type DatosFormularioVariabilidadLeadTime,
} from "../DeclaracionVariabilidadLeadTimeWizard";
import { MAX_TAMANO_BODY_VARIABILIDAD_LEAD_TIME_BYTES } from "@/domain/limitesDeclaracionVariabilidadLeadTime";

const INESPERADO = "Ocurrió un error inesperado -- intentá de nuevo en un momento.";

describe("construirMensajeError -- casos sin detalle estructurado", () => {
  it("sin respuesta (undefined) -> mensaje generico", () => {
    expect(construirMensajeError(undefined)).toBe(INESPERADO);
  });

  it("respuesta sin codigo de error -> mensaje generico", () => {
    expect(construirMensajeError({})).toBe(INESPERADO);
  });

  it("codigo reconocido sin detalle (DATOS_INVALIDOS) -> mensaje fijo", () => {
    expect(construirMensajeError({ error: "DATOS_INVALIDOS" })).toBe(
      "Faltan datos o hay un valor inválido -- revisá el formulario.",
    );
  });

  it("codigo reconocido (NO_SESION) -> mensaje fijo", () => {
    expect(construirMensajeError({ error: "NO_SESION" })).toBe("Tu sesión expiró -- volvé a iniciar sesión.");
  });

  it("codigo TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES -> mensaje reconocido, no generico", () => {
    expect(construirMensajeError({ error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" })).not.toBe(INESPERADO);
  });

  it("codigo CUERPO_INVALIDO (leerCuerpoJsonLimitado -- JSON malformado) -> mensaje reconocido, no generico", () => {
    expect(construirMensajeError({ error: "CUERPO_INVALIDO" })).not.toBe(INESPERADO);
    expect(construirMensajeError({ error: "CUERPO_INVALIDO" })).toMatch(/formato/i);
  });

  it("codigo desconocido -> mensaje generico (nunca revienta ni muestra el codigo crudo)", () => {
    expect(construirMensajeError({ error: "ALGO_QUE_NO_EXISTE" })).toBe(INESPERADO);
  });

  it("NUNCA reconoce PEDIDOS_DUPLICADOS -- este KPI no tiene ese error, cae al mensaje generico", () => {
    expect(construirMensajeError({ error: "PEDIDOS_DUPLICADOS" } as DetalleErrorVariabilidadLeadTimeUI)).toBe(INESPERADO);
  });

  it("NUNCA reconoce FILAS_FUERA_DE_PERIODO -- no existe para este KPI, cae al mensaje generico", () => {
    expect(construirMensajeError({ error: "FILAS_FUERA_DE_PERIODO" } as DetalleErrorVariabilidadLeadTimeUI)).toBe(
      INESPERADO,
    );
  });
});

describe("construirMensajeError -- DEMASIADAS_FILAS", () => {
  it("con limite y recibidas -> los incluye en el mensaje", () => {
    const mensaje = construirMensajeError({ error: "DEMASIADAS_FILAS", limite: 2000, recibidas: 2001 });
    expect(mensaje).not.toBe(INESPERADO);
    expect(mensaje).toContain("2000");
    expect(mensaje).toContain("2001");
  });

  it("sin limite/recibidas -> mensaje generico del codigo, no revienta", () => {
    const mensaje = construirMensajeError({ error: "DEMASIADAS_FILAS" });
    expect(mensaje).not.toBe(INESPERADO);
    expect(mensaje).toMatch(/demasiadas filas/i);
  });
});

describe("construirMensajeError -- CUERPO_DEMASIADO_GRANDE", () => {
  it("con limiteBytes exactamente 1 MB -> lo muestra en MB, legible (no '1048576 bytes')", () => {
    const mensaje = construirMensajeError({
      error: "CUERPO_DEMASIADO_GRANDE",
      limiteBytes: MAX_TAMANO_BODY_VARIABILIDAD_LEAD_TIME_BYTES,
    });
    expect(mensaje).not.toBe(INESPERADO);
    expect(mensaje).toContain("1 MB");
    expect(mensaje).not.toContain("1048576");
  });

  it("sin limiteBytes -> mensaje generico del codigo, no revienta ni dice 'undefined'", () => {
    const mensaje = construirMensajeError({ error: "CUERPO_DEMASIADO_GRANDE" });
    expect(mensaje).not.toBe(INESPERADO);
    expect(mensaje).not.toContain("undefined");
    expect(mensaje).toMatch(/demasiado grandes/i);
  });
});

describe("parsearFilasPegadasVariabilidadLeadTime", () => {
  it("separa por tabulador, 3 columnas (proceso, inicio, fin)", () => {
    const filas = parsearFilasPegadasVariabilidadLeadTime(
      "Recepcion\t2026-01-01\t2026-01-03\nPicking\t2026-01-02\t2026-01-04",
    );
    expect(filas).toEqual([
      { proceso: "Recepcion", inicio: "2026-01-01", fin: "2026-01-03" },
      { proceso: "Picking", inicio: "2026-01-02", fin: "2026-01-04" },
    ]);
  });

  it("separa por coma cuando la linea no tiene tabulador", () => {
    const filas = parsearFilasPegadasVariabilidadLeadTime("Recepcion, 2026-01-01, 2026-01-03");
    expect(filas).toEqual([{ proceso: "Recepcion", inicio: "2026-01-01", fin: "2026-01-03" }]);
  });

  it("columna `fin` vacia -> null (proceso aun no cerrado, dato de negocio valido, no un error de forma)", () => {
    const filas = parsearFilasPegadasVariabilidadLeadTime("Recepcion\t2026-01-01\t");
    expect(filas).toEqual([{ proceso: "Recepcion", inicio: "2026-01-01", fin: null }]);
  });

  it("ignora lineas vacias y recorta espacios", () => {
    const filas = parsearFilasPegadasVariabilidadLeadTime("\n  Recepcion \t 2026-01-01 \t 2026-01-03 \n\n");
    expect(filas).toEqual([{ proceso: "Recepcion", inicio: "2026-01-01", fin: "2026-01-03" }]);
  });

  it("texto vacio -> array vacio, nunca revienta", () => {
    expect(parsearFilasPegadasVariabilidadLeadTime("")).toEqual([]);
    expect(parsearFilasPegadasVariabilidadLeadTime("   \n  \n ")).toEqual([]);
  });
});

const BASE_DATOS: DatosFormularioVariabilidadLeadTime = {
  modo: "manual",
  cadenaId: "cadena-1",
  periodoInicio: "2026-01-01",
  periodoFin: "2026-01-31",
  valorDesviacionDiasTexto: "",
  textoPegado: "",
};

describe("construirPayloadVariabilidadLeadTime -- modo manual", () => {
  it("valor numerico valido -> payload con valorDesviacionDias numerico, SIN ningun campo de unidad", () => {
    const payload = construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, valorDesviacionDiasTexto: "2.1" });
    expect(payload).toEqual({
      modo: "manual",
      cadenaId: "cadena-1",
      periodoInicio: "2026-01-01",
      periodoFin: "2026-01-31",
      valorDesviacionDias: 2.1,
    });
    expect(payload).not.toHaveProperty("unidad");
  });

  // CORREGIDO 2026-11-28: 0 es un valor VALIDO tanto para el cliente
  // como para el servidor (dispersion nula, mismo criterio que Lead
  // time -- ver declarar.test.ts). El cliente de todas formas nunca
  // valida negatividad por su cuenta; esa autoridad sigue siendo
  // exclusiva del servidor.
  it("valor 0 -> el CLIENTE construye el payload con valorDesviacionDias:0 (valor valido, no solo tolerado)", () => {
    const payload = construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, valorDesviacionDiasTexto: "0" });
    expect(payload?.valorDesviacionDias).toBe(0);
  });

  it("campo vacio -> null (invalido), nunca Number('') que daria 0 silenciosamente", () => {
    expect(construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, valorDesviacionDiasTexto: "" })).toBeNull();
  });

  it("texto no numerico -> null (invalido)", () => {
    expect(construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, valorDesviacionDiasTexto: "abc" })).toBeNull();
  });

  it("cadenaId vacio -> null, incluso con un valor numerico valido", () => {
    expect(
      construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, cadenaId: "", valorDesviacionDiasTexto: "2.1" }),
    ).toBeNull();
  });

  it("periodoInicio o periodoFin vacios -> null", () => {
    expect(
      construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, periodoInicio: "", valorDesviacionDiasTexto: "2.1" }),
    ).toBeNull();
    expect(
      construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, periodoFin: "", valorDesviacionDiasTexto: "2.1" }),
    ).toBeNull();
  });
});

describe("construirPayloadVariabilidadLeadTime -- modo pegado", () => {
  it("tabla con filas -> payload con `filas` tal como las interpreto parsearFilasPegadasVariabilidadLeadTime()", () => {
    const payload = construirPayloadVariabilidadLeadTime({
      ...BASE_DATOS,
      modo: "pegado",
      textoPegado: "Recepcion\t2026-01-01\t2026-01-03",
    });
    expect(payload).toEqual({
      modo: "pegado",
      cadenaId: "cadena-1",
      periodoInicio: "2026-01-01",
      periodoFin: "2026-01-31",
      filas: [{ proceso: "Recepcion", inicio: "2026-01-01", fin: "2026-01-03" }],
    });
  });

  it("tabla vacia (sin ninguna fila interpretable) -> null", () => {
    expect(construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, modo: "pegado", textoPegado: "" })).toBeNull();
    expect(construirPayloadVariabilidadLeadTime({ ...BASE_DATOS, modo: "pegado", textoPegado: "   \n  " })).toBeNull();
  });
});

describe("construirPayloadVariabilidadLeadTime -- confirmacion usa la MISMA funcion que previsualizar", () => {
  it("con los mismos datos de formulario, el payload de 'confirmar' es identico al de 'previsualizar' (manual)", () => {
    const datos: DatosFormularioVariabilidadLeadTime = { ...BASE_DATOS, valorDesviacionDiasTexto: "1.75" };
    const payloadPrevisualizar = construirPayloadVariabilidadLeadTime(datos);
    const payloadConfirmar = construirPayloadVariabilidadLeadTime(datos);
    expect(payloadConfirmar).toEqual(payloadPrevisualizar);
  });

  it("con los mismos datos de formulario, el payload de 'confirmar' es identico al de 'previsualizar' (pegado, filas CON advertencia incluida tal cual)", () => {
    const datos: DatosFormularioVariabilidadLeadTime = {
      ...BASE_DATOS,
      modo: "pegado",
      textoPegado: "Recepcion\t2026-01-01\t2026-01-03\nRecepcion\t2026-01-01\t2026-01-03",
    };
    const payloadPrevisualizar = construirPayloadVariabilidadLeadTime(datos);
    const payloadConfirmar = construirPayloadVariabilidadLeadTime(datos);
    expect(payloadConfirmar).toEqual(payloadPrevisualizar);
    expect((payloadConfirmar as { filas: unknown[] }).filas).toHaveLength(2);
  });
});
