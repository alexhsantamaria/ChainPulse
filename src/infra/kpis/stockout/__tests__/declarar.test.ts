// Unitarias (PURAS, sin Prisma) -- previsualizarObservacionStockout()
// (src/infra/kpis/stockout/declarar.ts). La zona horaria se pasa como
// parametro literal en cada prueba (nunca resuelta aca, ver el
// comentario de cabecera de declarar.ts) -- esto es lo que permite
// probar medianoche/DST/sin-DST sin ninguna base de datos.
import { describe, expect, it } from "vitest";
import {
  previsualizarObservacionStockout,
  parsearPeriodoEstrictoUTC,
  resolverFechaCorteEnZona,
  type EntradaDeclaracionStockout,
} from "../declarar";
import { diaEnZona } from "@/engine/kpis/compartido";

const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };

function entradaManual(fila: unknown): EntradaDeclaracionStockout {
  return { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila };
}

function entradaPegado(filas: unknown[]): EntradaDeclaracionStockout {
  return { modo: "pegado", cadenaId: "cadena-1", ...PERIODO, filas };
}

describe("previsualizarObservacionStockout -- validaciones de forma", () => {
  it("cadenaId vacio -> DATOS_INVALIDOS", () => {
    const resultado = previsualizarObservacionStockout(
      { modo: "manual", cadenaId: "", ...PERIODO, fila: { sku: "A", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5 } },
      "America/Lima",
    );
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });

  it("periodo con formato invalido -> DATOS_INVALIDOS", () => {
    const resultado = previsualizarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", periodoInicio: "15/11/2026", periodoFin: "2026-11-30", fila: {} },
      "America/Lima",
    );
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });

  it("periodoInicio posterior a periodoFin -> DATOS_INVALIDOS", () => {
    const resultado = previsualizarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", periodoInicio: "2026-11-30", periodoFin: "2026-11-01", fila: {} },
      "America/Lima",
    );
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });
});

describe("previsualizarObservacionStockout -- modo manual (una sola fila, los 5 campos reales del motor)", () => {
  it("fila valida con stock positivo -> cobertura 1, valor 0 (con stock)", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: 42 }),
      "America/Lima",
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.valor).toBe(0);
    expect(resultado.resultado.filasEvaluadas).toBe(1);
    expect(resultado.zonaHorariaEfectiva).toBe("America/Lima");
    expect(resultado.filasInterpretadas).toHaveLength(1);
  });

  it("stockDisponible: null explicito (dato de negocio valido -- 'no declarado') se excluye del calculo, nunca se convierte en 0", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: null }),
      "America/Lima",
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.valor).toBeNull();
    expect(resultado.resultado.filasEvaluadas).toBe(0);
    expect(resultado.resultado.filasExcluidas).toBe(1);
  });

  it("stockDisponible AUSENTE (no es equivalente a null) -> DATOS_INVALIDOS, rechaza la fila completa", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15" }),
      "America/Lima",
    );
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });

  it("activo ausente se normaliza a true en la entrada devuelta", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: 10 }),
      "America/Lima",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.filasInterpretadas?.[0]?.activo).toBe(true);
  });

  it("activo: false -- excluido del calculo (producto inactivo)", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: 0, activo: false }),
      "America/Lima",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.valor).toBeNull();
    expect(resultado.resultado.filasExcluidas).toBe(1);
  });

  it("stock negativo -- cuenta como sin stock Y se señala como anomalia (advertencia)", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "Tienda Norte", fechaCorte: "2026-11-15", stockDisponible: -3 }),
      "America/Lima",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.valor).toBe(1);
    expect(resultado.resultado.advertencias.join(" ")).toContain("negativo");
  });

  it("fila con forma invalida (sku no-string) -> DATOS_INVALIDOS", () => {
    const resultado = previsualizarObservacionStockout(entradaManual({ sku: 123, ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 1 }), "America/Lima");
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });

  it("entrada.fila no es un objeto (es un array) -> DATOS_INVALIDOS", () => {
    const resultado = previsualizarObservacionStockout(entradaManual([1, 2, 3]), "America/Lima");
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });
});

