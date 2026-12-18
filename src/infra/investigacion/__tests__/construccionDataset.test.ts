// Pruebas -- job de construccion/recomputacion de DatasetVersion
// (Incremento 6, PR3). Mismo patron que
// src/infra/kpis/cobertura/__tests__/importar.test.ts: un `tx`/`prisma`
// de Prisma FALSO (vi.fn()), sin depender de una conexion real a
// Postgres -- @prisma/client se mockea porque, en este entorno, "prisma
// generate" sigue bloqueado (ver README.md) y las funciones bajo prueba
// reciben su cliente como parametro, nunca importan el singleton real.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@prisma/client", () => ({ Prisma: { join: (valores: unknown) => valores } }));
process.env.INVESTIGACION_ORG_HMAC_SECRET = "secreto-de-pruebas-no-real-0123456789";

import {
  reclamarDatasetVersion,
  crearDatasetVersionBorrador,
  evaluarCeldas,
  construirContribucion,
  construirCitaCualitativaAInsertar,
  procesarLoteConstruccion,
  construirODecidirPublicacion,
  parsearManifiesto,
  RECLAMO_TTL_MS,
  type ManifiestoConstruccion,
  type FilaHallazgoExpresLote,
  type FilaContribucionAlmacenada,
} from "../construccionDataset";
import { calcularOrgAnonimaIdEvaluacionAnonima } from "../orgAnonimaId";

const UMBRAL = 20;

function manifiestoVacio(overrides: Partial<ManifiestoConstruccion> = {}): ManifiestoConstruccion {
  return {
    version: 1,
    metrica: {
      filasExaminadas: 0,
      contribucionesAceptadas: 0,
      excluidasPorConsentimiento: 0,
      descartadasPorSnapshotInvalido: 0,
      citasCualitativasCreadas: 0,
    },
    ruleVersionAnonimizacion: "investigacion-anonimizacion-v1",
    ...overrides,
  };
}

function filaHallazgo(overrides: Partial<FilaHallazgoExpresLote> = {}): FilaHallazgoExpresLote {
  return {
    id: overrides.id ?? "hallazgo-1",
    evaluacionExpresV2Id: overrides.evaluacionExpresV2Id ?? "evaluacion-1",
    dimension: overrides.dimension ?? "SALUD",
    estadoCategoria: overrides.estadoCategoria ?? "ESTABLE",
    ruleVersion: overrides.ruleVersion ?? "v2-preliminary",
    // "in" en vez de "??" -- un override EXPLICITO de null (para probar
    // el caso "snapshot invalido") no debe caer al valor por defecto.
    contextoSnapshot: "contextoSnapshot" in overrides
      ? overrides.contextoSnapshot
      : {
          pais: "PE",
          sector: "Manufactura",
          subsector: null,
          rangoTamano: "PEQUENA",
          rolParticipante: "PROVEEDOR",
          tecnologia: "sap_erp",
          periodo: "2026-T4",
          preguntaCodigos: ["Q1", "Q2"],
        },
    createdAt: overrides.createdAt ?? new Date("2026-11-01T00:00:00.000Z"),
    // I6-24/I6-25 -- null por defecto (el caso normal: la mayoria de filas
    // no son la primera de su evaluacion, y muchas evaluaciones nunca
    // respondieron la pregunta de citas). Tanto "omitido" como "null
    // explicito" quieren el mismo default aca, a diferencia de
    // contextoSnapshot arriba -- "??" alcanza.
    citaCualitativaRedactada: overrides.citaCualitativaRedactada ?? null,
  };
}

function contribucion(orgId: string, overrides: Partial<FilaContribucionAlmacenada> = {}): FilaContribucionAlmacenada {
  return { dimension: "SALUD", sector: "Manufactura", orgAnonimaId: orgId, ...overrides };
}

function orgs(n: number, prefijo = "org"): FilaContribucionAlmacenada[] {
  return Array.from({ length: n }, (_, i) => contribucion(`${prefijo}-${i}`));
}

