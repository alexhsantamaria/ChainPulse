// Unitarias (PURAS, sin DB) -- previsualizarObservacionVariabilidadLeadTime().
// Mismo patron que src/infra/kpis/leadTime/__tests__/declarar.test.ts,
// adaptado a las decisiones propias de Variabilidad de lead time (Alex,
// 2026-11-28): "positivo y finito" -> finito y NO NEGATIVO (>= 0, 0
// valido, CORREGIDO 2026-11-28 -- igual que Lead time) y
// numerador/denominador SIEMPRE null (tambien en modo pegado, a
// diferencia de Lead time -- ver src/engine/kpis/compartido.ts,
// calcularDesviacionEstandar()).
import { describe, expect, it } from "vitest";
import {
  previsualizarObservacionVariabilidadLeadTime,
  MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME,
  type EntradaDeclaracionVariabilidadLeadTime,
} from "../declarar";

function entradaManual(valorDesviacionDias: number): EntradaDeclaracionVariabilidadLeadTime {
  return {
    modo: "manual",
    cadenaId: "cadena-1",
    periodoInicio: "2026-11-01",
    periodoFin: "2026-11-30",
    valorDesviacionDias,
  };
}

function entradaPegado(filas: unknown[]): EntradaDeclaracionVariabilidadLeadTime {
  return {
    modo: "pegado",
    cadenaId: "cadena-1",
    periodoInicio: "2026-11-01",
    periodoFin: "2026-11-30",
    filas,
  };
}

const FILA_A = { proceso: "Recepcion de mercaderia", inicio: "2026-01-01", fin: "2026-01-03" }; // 2 dias
const FILA_B = { proceso: "Recepcion de mercaderia", inicio: "2026-01-01", fin: "2026-01-03" }; // identica a A
const FILA_C = { proceso: "Recepcion de mercaderia", inicio: "2026-01-05", fin: "2026-01-08" }; // 3 dias, misma etiqueta, fechas distintas
const FILA_D = { proceso: "Picking", inicio: "2026-01-02", fin: "2026-01-04" }; // 2 dias, proceso distinto

describe("previsualizarObservacionVariabilidadLeadTime -- modo manual", () => {
  it("valorDesviacionDias positivo y finito -> ok, numerador/denominador null, filasEvaluadas 1", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaManual(4.5));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.valor).toBe(4.5);
    expect(r.resultado.numerador).toBeNull();
    expect(r.resultado.denominador).toBeNull();
    expect(r.resultado.filasEvaluadas).toBe(1);
    expect(r.resultado.filasExcluidas).toBe(0);
  });

  it("valorDesviacionDias 0 -> ok, caso de borde valido (CORREGIDO 2026-11-28: 'positivo' se interpreta como NO NEGATIVO, igual que Lead time -- dispersion nula es un resultado real)", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaManual(0));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.valor).toBe(0);
    expect(r.resultado.numerador).toBeNull();
    expect(r.resultado.denominador).toBeNull();
    expect(r.resultado.filasEvaluadas).toBe(1);
  });

  it("valorDesviacionDias negativo -> DATOS_INVALIDOS", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaManual(-1));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("deberia fallar");
    expect(r.error).toBe("DATOS_INVALIDOS");
  });

  it("valorDesviacionDias NaN/Infinity -> DATOS_INVALIDOS", () => {
    expect(previsualizarObservacionVariabilidadLeadTime(entradaManual(NaN)).ok).toBe(false);
    expect(previsualizarObservacionVariabilidadLeadTime(entradaManual(Infinity)).ok).toBe(false);
  });

  it("cadenaId vacio -> DATOS_INVALIDOS, incluso con un valor valido", () => {
    const r = previsualizarObservacionVariabilidadLeadTime({ ...entradaManual(2), cadenaId: "" });
    expect(r.ok).toBe(false);
  });

  it("periodo invertido (fin antes que inicio) -> DATOS_INVALIDOS", () => {
    const r = previsualizarObservacionVariabilidadLeadTime({
      ...entradaManual(2),
      periodoInicio: "2026-11-30",
      periodoFin: "2026-11-01",
    });
    expect(r.ok).toBe(false);
  });
});

describe("previsualizarObservacionVariabilidadLeadTime -- modo pegado, SIN duplicados", () => {
  it("3 filas distintas (ninguna repetida) -> todas evaluadas, ninguna marcada", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_C, FILA_D]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.filasEvaluadas).toBe(3);
    expect(r.resultado.filasExcluidas).toBe(0);
    expect(r.filasInterpretadas?.every((f) => !f.advertencia)).toBe(true);
  });
});

