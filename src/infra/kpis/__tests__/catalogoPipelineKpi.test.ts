import { describe, expect, it } from "vitest";
import { CODIGOS_KPI } from "../../../engine/kpis";
import { obtenerConfiguracionPipelineKpi, PIPELINES_KPI, type ConfiguracionPipelineKpi } from "../catalogoPipelineKpi";

describe("PIPELINES_KPI", () => {
  it("cubre exhaustivamente los 10 codigos canonicos, sin entradas extra", () => {
    expect(Object.keys(PIPELINES_KPI)).toEqual([...CODIGOS_KPI]);
  });

  it("declara las capacidades genericas existentes de OTIF y Fill Rate", () => {
    for (const codigo of ["OTIF", "FILL_RATE"] as const) {
      expect(PIPELINES_KPI[codigo]).toMatchObject({
        persistencia: "OBSERVACION_KPI",
        detalle: "OBSERVACION_KPI",
        historico: "OBSERVACION_KPI",
        acciones: "OBSERVACION_KPI",
      });
    }
  });

  // Incremento 5 (Alex, 2026-11-27): Lead time es el primero de los seis
  // KPIs pendientes en activarse -- reutiliza exactamente el mismo
  // adaptador generico OBSERVACION_KPI que ya usan OTIF y Fill Rate (sin
  // adaptador dedicado propio, a diferencia de Cobertura u OTIF
  // Proveedor). Ver tambien declarar.test.ts para la advertencia
  // heuristica de posible duplicado dentro de una misma carga (una
  // decision de producto, no de este catalogo).
  it("declara Lead time con las mismas capacidades genericas (incremento 5, primer KPI activado de los seis pendientes)", () => {
    expect(PIPELINES_KPI.LEAD_TIME).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  // Autorizado por Alex 2026-11-28 (ver
  // docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md): Stockout
  // es el segundo de los seis KPIs pendientes en activarse -- mismo
  // adaptador generico OBSERVACION_KPI que Lead time, sin adaptador
  // dedicado propio.
  it("declara Stockout con las mismas capacidades genericas (segundo KPI activado de los seis pendientes)", () => {
    expect(PIPELINES_KPI.STOCKOUT).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  // Aprobado por Alex 2026-11-28 (ver
  // chainpulse/auditoria-diseno-variabilidad-leadtime-2026-11-28.md):
  // Variabilidad de lead time es el tercero de los seis KPIs pendientes
  // en activarse -- mismo adaptador generico OBSERVACION_KPI que Lead
  // time/Stockout, sin adaptador dedicado propio, aunque numerador y
  // denominador de su ObservacionKpi queden siempre null (no hay una
  // fraccion natural para una desviacion estandar -- ver
  // src/engine/kpis/compartido.ts, calcularDesviacionEstandar()).
  it("declara Variabilidad de lead time con las mismas capacidades genericas (tercer KPI activado de los seis pendientes)", () => {
    expect(PIPELINES_KPI.VARIABILIDAD_LEAD_TIME).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  it("declara Tiempo de deteccion con las capacidades genericas sobre incidentes operativos", () => {
    expect(PIPELINES_KPI.TIEMPO_DETECCION).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  it("declara Tiempo de decision con las capacidades genericas sobre incidentes operativos", () => {
    expect(PIPELINES_KPI.TIEMPO_DECISION).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  it("declara los adaptadores dedicados sin confundirlos con el detalle generico", () => {
    expect(PIPELINES_KPI.COBERTURA).toMatchObject({
      persistencia: "IMPORTACION_COBERTURA",
      detalle: "COBERTURA",
      historico: "COBERTURA",
      acciones: "IMPORTACION_CSV",
    });
    // historico: null -- corregido 2026-11-23, segundo corte de PR-A:
    // OTIF Proveedor permanece fuera del historico generico (ver el
    // comentario junto a este campo en catalogoPipelineKpi.ts); su
    // persistencia y su detalle dedicados no cambian.
    expect(PIPELINES_KPI.OTIF_PROVEEDOR).toMatchObject({
      persistencia: "OBSERVACION_OTIF_PROVEEDOR",
      detalle: "OTIF_PROVEEDOR",
      historico: null,
      acciones: null,
    });
  });

  // Corte final de incidentes (Alex, 2026-12-02): Tiempo de recuperacion
  // era el ultimo de los diez codigos sin ninguna capacidad habilitada --
  // con este corte ya no queda ningun KPI funcional "pendiente" en el
  // catalogo (ver auditoria transversal final, docs/engineering/
  // entrega-tiempo-recuperacion-auditoria-final-2026-12-02.md).
  it("declara Tiempo de recuperacion con las capacidades genericas sobre incidentes operativos", () => {
    expect(PIPELINES_KPI.TIEMPO_RECUPERACION).toMatchObject({
      persistencia: "OBSERVACION_KPI",
      detalle: "OBSERVACION_KPI",
      historico: "OBSERVACION_KPI",
      acciones: "OBSERVACION_KPI",
    });
  });

  // Auditoria transversal final (Alex, 2026-12-02): con Tiempo de
  // recuperacion habilitado arriba, los diez codigos canonicos quedan
  // clasificados: 8 con el adaptador generico OBSERVACION_KPI (OTIF,
  // Fill Rate, Lead time, Stockout, Variabilidad de lead time, los tres
  // KPI de tiempo de incidentes) y 2 con adaptador dedicado propio
  // (Cobertura, OTIF Proveedor) -- ningun codigo queda ya sin ninguna
  // capacidad habilitada.
  it("no deja ningun codigo del catalogo sin ninguna capacidad habilitada", () => {
    for (const codigo of CODIGOS_KPI) {
      // PIPELINES_KPI es `as const satisfies Record<...>`: cada clave
      // tiene un tipo literal propio heterogeneo, asi que indexarlo con
      // un `codigo` generico (no un literal especifico) colapsa a `never`
      // en TS -- de ahi el cast explicito al tipo ancho comun, el mismo
      // que ya usa ConfiguracionPipelineKpi en catalogoPipelineKpi.ts.
      const configuracion = PIPELINES_KPI[codigo] as ConfiguracionPipelineKpi;
      const algunaCapacidad =
        configuracion.persistencia !== null ||
        configuracion.detalle !== null ||
        configuracion.historico !== null ||
        configuracion.acciones !== null;
      expect(algunaCapacidad).toBe(true);
    }
  });

  it("expresa direccion y unidad sin forzar una direccion artificial para Cobertura", () => {
    expect(PIPELINES_KPI.OTIF).toMatchObject({ unidad: "PORCENTAJE", direccion: "MAYOR_ES_MEJOR" });
    expect(PIPELINES_KPI.STOCKOUT).toMatchObject({ unidad: "PORCENTAJE", direccion: "MENOR_ES_MEJOR" });
    expect(PIPELINES_KPI.COBERTURA).toMatchObject({ unidad: "DIAS", direccion: "CONTEXTUAL" });
    expect(PIPELINES_KPI.TIEMPO_DECISION).toMatchObject({ unidad: "HORAS", direccion: "MENOR_ES_MEJOR" });
  });
});

describe("obtenerConfiguracionPipelineKpi", () => {
  it("devuelve la entrada canonica para un codigo conocido", () => {
    expect(obtenerConfiguracionPipelineKpi("OTIF")).toBe(PIPELINES_KPI.OTIF);
  });

  it("devuelve null para codigo desconocido o vacio", () => {
    expect(obtenerConfiguracionPipelineKpi("ALGO_QUE_NO_EXISTE")).toBeNull();
    expect(obtenerConfiguracionPipelineKpi("")).toBeNull();
  });
});