// ============================================================
// reclamarDatasetVersion -- reclamo seguro (impide que dos workers
// procesen la misma version a la vez)
// ============================================================
describe("reclamarDatasetVersion", () => {
  function txConFila(fila: { id: string; estado: string; manifiesto: unknown } | undefined) {
    return {
      $queryRaw: vi.fn().mockResolvedValue(fila ? [fila] : []),
      datasetVersion: { update: vi.fn().mockResolvedValue(undefined) },
    };
  }

  it("reclama una version BORRADOR sin reclamo previo", async () => {
    const tx = txConFila({ id: "v1", estado: "BORRADOR", manifiesto: null });
    const resultado = await reclamarDatasetVersion(tx, "v1", "job-A", new Date("2026-12-04T10:00:00.000Z"));
    expect(resultado.reclamado).toBe(true);
    expect(tx.datasetVersion.update).toHaveBeenCalledWith({
      where: { id: "v1" },
      data: expect.objectContaining({ construidoPorJobId: "job-A" }),
    });
  });

  it("no encontrada -- motivo NO_ENCONTRADA", async () => {
    const tx = txConFila(undefined);
    const resultado = await reclamarDatasetVersion(tx, "v1", "job-A", new Date());
    expect(resultado).toEqual({ reclamado: false, motivo: "NO_ENCONTRADA" });
  });

  it("no reclama una version ya PUBLICADA -- motivo NO_BORRADOR", async () => {
    const tx = txConFila({ id: "v1", estado: "PUBLICADO", manifiesto: null });
    const resultado = await reclamarDatasetVersion(tx, "v1", "job-A", new Date());
    expect(resultado).toEqual({ reclamado: false, motivo: "NO_BORRADOR", estado: "PUBLICADO" });
  });

  it("dos workers concurrentes: el segundo NO reclama mientras el primero sigue vigente (TTL no vencido)", async () => {
    const ahoraReclamoA = new Date("2026-12-04T10:00:00.000Z");
    const manifiestoConReclamoA = manifiestoVacio({ claim: { jobId: "job-A", claimedAt: ahoraReclamoA.toISOString() } });
    const tx = txConFila({ id: "v1", estado: "BORRADOR", manifiesto: manifiestoConReclamoA });

    const ahoraIntentoB = new Date(ahoraReclamoA.getTime() + 60_000); // 1 minuto despues, dentro del TTL
    const resultado = await reclamarDatasetVersion(tx, "v1", "job-B", ahoraIntentoB);

    expect(resultado).toEqual({ reclamado: false, motivo: "RECLAMADA_POR_OTRO_WORKER" });
    // Nunca escribe un claim nuevo si no pudo reclamar -- nunca pisa el
    // reclamo vigente de otro worker.
    expect(tx.datasetVersion.update).not.toHaveBeenCalled();
  });

  it("el MISMO job puede retomar su propio reclamo (reintento/resume, no es 'otro worker')", async () => {
    const ahoraReclamoA = new Date("2026-12-04T10:00:00.000Z");
    const manifiestoConReclamoA = manifiestoVacio({ claim: { jobId: "job-A", claimedAt: ahoraReclamoA.toISOString() } });
    const tx = txConFila({ id: "v1", estado: "BORRADOR", manifiesto: manifiestoConReclamoA });

    const resultado = await reclamarDatasetVersion(tx, "v1", "job-A", new Date(ahoraReclamoA.getTime() + 1_000));
    expect(resultado.reclamado).toBe(true);
  });

  it("un reclamo vencido (TTL expirado) deja de bloquear a un worker nuevo -- nunca bloquea para siempre por un worker caido", async () => {
    const ahoraReclamoA = new Date("2026-12-04T10:00:00.000Z");
    const manifiestoConReclamoA = manifiestoVacio({ claim: { jobId: "job-A", claimedAt: ahoraReclamoA.toISOString() } });
    const tx = txConFila({ id: "v1", estado: "BORRADOR", manifiesto: manifiestoConReclamoA });

    const ahoraIntentoC = new Date(ahoraReclamoA.getTime() + RECLAMO_TTL_MS + 1_000); // justo despues del TTL
    const resultado = await reclamarDatasetVersion(tx, "v1", "job-C", ahoraIntentoC);
    expect(resultado.reclamado).toBe(true);
  });
});

