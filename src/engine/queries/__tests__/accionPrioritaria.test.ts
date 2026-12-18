import { describe, expect, it } from "vitest";
import { ejecutarAccionPrioritaria, elegirHallazgoMasUrgente } from "../accionPrioritaria";

describe("elegirHallazgoMasUrgente", () => {
  it("sin hallazgos, devuelve undefined", () => {
    expect(elegirHallazgoMasUrgente([])).toBeUndefined();
  });

  it("DIFERENCIA es mas urgente que ACUERDO_PARCIAL", () => {
    const ganador = elegirHallazgoMasUrgente([
      { id: "h1", dimension: "NODO_CRITICO", resultado: "ACUERDO_PARCIAL", createdAt: new Date("2026-10-01") },
      { id: "h2", dimension: "FUENTE_DATOS", resultado: "DIFERENCIA", createdAt: new Date("2026-09-01") },
    ]);
    expect(ganador?.id).toBe("h2");
  });

  it("entre iguales, el mas reciente gana", () => {
    const ganador = elegirHallazgoMasUrgente([
      { id: "h1", dimension: "A", resultado: "DIFERENCIA", createdAt: new Date("2026-09-01") },
      { id: "h2", dimension: "B", resultado: "DIFERENCIA", createdAt: new Date("2026-10-01") },
    ]);
    expect(ganador?.id).toBe("h2");
  });

  it("entre iguales en urgencia y fecha, el id desempata (I5-26, orden total determinista)", () => {
    const fecha = new Date("2026-09-01");
    const ganador = elegirHallazgoMasUrgente([
      { id: "hb", dimension: "A", resultado: "DIFERENCIA", createdAt: fecha },
      { id: "ha", dimension: "B", resultado: "DIFERENCIA", createdAt: fecha },
    ]);
    expect(ganador?.id).toBe("ha");
  });

  it("es determinista byte a byte (I5-26)", () => {
    const hallazgos = [
      { id: "h1", dimension: "A", resultado: "DIFERENCIA" as const, createdAt: new Date("2026-09-01") },
    ];
    expect(JSON.stringify(elegirHallazgoMasUrgente(hallazgos))).toBe(JSON.stringify(elegirHallazgoMasUrgente(hallazgos)));
  });

  it("no muta el array recibido (hace su propia copia antes de ordenar)", () => {
    const hallazgos = [
      { id: "h1", dimension: "A", resultado: "ACUERDO" as const, createdAt: new Date("2026-09-01") },
      { id: "h2", dimension: "B", resultado: "DIFERENCIA" as const, createdAt: new Date("2026-10-01") },
    ];
    const copia = [...hallazgos];
    elegirHallazgoMasUrgente(hallazgos);
    expect(hallazgos).toEqual(copia);
  });
});

describe("ejecutarAccionPrioritaria", () => {
  it("I5-25: total=0, responde sin datos", () => {
    const r = ejecutarAccionPrioritaria({ masUrgente: null, total: 0 });
    expect(r.ok).toBe(false);
  });

  it("masUrgente=null pero total>0 (fila agregada inconsistente) tambien responde sin datos -- nunca lanza", () => {
    const r = ejecutarAccionPrioritaria({ masUrgente: null, total: 3 });
    expect(r.ok).toBe(false);
  });

  it("con un ganador, arma la respuesta usando SOLO el ganador y el total recibidos (nunca reordena)", () => {
    const r = ejecutarAccionPrioritaria({
      masUrgente: { id: "h2", dimension: "FUENTE_DATOS", resultado: "DIFERENCIA", createdAt: new Date("2026-09-01") },
      total: 5,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("deberia ser ok");
    expect(r.hecho).toContain("id=h2");
    expect(r.interpretacion).toContain("5 vigente(s)");
  });

  it("es determinista byte a byte (I5-26)", () => {
    const datos = {
      masUrgente: { id: "h1", dimension: "A", resultado: "DIFERENCIA" as const, createdAt: new Date("2026-09-01") },
      total: 1,
    };
    expect(JSON.stringify(ejecutarAccionPrioritaria(datos))).toBe(JSON.stringify(ejecutarAccionPrioritaria(datos)));
  });
});