describe("previsualizarObservacionVariabilidadLeadTime -- duplicados dentro de la misma carga (heuristica NO bloqueante, identico criterio que Lead time 2026-11-27)", () => {
  it("repeticion EXACTA de proceso+inicio+fin -> AMBAS marcadas con la advertencia, ninguna excluida", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_B]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.filasInterpretadas).toHaveLength(2);
    expect(r.filasInterpretadas?.[0]?.advertencia).toBe(MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME);
    expect(r.filasInterpretadas?.[1]?.advertencia).toBe(MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME);
  });

  it("mismo proceso con fechas distintas -> NINGUNA marcada (la etiqueta sola no activa la heuristica)", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_C]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.filasInterpretadas?.every((f) => !f.advertencia)).toBe(true);
  });

  it("tres filas comparten la misma terna -> las TRES marcadas", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_B, { ...FILA_A }]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.filasInterpretadas?.every((f) => f.advertencia === MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME)).toBe(
      true,
    );
  });

  it("la terna repetida permanece COMPLETA en el calculo: NUNCA se deduplica, fusiona ni omite ninguna fila -- demostrado con desviacion 0 (dos valores identicos), nunca null (que implicaria menos de 2 filas evaluables)", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_B]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    // FILA_A y FILA_B valen 2 dias cada una -- si se hubiera deduplicado,
    // filasEvaluadas seria 1 y el motor devolveria valor=null (menos de 2
    // observaciones comparables). Debe ser 2, con desviacion 0 (dos
    // valores identicos).
    expect(r.resultado.filasEvaluadas).toBe(2);
    expect(r.resultado.filasExcluidas).toBe(0);
    expect(r.resultado.valor).toBe(0);
    expect(r.resultado.numerador).toBeNull();
    expect(r.resultado.denominador).toBeNull();
  });

  it("todas las filas validas permanecen presentes y en el MISMO ORDEN en filasInterpretadas, con o sin advertencia", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_D, FILA_A, FILA_C, FILA_B]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.filasEvaluadas).toBe(4);
    expect(r.resultado.filasExcluidas).toBe(0);
    expect(r.filasInterpretadas?.map((f) => f.proceso)).toEqual(["Picking", "Recepcion de mercaderia", "Recepcion de mercaderia", "Recepcion de mercaderia"]);
    expect(r.filasInterpretadas?.[0]?.advertencia).toBeUndefined();
    expect(r.filasInterpretadas?.[2]?.advertencia).toBeUndefined();
    expect(r.filasInterpretadas?.[1]?.advertencia).toBe(MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME);
    expect(r.filasInterpretadas?.[3]?.advertencia).toBe(MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME);
  });

  it("la advertencia es NO BLOQUEANTE -- el resultado se calcula igual con las filas duplicadas incluidas", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, FILA_B]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.valor).not.toBeNull();
    expect(r.filasInterpretadas).toHaveLength(2);
  });

  it("NO detecta duplicados ENTRE cargas distintas -- cada llamada es independiente, sin estado compartido", () => {
    const r1 = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A]));
    const r2 = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A]));
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) throw new Error("no deberia fallar");
    expect(r1.filasInterpretadas?.[0]?.advertencia).toBeUndefined();
    expect(r2.filasInterpretadas?.[0]?.advertencia).toBeUndefined();
  });
});

describe("previsualizarObservacionVariabilidadLeadTime -- validacion de forma y limites", () => {
  it("tabla vacia -> TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([]));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("deberia fallar");
    expect(r.error).toBe("TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES");
  });

  it("fila con proceso no-string -> DATOS_INVALIDOS, rechaza la carga COMPLETA", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([{ ...FILA_A, proceso: 123 }]));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("deberia fallar");
    expect(r.error).toBe("DATOS_INVALIDOS");
  });

  it("fin: null explicito (proceso aun no cerrado) -> NO rechaza la carga, el motor excluye esa fila", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([{ ...FILA_A, fin: null }]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.filasExcluidas).toBe(1);
    expect(r.resultado.valor).toBeNull();
  });

  it("mas de MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME filas -> DEMASIADAS_FILAS, con limite y recibidas", () => {
    const filas = Array.from({ length: 2001 }, (_, i) => ({
      proceso: `Proceso ${i}`,
      inicio: "2026-01-01",
      fin: "2026-01-02",
    }));
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado(filas));
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("deberia fallar");
    if (r.error !== "DEMASIADAS_FILAS") throw new Error("deberia ser DEMASIADAS_FILAS");
    expect(r.limite).toBe(2000);
    expect(r.recibidas).toBe(2001);
  });
});

describe("previsualizarObservacionVariabilidadLeadTime -- menos de 2 filas evaluables (decision de Alex 2026-11-28: nunca se bloquea, el motor decide)", () => {
  it("exactamente 1 fila evaluable (la otra excluida) -> ok:true, valor=null, advertencia especifica del motor presente, la carga NUNCA se rechaza", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(entradaPegado([FILA_A, { ...FILA_C, fin: null }]));
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.filasEvaluadas).toBe(1);
    expect(r.resultado.filasExcluidas).toBe(1);
    expect(r.resultado.valor).toBeNull();
    expect(r.resultado.advertencias.some((a) => a.includes("al menos 2 observaciones"))).toBe(true);
  });

  it("0 filas evaluables (todas excluidas) -> ok:true, valor=null, nunca se rechaza la carga completa (diferencia de DATOS_INVALIDOS: esto es incompletitud de negocio, no un error de forma)", () => {
    const r = previsualizarObservacionVariabilidadLeadTime(
      entradaPegado([
        { ...FILA_A, fin: null },
        { ...FILA_C, fin: null },
      ]),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("no deberia fallar");
    expect(r.resultado.filasEvaluadas).toBe(0);
    expect(r.resultado.filasExcluidas).toBe(2);
    expect(r.resultado.valor).toBeNull();
  });
});