// ============================================================
// evaluarCeldas -- umbral de k-anonimato (19/20/21, repetidas, supresion,
// fallo cerrado en el nivel mas general)
// ============================================================
describe("evaluarCeldas", () => {
  it("exactamente 19 organizaciones -- NO publicable (bajo el umbral)", () => {
    const resultado = evaluarCeldas(orgs(19), UMBRAL, new Date());
    expect(resultado.publicado).toBe(false);
    expect(resultado.evaluacion.celdasSuprimidas).toBe(1);
    expect(resultado.evaluacion.detalle[0]!.resultado.publicable).toBe(false);
  });

  it("exactamente 20 organizaciones -- publicable (cumple el umbral exacto)", () => {
    const resultado = evaluarCeldas(orgs(20), UMBRAL, new Date());
    expect(resultado.publicado).toBe(true);
    expect(resultado.evaluacion.celdasSuprimidas).toBe(0);
    expect(resultado.totalOrganizaciones).toBe(20);
  });

  it("exactamente 21 organizaciones -- publicable", () => {
    const resultado = evaluarCeldas(orgs(21), UMBRAL, new Date());
    expect(resultado.publicado).toBe(true);
    expect(resultado.totalOrganizaciones).toBe(21);
  });

  it("organizaciones repetidas (mismo orgAnonimaId) NO incrementan k", () => {
    // 20 contribuciones, pero solo 5 orgAnonimaId distintos (repetidos 4
    // veces cada uno) -- k real es 5, muy por debajo del umbral.
    const contribuciones = Array.from({ length: 20 }, (_, i) => contribucion(`org-${i % 5}`));
    const resultado = evaluarCeldas(contribuciones, UMBRAL, new Date());
    expect(resultado.publicado).toBe(false);
    expect(resultado.totalOrganizaciones).toBe(5);
  });

  it("celda bajo el umbral en el nivel especifico pero publicable al generalizar (pool de sectores de la misma dimension)", () => {
    // 3 sectores distintos, 8 organizaciones cada uno (bajo el umbral a
    // nivel sector+dimension) mezclados por generalizarHastaUmbral()
    // hasta el nivel "dimension" (24 organizaciones en total, >= 20).
    const contribuciones = [
      ...Array.from({ length: 8 }, (_, i) => contribucion(`a-${i}`, { sector: "Manufactura" })),
      ...Array.from({ length: 8 }, (_, i) => contribucion(`b-${i}`, { sector: "Retail" })),
      ...Array.from({ length: 8 }, (_, i) => contribucion(`c-${i}`, { sector: "Logistica" })),
    ];
    const resultado = evaluarCeldas(contribuciones, UMBRAL, new Date());
    expect(resultado.publicado).toBe(true);
    expect(resultado.evaluacion.detalle[0]!.resultado).toMatchObject({ publicable: true, nivelUsado: "dimension" });
  });

  it("nivel general que TAMPOCO alcanza el umbral -- falla cerrado, el dataset no se publica", () => {
    const contribuciones = orgs(10); // una sola dimension, 10 organizaciones -- ni siquiera el nivel mas general alcanza 20
    const resultado = evaluarCeldas(contribuciones, UMBRAL, new Date());
    expect(resultado.publicado).toBe(false);
    expect(resultado.evaluacion.detalle[0]!.resultado).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO_EN_TODOS_LOS_NIVELES",
    });
  });

  it("ningun resultado suprimido expone el conteo exacto de organizaciones (fallar cerrado, PR2)", () => {
    const resultado = evaluarCeldas(orgs(5), UMBRAL, new Date());
    const json = JSON.stringify(resultado.evaluacion.detalle);
    expect(json).not.toContain("totalOrganizaciones");
  });
});

// ============================================================
// construirContribucion -- validacion del contextoSnapshot + ausencia de
// identificadores en la salida
// ============================================================
describe("construirContribucion", () => {
  it("construye una contribucion valida a partir de un snapshot bien formado", () => {
    const resultado = construirContribucion(filaHallazgo(), "version-1");
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.contribucion).toMatchObject({
        datasetVersionId: "version-1",
        origen: "EVALUACION_ANONIMA",
        dimension: "SALUD",
        pais: "PE",
        sector: "Manufactura",
        tecnologia: "sap_erp",
        periodo: "2026-T4",
      });
      expect(resultado.contribucion.orgAnonimaId).toBe(
        calcularOrgAnonimaIdEvaluacionAnonima("evaluacion-1"),
      );
    }
  });

  it("descarta la fila si contextoSnapshot es null/invalido -- nunca lanza", () => {
    const resultado = construirContribucion(filaHallazgo({ contextoSnapshot: null }), "version-1");
    expect(resultado).toEqual({ ok: false, motivo: "CONTEXTO_SNAPSHOT_AUSENTE_O_INVALIDO" });
  });

  it("descarta la fila si falta pais en el snapshot (NOT NULL en DatasetContribution)", () => {
    const resultado = construirContribucion(
      filaHallazgo({ contextoSnapshot: { sector: "Manufactura" } }),
      "version-1",
    );
    expect(resultado).toEqual({ ok: false, motivo: "PAIS_AUSENTE_EN_SNAPSHOT" });
  });

  it("tecnologia/periodo son opcionales -- un snapshot sin esos campos construye la contribucion igual, ambos null", () => {
    const resultado = construirContribucion(
      filaHallazgo({
        contextoSnapshot: {
          pais: "PE",
          sector: "Manufactura",
          subsector: null,
          rangoTamano: "PEQUENA",
          rolParticipante: "PROVEEDOR",
          preguntaCodigos: ["Q1"],
          // tecnologia/periodo deliberadamente ausentes -- Q5-fuente no
          // respondida, o un HallazgoExpres creado antes de esta
          // ampliacion.
        },
      }),
      "version-1",
    );
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.contribucion.tecnologia).toBeNull();
      expect(resultado.contribucion.periodo).toBeNull();
    }
  });

  it("la contribucion construida nunca incluye evaluacionExpresV2Id ni ningun otro identificador real", () => {
    const resultado = construirContribucion(filaHallazgo({ evaluacionExpresV2Id: "evaluacion-secreta-123" }), "v1");
    expect(resultado.ok).toBe(true);
    const json = JSON.stringify(resultado);
    expect(json).not.toContain("evaluacion-secreta-123");
  });
});

