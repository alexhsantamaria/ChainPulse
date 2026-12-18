// Pruebas -- agregados operativos I6-12 (tiempos/abandono) e I6-13 (tasa
// de "no se"), calculados a partir de evaluaciones_expres_v2/respuestas/
// pregunta_versiones directamente (ver la cabecera de
// agregadosOperativos.ts para por que este archivo, y no
// construccionDataset.ts, hace estas lecturas). Mismo patron que
// construccionDataset.test.ts: un `tx` de Prisma FALSO (vi.fn()), sin
// conexion real a Postgres.
import { describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({ Prisma: { join: (valores: unknown) => valores } }));
process.env.INVESTIGACION_ORG_HMAC_SECRET = "secreto-de-pruebas-no-real-0123456789";

import {
  calcularAgregadoTiemposYAbandono,
  calcularAgregadoTasaNoSe,
  serializarTasaNoSe,
  calcularAgregadoTasaCambioRespuesta,
  serializarTasaCambioRespuesta,
} from "../agregadosOperativos";

const UMBRAL = 1; // bajo a proposito -- simplifica las pruebas, el umbral real (20) ya esta cubierto por anonimizacion.test.ts/tiemposAbandono.test.ts/tasaNoSe.test.ts

describe("calcularAgregadoTiemposYAbandono", () => {
  it("excluye evaluaciones sin consentimiento vigente de INVESTIGACION", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { id: "e1", creadaEn: new Date("2026-12-01T00:00:00Z"), primerHallazgoEn: new Date("2026-12-01T00:01:00Z") },
          { id: "e2", creadaEn: new Date("2026-12-01T00:00:00Z"), primerHallazgoEn: new Date("2026-12-01T00:01:00Z") },
        ])
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }, // vigente
          { evaluacionExpresV2Id: "e2", aceptado: true, retiradoEn: new Date("2026-12-02T00:00:00Z") }, // retirado
        ]),
    };

    const resultado = await calcularAgregadoTiemposYAbandono(tx, new Date("2026-12-05T00:00:00Z"), UMBRAL);

    // Solo e1 cuenta -- e2 fue excluida por consentimiento retirado.
    expect(resultado.totalCompletadas).toBe(1);
  });

  it("evaluacion sin fila de consentimiento alguna (ausencia) tambien se excluye -- nunca se agrega sin consentimiento vigente", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { id: "e1", creadaEn: new Date("2026-12-01T00:00:00Z"), primerHallazgoEn: null },
        ])
        .mockResolvedValueOnce([]), // ninguna fila de consentimientos_expres para e1
    };

    const resultado = await calcularAgregadoTiemposYAbandono(tx, new Date("2026-12-01T00:30:00Z"), UMBRAL);

    expect(resultado.totalCompletadas).toBe(0);
    expect(resultado.totalAbandonadas).toBe(0);
    expect(resultado.totalEnProgreso).toBe(0);
  });

  it("clasifica completadas/abandonadas usando el orgAnonimaId determinista de cada evaluacion", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          // Completada: tiene primerHallazgoEn.
          { id: "e1", creadaEn: new Date("2026-12-01T00:00:00Z"), primerHallazgoEn: new Date("2026-12-01T00:01:30Z") },
          // Abandonada: sin hallazgo, mas de VENTANA_GRACIA_ABANDONO_MS (2h) despues.
          { id: "e2", creadaEn: new Date("2026-12-01T00:00:00Z"), primerHallazgoEn: null },
        ])
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null },
          { evaluacionExpresV2Id: "e2", aceptado: true, retiradoEn: null },
        ]),
    };

    const resultado = await calcularAgregadoTiemposYAbandono(tx, new Date("2026-12-01T03:00:00Z"), UMBRAL);

    expect(resultado.totalCompletadas).toBe(1);
    expect(resultado.totalAbandonadas).toBe(1);
    expect(resultado.tasaAbandono).toEqual({ publicable: true, valor: 0.5 });
  });

  it("sin filas -- no explota, totales en cero, nunca llama a consentimientos (ids vacio)", async () => {
    const queryRaw = vi.fn().mockResolvedValueOnce([]);
    const tx = { $queryRaw: queryRaw };

    const resultado = await calcularAgregadoTiemposYAbandono(tx, new Date("2026-12-01T00:00:00Z"), UMBRAL);

    expect(resultado.totalCompletadas).toBe(0);
    expect(resultado.totalAbandonadas).toBe(0);
    expect(resultado.totalEnProgreso).toBe(0);
    // Un solo $queryRaw -- el de evaluaciones. obtenerConsentimientosVigentesLocal
    // corta temprano con ids=[] y nunca llega a emitir una segunda consulta.
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("calcularAgregadoTasaNoSe", () => {
  it("agrupa por preguntaCodigo y excluye respuestas sin consentimiento vigente", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", noSabe: true, preguntaCodigo: "Q1" },
          { evaluacionExpresV2Id: "e1", noSabe: false, preguntaCodigo: "Q2" },
          { evaluacionExpresV2Id: "e2", noSabe: true, preguntaCodigo: "Q1" }, // consentimiento retirado, se excluye
        ])
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null },
          { evaluacionExpresV2Id: "e2", aceptado: false, retiradoEn: null },
        ]),
    };

    const resultado = await calcularAgregadoTasaNoSe(tx, UMBRAL);

    expect(resultado.totalRespuestasPorPregunta.get("Q1")).toBe(1); // solo la de e1 -- e2 excluida
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 1 });
    expect(resultado.totalRespuestasPorPregunta.get("Q2")).toBe(1);
    expect(resultado.tasaPorPregunta.get("Q2")).toEqual({ publicable: true, valor: 0 });
  });

  it("deduplica evaluacionExpresV2Id antes de consultar consentimientos (multiples respuestas, una sola evaluacion)", async () => {
    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce([
        { evaluacionExpresV2Id: "e1", noSabe: false, preguntaCodigo: "Q1" },
        { evaluacionExpresV2Id: "e1", noSabe: true, preguntaCodigo: "Q2" },
      ])
      .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]);
    const tx = { $queryRaw: queryRaw };

    await calcularAgregadoTasaNoSe(tx, UMBRAL);

    // Segunda llamada (consentimientos) recibe un solo id, no dos.
    const segundaLlamadaArgs = queryRaw.mock.calls[1]!;
    const idsPasados = segundaLlamadaArgs[1] as unknown; // valor interpolado tras el SQL fijo (Prisma.join mockeado identidad)
    expect(idsPasados).toEqual(["e1"]);
  });

  it("sin filas -- no explota, mapas vacios", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([]) };

    const resultado = await calcularAgregadoTasaNoSe(tx, UMBRAL);

    expect(resultado.tasaPorPregunta.size).toBe(0);
    expect(resultado.totalRespuestasPorPregunta.size).toBe(0);
  });
});