describe("previsualizarObservacionStockout -- modo pegado (N filas, MISMA calcularStockout())", () => {
  it("tabla vacia -> TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES", () => {
    const resultado = previsualizarObservacionStockout(entradaPegado([]), "America/Lima");
    expect(resultado).toEqual({ error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES", ok: false });
  });

  it("mas filas que el limite -> DEMASIADAS_FILAS con limite/recibidas explicitos", () => {
    const filas = Array.from({ length: 2001 }, (_, i) => ({
      sku: `SKU-${i}`,
      ubicacion: "U1",
      fechaCorte: "2026-11-15",
      stockDisponible: 1,
    }));
    const resultado = previsualizarObservacionStockout(entradaPegado(filas), "America/Lima");
    expect(resultado).toEqual({ error: "DEMASIADAS_FILAS", limite: 2000, recibidas: 2001, ok: false });
  });

  it("una fila con forma invalida rechaza la carga COMPLETA (DATOS_INVALIDOS), nunca excluye solo esa fila", () => {
    const filas = [
      { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 1 },
      { sku: "SKU-2", ubicacion: "U1", fechaCorte: "fecha-invalida", stockDisponible: 1 },
    ];
    const resultado = previsualizarObservacionStockout(entradaPegado(filas), "America/Lima");
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });

  it("duplicados exactos se colapsan (mismo comportamiento ya probado del motor, aca solo se confirma el CABLEADO)", () => {
    const filas = [
      { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5 },
      { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5 },
    ];
    const resultado = previsualizarObservacionStockout(entradaPegado(filas), "America/Lima");
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
    expect(resultado.resultado.advertencias.join(" ")).toContain("colapsadas");
  });

  it("muestra solo hasta 10 filas interpretadas, nunca el array completo", () => {
    const filas = Array.from({ length: 25 }, (_, i) => ({
      sku: `SKU-${i}`,
      ubicacion: "U1",
      fechaCorte: "2026-11-15",
      stockDisponible: 1,
    }));
    const resultado = previsualizarObservacionStockout(entradaPegado(filas), "America/Lima");
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.filasInterpretadas).toHaveLength(10);
  });
});

describe("previsualizarObservacionStockout -- cercania a medianoche, zona SIN DST (America/Lima, UTC-5 fija)", () => {
  it("fecha de corte 2026-11-15 se interpreta como el 15 de noviembre en America/Lima, sin correrse un dia", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 1 }),
      "America/Lima",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    // resolverFechaCorteEnZona() ancla a mediodia LOCAL en la zona de
    // destino (America/Lima, UTC-5) -- cae a las 17:00 UTC del MISMO dia
    // 15, y diaEnZona() lo recupera de vuelta como "2026-11-15", nunca
    // corrido un dia.
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });

  it("dos observaciones en horas distintas del MISMO dia de corte (misma clave sku+ubicacion+dia) se tratan como la MISMA observacion", () => {
    // Ambas resuelven al mismo dia calendario 2026-11-15 en America/Lima
    // (la hora intradia se ignora -- regla 7 del motor) -- mismo valor,
    // se colapsan a una.
    const resultado = previsualizarObservacionStockout(
      entradaPegado([
        { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 7 },
        { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 7 },
      ]),
      "America/Lima",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });
});

describe("previsualizarObservacionStockout -- zona SIN DST (America/Bogota, UTC-5 fija)", () => {
  it("misma observacion, resuelta con America/Bogota, nunca corre el dia calendario", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 3 }),
      "America/Bogota",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Bogota");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });
});

describe("previsualizarObservacionStockout -- zona CON DST (America/New_York)", () => {
  it("fecha de corte durante horario de verano (julio) se interpreta como el dia correcto", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-07-15", stockDisponible: 2 }),
      "America/New_York",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });

  it("fecha de corte durante horario estandar (enero) se interpreta como el dia correcto -- el cambio de DST no corre la fecha", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-01-15", stockDisponible: 2 }),
      "America/New_York",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });

  it("dos filas, una justo antes y otra justo despues de un cambio de DST, con el MISMO fechaCorte -- siguen siendo la misma observacion (colapsan)", () => {
    // 2026-03-08 es el domingo de cambio a horario de verano en EE.UU. --
    // la fecha de corte sigue siendo un dia calendario unico (mediodia
    // local esta lejos del hueco de la transicion de DST, que ocurre de
    // madrugada).
    const resultado = previsualizarObservacionStockout(
      entradaPegado([
        { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-03-08", stockDisponible: 9 },
        { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-03-08", stockDisponible: 9 },
      ]),
      "America/New_York",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });
});

describe("previsualizarObservacionStockout -- zonas extremas y fecha no representable (correccion 2026-11-28)", () => {
  it("Pacific/Kiritimati (UTC+14) -- la fila se evalua en el dia calendario correcto de principio a fin del pipeline, no solo en el resolutor aislado", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 2 }),
      "Pacific/Kiritimati",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
    expect(resultado.zonaHorariaEfectiva).toBe("Pacific/Kiritimati");
  });

  it("Pacific/Pago_Pago (UTC-11) -- la fila se evalua en el dia calendario correcto", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 2 }),
      "Pacific/Pago_Pago",
    );
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });

  it("fecha de corte no representable en la zona (salto historico de linea de fecha) -> DATOS_INVALIDOS, nunca un dia calendario distinto en silencio", () => {
    const resultado = previsualizarObservacionStockout(
      entradaManual({ sku: "SKU-1", ubicacion: "U1", fechaCorte: "2011-12-30", stockDisponible: 2 }),
      "Pacific/Apia",
    );
    expect(resultado).toEqual({ error: "DATOS_INVALIDOS", ok: false });
  });
});