// ============================================================
// construirCitaCualitativaAInsertar -- funcion pura, null si no hay texto
// (el caso normal), fila a insertar si lo hay (I6-24/I6-25)
// ============================================================
describe("construirCitaCualitativaAInsertar", () => {
  it("devuelve null si citaCualitativaRedactada es null -- el caso normal (mayoria de filas)", () => {
    const resultado = construirCitaCualitativaAInsertar(filaHallazgo(), "version-1");
    expect(resultado).toBeNull();
  });

  it("devuelve la fila a insertar cuando hay texto ya redactado", () => {
    const resultado = construirCitaCualitativaAInsertar(
      filaHallazgo({ citaCualitativaRedactada: "el proveedor no avisó a tiempo [REDACTADO]" }),
      "version-1",
    );
    expect(resultado).toEqual({
      datasetVersionId: "version-1",
      textoRedactado: "el proveedor no avisó a tiempo [REDACTADO]",
    });
  });

  it("nunca incluye evaluacionExpresV2Id ni ningun otro identificador real en la fila construida", () => {
    const resultado = construirCitaCualitativaAInsertar(
      filaHallazgo({ evaluacionExpresV2Id: "evaluacion-secreta-456", citaCualitativaRedactada: "texto redactado" }),
      "version-1",
    );
    expect(JSON.stringify(resultado)).not.toContain("evaluacion-secreta-456");
  });
});