describe("serializarTasaNoSe", () => {
  it("convierte los Map del resultado a Record plano (JSON-seguro)", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", noSabe: true, preguntaCodigo: "Q1" }])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]),
    };
    const resultado = await calcularAgregadoTasaNoSe(tx, UMBRAL);

    const serializado = serializarTasaNoSe(resultado);

    expect(serializado.tasaPorPregunta).toEqual({ Q1: { publicable: true, valor: 1 } });
    expect(serializado.totalRespuestasPorPregunta).toEqual({ Q1: 1 });
    // Sobrevive un JSON.stringify/parse real, a diferencia del Map original.
    expect(() => JSON.parse(JSON.stringify(serializado))).not.toThrow();
    expect(JSON.parse(JSON.stringify(serializado))).toEqual(serializado);
  });
});

describe("calcularAgregadoTasaCambioRespuesta", () => {
  it("agrupa por preguntaCodigo y excluye respuestas sin consentimiento vigente", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", vecesModificada: 1, preguntaCodigo: "Q1" },
          { evaluacionExpresV2Id: "e1", vecesModificada: 0, preguntaCodigo: "Q2" },
          { evaluacionExpresV2Id: "e2", vecesModificada: 1, preguntaCodigo: "Q1" }, // consentimiento retirado, se excluye
        ])
        .mockResolvedValueOnce([
          { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null },
          { evaluacionExpresV2Id: "e2", aceptado: false, retiradoEn: null },
        ]),
    };

    const resultado = await calcularAgregadoTasaCambioRespuesta(tx, UMBRAL);

    expect(resultado.totalRespuestasPorPregunta.get("Q1")).toBe(1); // solo la de e1 -- e2 excluida
    expect(resultado.tasaPorPregunta.get("Q1")).toEqual({ publicable: true, valor: 1 });
    expect(resultado.totalRespuestasPorPregunta.get("Q2")).toBe(1);
    expect(resultado.tasaPorPregunta.get("Q2")).toEqual({ publicable: true, valor: 0 });
  });

  it("deduplica evaluacionExpresV2Id antes de consultar consentimientos (multiples respuestas, una sola evaluacion)", async () => {
    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce([
        { evaluacionExpresV2Id: "e1", vecesModificada: 0, preguntaCodigo: "Q1" },
        { evaluacionExpresV2Id: "e1", vecesModificada: 1, preguntaCodigo: "Q2" },
      ])
      .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]);
    const tx = { $queryRaw: queryRaw };

    await calcularAgregadoTasaCambioRespuesta(tx, UMBRAL);

    // Segunda llamada (consentimientos) recibe un solo id, no dos.
    const segundaLlamadaArgs = queryRaw.mock.calls[1]!;
    const idsPasados = segundaLlamadaArgs[1] as unknown; // valor interpolado tras el SQL fijo (Prisma.join mockeado identidad)
    expect(idsPasados).toEqual(["e1"]);
  });

  it("sin filas -- no explota, mapas vacios", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([]) };

    const resultado = await calcularAgregadoTasaCambioRespuesta(tx, UMBRAL);

    expect(resultado.tasaPorPregunta.size).toBe(0);
    expect(resultado.totalRespuestasPorPregunta.size).toBe(0);
  });
});

describe("serializarTasaCambioRespuesta", () => {
  it("convierte los Map del resultado a Record plano (JSON-seguro)", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", vecesModificada: 1, preguntaCodigo: "Q1" }])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]),
    };
    const resultado = await calcularAgregadoTasaCambioRespuesta(tx, UMBRAL);

    const serializado = serializarTasaCambioRespuesta(resultado);

    expect(serializado.tasaPorPregunta).toEqual({ Q1: { publicable: true, valor: 1 } });
    expect(serializado.totalRespuestasPorPregunta).toEqual({ Q1: 1 });
    // Sobrevive un JSON.stringify/parse real, a diferencia del Map original.
    expect(() => JSON.parse(JSON.stringify(serializado))).not.toThrow();
    expect(JSON.parse(JSON.stringify(serializado))).toEqual(serializado);
  });
});