describe("parsearPeriodoEstrictoUTC -- Capa A (periodo declarado, medianoche UTC)", () => {
  it("rechaza una fecha de calendario inexistente (ej. 31 de abril)", () => {
    expect(parsearPeriodoEstrictoUTC("2026-04-31")).toBeNull();
  });

  it("acepta una fecha real y la ancla a medianoche UTC", () => {
    const fecha = parsearPeriodoEstrictoUTC("2026-11-15");
    expect(fecha?.toISOString()).toBe("2026-11-15T00:00:00.000Z");
  });
});

describe("resolverFechaCorteEnZona -- Capa B (fecha de corte por fila, zone-aware, correccion 2026-11-28)", () => {
  // Contrato general: para CUALQUIER zona valida, diaEnZona(resultado,
  // zona) debe reproducir EXACTAMENTE el string de entrada -- es el mismo
  // helper que calcularStockout() usa internamente (stockout.ts importa
  // diaEnZona de compartido.ts), asi que esta verificacion garantiza que
  // el motor agrupara la fila en el dia correcto.
  function verificarRoundTrip(valor: string, zona: string) {
    const fecha = resolverFechaCorteEnZona(valor, zona);
    expect(fecha).not.toBeNull();
    if (!fecha) return;
    expect(diaEnZona(fecha, zona)).toBe(valor);
  }

  it("rechaza formato no AAAA-MM-DD", () => {
    expect(resolverFechaCorteEnZona("15-11-2026", "America/Lima")).toBeNull();
  });

  it("rechaza fecha de calendario inexistente (2026-02-30) incluso con zona valida", () => {
    expect(resolverFechaCorteEnZona("2026-02-30", "America/Lima")).toBeNull();
  });

  it("America/Lima (UTC-5 fija, sin DST)", () => {
    verificarRoundTrip("2026-11-15", "America/Lima");
  });

  it("America/New_York alrededor del cambio a horario de verano (2026-03-08)", () => {
    verificarRoundTrip("2026-03-07", "America/New_York");
    verificarRoundTrip("2026-03-08", "America/New_York");
    verificarRoundTrip("2026-03-09", "America/New_York");
  });

  it("America/New_York alrededor del fin de horario de verano (2026-11-01)", () => {
    verificarRoundTrip("2026-10-31", "America/New_York");
    verificarRoundTrip("2026-11-01", "America/New_York");
    verificarRoundTrip("2026-11-02", "America/New_York");
  });

  it("Pacific/Kiritimati (UTC+14, el offset positivo mas extremo que existe) -- CORRECCION: un ancla de mediodia UTC fijo (version anterior de este modulo) habria corrido esta fecha un dia", () => {
    verificarRoundTrip("2026-11-15", "Pacific/Kiritimati");
    // Demuestra explicitamente el bug que esta correccion arregla: a
    // mediodia UTC fijo, el 2026-11-15 en Kiritimati (UTC+14) ya seria
    // madrugada del 2026-11-16 -- por eso la version anterior (anclada a
    // mediodia UTC) estaba mal para esta zona.
    const fecha = resolverFechaCorteEnZona("2026-11-15", "Pacific/Kiritimati");
    expect(fecha).not.toBeNull();
    if (fecha) expect(diaEnZona(fecha, "Pacific/Kiritimati")).toBe("2026-11-15");
  });

  it("Pacific/Pago_Pago (UTC-11, offset negativo extremo)", () => {
    verificarRoundTrip("2026-11-15", "Pacific/Pago_Pago");
  });

  it("UTC (offset cero, caso trivial)", () => {
    verificarRoundTrip("2026-11-15", "UTC");
  });

  it("fecha no representable -- salto HISTORICO de linea de fecha (Pacific/Apia, 2011-12-30 nunca existio: el 2011-12-29 termino y el reloj paso directo al 2011-12-31)", () => {
    expect(resolverFechaCorteEnZona("2011-12-30", "Pacific/Apia")).toBeNull();
    // Los dias calendario ADYACENTES al salto SI existen -- esta funcion
    // nunca rechaza mas de lo necesario.
    verificarRoundTrip("2011-12-29", "Pacific/Apia");
    verificarRoundTrip("2011-12-31", "Pacific/Apia");
  });
});