// ============================================================
// procesarLoteConstruccion -- exclusion por consentimiento, avance de
// checkpoint, insercion atomica
// ============================================================
describe("procesarLoteConstruccion", () => {
  function crearTx(opciones: {
    lote: FilaHallazgoExpresLote[];
    consentimientos: Array<{ evaluacionExpresV2Id: string; aceptado: boolean; retiradoEn: Date | null }>;
  }) {
    return {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce(opciones.lote) // obtenerSiguienteLoteHallazgosExpres
        .mockResolvedValueOnce(opciones.consentimientos), // obtenerConsentimientosVigentes
      datasetContribution: { createMany: vi.fn().mockResolvedValue({ count: opciones.lote.length }) },
      citaCualitativa: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
      datasetVersion: { update: vi.fn().mockResolvedValue(undefined) },
    };
  }

  it("excluye hallazgos sin consentimiento vigente (aceptado=false, retirado, o ausente)", async () => {
    const lote = [
      filaHallazgo({ id: "h1", evaluacionExpresV2Id: "e1" }),
      filaHallazgo({ id: "h2", evaluacionExpresV2Id: "e2" }),
      filaHallazgo({ id: "h3", evaluacionExpresV2Id: "e3" }),
      filaHallazgo({ id: "h4", evaluacionExpresV2Id: "e4" }),
    ];
    const tx = crearTx({
      lote,
      consentimientos: [
        { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }, // vigente -- incluida
        { evaluacionExpresV2Id: "e2", aceptado: false, retiradoEn: null }, // nunca acepto -- excluida
        { evaluacionExpresV2Id: "e3", aceptado: true, retiradoEn: new Date() }, // retirado -- excluida
        // e4: sin ninguna fila de consentimiento -- excluida (fail-closed)
      ],
    });

    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);

    expect(resultado.numAceptadas).toBe(1);
    expect(resultado.numExcluidasPorConsentimiento).toBe(3);
    expect(tx.datasetContribution.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima("e1") })],
    });
  });

  it("avanza el checkpoint incluso si TODAS las filas del lote fueron excluidas -- nunca reprocesa las mismas filas excluidas en bucle", async () => {
    const lote = [filaHallazgo({ id: "h1", evaluacionExpresV2Id: "e1", createdAt: new Date("2026-11-05T00:00:00Z") })];
    const tx = crearTx({ lote, consentimientos: [{ evaluacionExpresV2Id: "e1", aceptado: false, retiradoEn: null }] });

    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);

    expect(resultado.numAceptadas).toBe(0);
    expect(resultado.checkpointNuevo).toEqual({
      procesadoHastaCreatedAt: "2026-11-05T00:00:00.000Z",
      procesadoHastaId: "h1",
    });
    expect(tx.datasetContribution.createMany).not.toHaveBeenCalled();
    // El checkpoint SIGUE actualizandose aunque no se haya insertado nada.
    expect(tx.datasetVersion.update).toHaveBeenCalled();
  });

  it("lote vacio -- no-op, no toca datasetContribution ni datasetVersion", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([]),
      datasetContribution: { createMany: vi.fn() },
      citaCualitativa: { createMany: vi.fn() },
      datasetVersion: { update: vi.fn() },
    };
    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);
    expect(resultado.numFilas).toBe(0);
    expect(resultado.numCitasCualitativasCreadas).toBe(0);
    expect(tx.datasetContribution.createMany).not.toHaveBeenCalled();
    expect(tx.citaCualitativa.createMany).not.toHaveBeenCalled();
    expect(tx.datasetVersion.update).not.toHaveBeenCalled();
  });

  // I6-24/I6-25 (2026-12-16) -- citas cualitativas creadas junto con la
  // contribucion, en el mismo lote/transaccion.
  it("crea una CitaCualitativa cuando el hallazgo consentido trae texto ya redactado", async () => {
    const lote = [
      filaHallazgo({
        id: "h1",
        evaluacionExpresV2Id: "e1",
        citaCualitativaRedactada: "el proveedor no avisó a tiempo [REDACTADO]",
      }),
    ];
    const tx = crearTx({
      lote,
      consentimientos: [{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }],
    });

    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);

    expect(resultado.numCitasCualitativasCreadas).toBe(1);
    expect(tx.citaCualitativa.createMany).toHaveBeenCalledWith({
      data: [{ datasetVersionId: "version-1", textoRedactado: "el proveedor no avisó a tiempo [REDACTADO]" }],
    });
  });

  it("nunca crea CitaCualitativa para un hallazgo SIN consentimiento vigente, aunque traiga texto redactado", async () => {
    const lote = [
      filaHallazgo({
        id: "h1",
        evaluacionExpresV2Id: "e1",
        citaCualitativaRedactada: "texto que no deberia publicarse",
      }),
    ];
    const tx = crearTx({
      lote,
      consentimientos: [{ evaluacionExpresV2Id: "e1", aceptado: false, retiradoEn: null }],
    });

    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);

    expect(resultado.numCitasCualitativasCreadas).toBe(0);
    expect(tx.citaCualitativa.createMany).not.toHaveBeenCalled();
  });

  it("la mayoria de filas sin texto (null) no crean CitaCualitativa -- solo las que lo traen", async () => {
    const lote = [
      filaHallazgo({ id: "h1", evaluacionExpresV2Id: "e1" }), // citaCualitativaRedactada: null (default)
      filaHallazgo({
        id: "h2",
        evaluacionExpresV2Id: "e2",
        citaCualitativaRedactada: "unica cita de este lote",
      }),
    ];
    const tx = crearTx({
      lote,
      consentimientos: [
        { evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null },
        { evaluacionExpresV2Id: "e2", aceptado: true, retiradoEn: null },
      ],
    });

    const resultado = await procesarLoteConstruccion(tx, "version-1", manifiestoVacio(), 500);

    expect(resultado.numCitasCualitativasCreadas).toBe(1);
    expect(tx.citaCualitativa.createMany).toHaveBeenCalledWith({
      data: [{ datasetVersionId: "version-1", textoRedactado: "unica cita de este lote" }],
    });
  });

  it("acumula citasCualitativasCreadas en el manifiesto persistido, sumando sobre lo ya contado", async () => {
    const lote = [
      filaHallazgo({
        id: "h1",
        evaluacionExpresV2Id: "e1",
        citaCualitativaRedactada: "nueva cita",
      }),
    ];
    const tx = crearTx({
      lote,
      consentimientos: [{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }],
    });
    const manifiestoConCitasPrevias = manifiestoVacio({
      metrica: {
        filasExaminadas: 10,
        contribucionesAceptadas: 10,
        excluidasPorConsentimiento: 0,
        descartadasPorSnapshotInvalido: 0,
        citasCualitativasCreadas: 3,
      },
    });

    await procesarLoteConstruccion(tx, "version-1", manifiestoConCitasPrevias, 500);

    const llamada = tx.datasetVersion.update.mock.calls[0]![0];
    expect(llamada.data.manifiesto.metrica.citasCualitativasCreadas).toBe(4);
  });
});

// ============================================================
// construirODecidirPublicacion -- orquestacion completa: idempotencia,
// checkpoint/resume, atomicidad entre lotes, consentimiento en
// recomputacion, concurrencia, y ausencia de acceso a tablas de traza.
// ============================================================
describe("construirODecidirPublicacion", () => {
  function crearPrismaFalso(tx: Record<string, unknown>) {
    return { $transaction: vi.fn((cb: (tx: unknown) => unknown) => cb(tx)) };
  }

  function filaVersion(estado: string, manifiesto: ManifiestoConstruccion) {
    return { id: "version-1", estado, manifiesto };
  }

  it("un reintento EXACTO (nada nuevo que procesar) es un no-op: no duplica contribuciones, llega al mismo resultado", async () => {
    const manifiestoYaCompleto = manifiestoVacio({
      checkpoint: { procesadoHastaCreatedAt: "2026-11-05T00:00:00.000Z", procesadoHastaId: "h-ultimo" },
    });
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoYaCompleto)]) // reclamo
        .mockResolvedValueOnce([]) // siguiente lote: nada nuevo
        .mockResolvedValueOnce([]) // I6-12: evaluaciones_expres_v2 (vacio)
        .mockResolvedValueOnce([]) // I6-13: respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-13 (cambio): respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]) // I6-18: acciones elegidas (vacio)
        ,
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: UMBRAL }),
      },
      datasetContribution: {
        createMany: vi.fn(),
        findMany: vi.fn().mockResolvedValue(orgs(20)), // lo ya insertado en el intento anterior
      },
    };
    const prisma = crearPrismaFalso(tx);

    const resultado = await construirODecidirPublicacion(prisma, "version-1", "job-reintento", {
      ahora: () => new Date("2026-12-04T12:00:00.000Z"),
    });

    expect(resultado).toEqual({ ok: true, completo: true, publicado: true, datasetVersionId: "version-1" });
    expect(tx.datasetContribution.createMany).not.toHaveBeenCalled();
  });

  it("recuperacion desde checkpoint: retoma SOLO las filas posteriores al checkpoint persistido", async () => {
    const manifiestoConCheckpoint = manifiestoVacio({
      checkpoint: { procesadoHastaCreatedAt: "2026-11-05T00:00:00.000Z", procesadoHastaId: "h-5" },
      metrica: {
        filasExaminadas: 5,
        contribucionesAceptadas: 5,
        excluidasPorConsentimiento: 0,
        descartadasPorSnapshotInvalido: 0,
        citasCualitativasCreadas: 0,
      },
    });
    const filasRestantes = [filaHallazgo({ id: "h-6", evaluacionExpresV2Id: "e6", createdAt: new Date("2026-11-06T00:00:00Z") })];
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoConCheckpoint)]) // reclamo
        .mockResolvedValueOnce(filasRestantes) // lote 1: solo lo pendiente
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e6", aceptado: true, retiradoEn: null }]) // consentimientos
        .mockResolvedValueOnce([]) // lote 2: ya no queda nada
        .mockResolvedValueOnce([]) // I6-12: evaluaciones_expres_v2 (vacio)
        .mockResolvedValueOnce([]) // I6-13: respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-13 (cambio): respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]), // I6-18: acciones elegidas (vacio)
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: UMBRAL }),
      },
      datasetContribution: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn().mockResolvedValue(orgs(20)),
      },
    };
    const prisma = crearPrismaFalso(tx);

    const resultado = await construirODecidirPublicacion(prisma, "version-1", "job-resume", {
      ahora: () => new Date("2026-12-04T12:00:00.000Z"),
    });

    expect(resultado.ok).toBe(true);
    // Solo UNA fila nueva (h-6) -- nunca las 5 ya procesadas antes del checkpoint.
    expect(tx.datasetContribution.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima("e6") })],
    });
  });

  it("un fallo entre lotes NO publica resultados parciales -- el checkpoint del ultimo lote exitoso queda a salvo, el error se re-lanza", async () => {
    const lote1 = [filaHallazgo({ id: "h-1", evaluacionExpresV2Id: "e1", createdAt: new Date("2026-11-01T00:00:00Z") })];
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoVacio())]) // reclamo
        .mockResolvedValueOnce(lote1) // lote 1: una fila
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]) // consentimiento lote 1
        .mockRejectedValueOnce(new Error("conexion caida justo antes del lote 2")), // lote 2: explota
      datasetVersion: { update: vi.fn().mockResolvedValue(undefined) },
      datasetContribution: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = crearPrismaFalso(tx);

    await expect(
      construirODecidirPublicacion(prisma, "version-1", "job-fallo", {
        ahora: () => new Date("2026-12-04T12:00:00.000Z"),
      }),
    ).rejects.toThrow("conexion caida justo antes del lote 2");

    // El lote 1 SI se confirmo (insert + checkpoint, su propia transaccion).
    expect(tx.datasetContribution.createMany).toHaveBeenCalledTimes(1);
    const llamadas = tx.datasetVersion.update.mock.calls as Array<
      [{ data?: { estado?: string; manifiesto?: ManifiestoConstruccion } }]
    >;
    // Nunca se llego a marcar PUBLICADO -- ninguna llamada a update() trae estado: "PUBLICADO".
    expect(llamadas.some(([args]) => args.data?.estado === "PUBLICADO")).toBe(false);
    // Se registro un ultimoError sanitizado junto al checkpoint valido.
    const ultimaLlamada = llamadas[llamadas.length - 1]![0];
    expect(ultimaLlamada.data?.manifiesto?.ultimoError?.mensaje).toContain("conexion caida");
  });

  it("retiro de consentimiento excluye la contribucion EN RECOMPUTACION (una version nueva, desde cero)", async () => {
    const hallazgo = filaHallazgo({ id: "h-1", evaluacionExpresV2Id: "e1", createdAt: new Date("2026-11-01T00:00:00Z") });

    // Primera corrida (version 1): consentimiento vigente -- SI se incluye.
    const txV1 = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoVacio())])
        .mockResolvedValueOnce([hallazgo])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]) // I6-12: evaluaciones_expres_v2 (vacio)
        .mockResolvedValueOnce([]) // I6-13: respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-13 (cambio): respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]), // I6-18: acciones elegidas (vacio)
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: UMBRAL }),
      },
      datasetContribution: { createMany: vi.fn().mockResolvedValue({ count: 1 }), findMany: vi.fn().mockResolvedValue(orgs(20)) },
    };
    await construirODecidirPublicacion({ $transaction: vi.fn((cb: (t: unknown) => unknown) => cb(txV1)) }, "version-1", "job-v1", {
      ahora: () => new Date("2026-12-01T00:00:00.000Z"),
    });
    expect(txV1.datasetContribution.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ orgAnonimaId: calcularOrgAnonimaIdEvaluacionAnonima("e1") })],
    });

    // Recomputacion (version 2, checkpoint reiniciado desde cero):
    // consentimiento retirado -- NO se incluye esta vez.
    const txV2 = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoVacio())])
        .mockResolvedValueOnce([hallazgo])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: new Date("2026-12-02T00:00:00Z") }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]) // I6-12: evaluaciones_expres_v2 (vacio)
        .mockResolvedValueOnce([]) // I6-13: respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-13 (cambio): respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]), // I6-18: acciones elegidas (vacio)
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: UMBRAL }),
      },
      datasetContribution: { createMany: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
    };
    await construirODecidirPublicacion({ $transaction: vi.fn((cb: (t: unknown) => unknown) => cb(txV2)) }, "version-2", "job-v2", {
      ahora: () => new Date("2026-12-03T00:00:00.000Z"),
    });
    expect(txV2.datasetContribution.createMany).not.toHaveBeenCalled();
  });

  it("dos workers concurrentes no duplican: el segundo intento (misma version, mientras el primero sigue vigente) es un no-op", async () => {
    const manifiestoConReclamoVigente = manifiestoVacio({
      claim: { jobId: "job-A", claimedAt: "2026-12-04T12:00:00.000Z" },
    });
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoConReclamoVigente)]),
      datasetVersion: { update: vi.fn() },
      datasetContribution: { createMany: vi.fn() },
    };
    const prisma = crearPrismaFalso(tx);

    const resultado = await construirODecidirPublicacion(prisma, "version-1", "job-B", {
      ahora: () => new Date("2026-12-04T12:00:30.000Z"), // 30s despues -- muy dentro del TTL de 10 min
    });

    expect(resultado).toEqual({ ok: false, motivo: "RECLAMADA_POR_OTRO_WORKER" });
    expect(tx.datasetContribution.createMany).not.toHaveBeenCalled();
    expect(tx.datasetVersion.update).not.toHaveBeenCalled();
  });

  it("nunca accede a hallazgos_expres_traza ni a evaluaciones_expres_v2 -- cualquier lectura de esas tablas haria fallar la corrida completa", async () => {
    const lote = [filaHallazgo({ id: "h-1", evaluacionExpresV2Id: "e1" })];
    const tx: Record<string, unknown> = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoVacio())])
        .mockResolvedValueOnce(lote)
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]) // I6-12: evaluaciones_expres_v2 (vacio, via $queryRaw -- nunca via tx.evaluacionExpresV2)
        .mockResolvedValueOnce([]) // I6-13: respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-13 (cambio): respuestas (vacio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]), // I6-18: acciones elegidas (vacio)
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: UMBRAL }),
      },
      datasetContribution: { createMany: vi.fn().mockResolvedValue({ count: 1 }), findMany: vi.fn().mockResolvedValue(orgs(20)) },
    };
    // Cualquier acceso a estas dos propiedades (equivalentes a las tablas
    // prohibidas) tira -- si el codigo de produccion las tocara alguna
    // vez, esta prueba fallaria con ese error, no silenciosamente.
    Object.defineProperty(tx, "hallazgoExpresTraza", {
      get() {
        throw new Error("PROHIBIDO: acceso a hallazgos_expres_traza");
      },
    });
    Object.defineProperty(tx, "evaluacionExpresV2", {
      get() {
        throw new Error("PROHIBIDO: acceso a evaluaciones_expres_v2");
      },
    });

    const resultado = await construirODecidirPublicacion(
      { $transaction: vi.fn((cb: (t: unknown) => unknown) => cb(tx)) },
      "version-1",
      "job-sin-traza",
      { ahora: () => new Date("2026-12-04T12:00:00.000Z") },
    );
    expect(resultado.ok).toBe(true);
  });

  it("I6-12/I6-13 -- el manifiesto final persistido trae tiemposAbandono, tasaNoSe y tasaCambioRespuesta (serializados, nunca un Map crudo)", async () => {
    const hallazgo = filaHallazgo({ id: "h-1", evaluacionExpresV2Id: "e1", createdAt: new Date("2026-11-01T00:00:00Z") });
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([filaVersion("BORRADOR", manifiestoVacio())]) // reclamo
        .mockResolvedValueOnce([hallazgo]) // lote 1
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]) // consentimiento lote 1
        .mockResolvedValueOnce([]) // lote 2: nada mas
        // I6-12 -- una completada (con primerHallazgoEn) de la misma evaluacion e1.
        .mockResolvedValueOnce([
          { id: "e1", creadaEn: new Date("2026-11-01T00:00:00Z"), primerHallazgoEn: new Date("2026-11-01T00:01:00Z") },
        ])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]) // consentimiento I6-12
        // I6-13 -- una respuesta "no se" de Q1, misma evaluacion.
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", noSabe: true, preguntaCodigo: "Q1" }])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]) // consentimiento I6-13
        // I6-13 (cambio) -- esa misma respuesta de Q1, cambiada una vez.
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", vecesModificada: 1, preguntaCodigo: "Q1" }])
        .mockResolvedValueOnce([{ evaluacionExpresV2Id: "e1", aceptado: true, retiradoEn: null }]) // consentimiento I6-13 (cambio)
        .mockResolvedValueOnce([]) // I6-15: pares de mapa (vacio)
        .mockResolvedValueOnce([]) // I6-16: observaciones de KPI (vacio)
        .mockResolvedValueOnce([]), // I6-18: acciones elegidas (vacio)
      datasetVersion: {
        update: vi.fn().mockResolvedValue(undefined),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ umbralOrganizaciones: 1 }),
      },
      datasetContribution: { createMany: vi.fn().mockResolvedValue({ count: 1 }), findMany: vi.fn().mockResolvedValue(orgs(1)) },
    };

    await construirODecidirPublicacion(
      { $transaction: vi.fn((cb: (t: unknown) => unknown) => cb(tx)) },
      "version-1",
      "job-i6-12-13",
      { ahora: () => new Date("2026-11-01T03:00:00.000Z") },
    );

    const llamadas = tx.datasetVersion.update.mock.calls as Array<[{ data?: { manifiesto?: ManifiestoConstruccion } }]>;
    const ultimoManifiesto = llamadas[llamadas.length - 1]![0].data?.manifiesto;
    expect(ultimoManifiesto?.tiemposAbandono?.totalCompletadas).toBe(1);
    // tasaNoSe debe quedar como Record plano (JSON-seguro), nunca un Map --
    // si fuera un Map, JSON.stringify/manifiestoAJson lo habria vaciado a "{}".
    expect(ultimoManifiesto?.tasaNoSe?.tasaPorPregunta).toEqual({ Q1: { publicable: true, valor: 1 } });
    expect(ultimoManifiesto?.tasaNoSe?.totalRespuestasPorPregunta).toEqual({ Q1: 1 });
    // I6-13 (cambio) -- misma validacion, para el agregado hermano.
    expect(ultimoManifiesto?.tasaCambioRespuesta?.tasaPorPregunta).toEqual({ Q1: { publicable: true, valor: 1 } });
    expect(ultimoManifiesto?.tasaCambioRespuesta?.totalRespuestasPorPregunta).toEqual({ Q1: 1 });
  });
});

// ============================================================
// parsearManifiesto -- defensivo ante JSON ausente/corrupto
// ============================================================
describe("parsearManifiesto", () => {
  it("un manifiesto null/corrupto se trata como 'sin checkpoint todavia', nunca lanza", () => {
    expect(parsearManifiesto(null).checkpoint).toBeUndefined();
    expect(parsearManifiesto("texto-invalido" as unknown).checkpoint).toBeUndefined();
    expect(parsearManifiesto({}).metrica.filasExaminadas).toBe(0);
  });
});

// ============================================================
// crearDatasetVersionBorrador -- numeracion incremental
// ============================================================
describe("crearDatasetVersionBorrador", () => {
  it("usa numero = 1 si no existe ninguna version previa", async () => {
    const tx = {
      datasetVersion: {
        aggregate: vi.fn().mockResolvedValue({ _max: { numero: null } }),
        create: vi.fn().mockResolvedValue({ id: "v-nueva", numero: 1 }),
      },
    };
    const resultado = await crearDatasetVersionBorrador(tx);
    expect(resultado).toEqual({ id: "v-nueva", numero: 1 });
    expect(tx.datasetVersion.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ numero: 1, estado: "BORRADOR" }) }),
    );
  });

  it("usa numero = max(numero)+1 si ya existen versiones previas", async () => {
    const tx = {
      datasetVersion: {
        aggregate: vi.fn().mockResolvedValue({ _max: { numero: 3 } }),
        create: vi.fn().mockResolvedValue({ id: "v-nueva", numero: 4 }),
      },
    };
    const resultado = await crearDatasetVersionBorrador(tx);
    expect(resultado.numero).toBe(4);
  });
});

beforeEach(() => {
  vi.clearAllMocks();
});
