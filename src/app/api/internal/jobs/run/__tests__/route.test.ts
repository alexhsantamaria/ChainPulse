// Pruebas -- GET /api/internal/jobs/run (PR7, Objetivo 5): confirma que
// la integracion de las colas nuevas (construccion de dataset,
// generacion de exportacion, invalidacion/expiracion de exportaciones)
// nunca rompe las colas existentes (purga, importaciones CSV) y que un
// fallo aislado de CUALQUIER cola no oculta el resultado de las demas
// (#23). Todo mockeado -- nunca toca pg-boss ni Postgres reales.
import { describe, expect, it, vi, beforeEach } from "vitest";

process.env.CRON_SECRET = "secreto-de-prueba";

vi.mock("@/infra/prisma/client", () => ({ prisma: {} }));

const BOSS_FALSO = { nombre: "boss-falso" };
const obtenerBossMock = vi.fn().mockResolvedValue(BOSS_FALSO);
vi.mock("@/infra/jobs/pgBoss", () => ({ obtenerBoss: (...args: unknown[]) => obtenerBossMock(...args) }));

const encolarPurgaMock = vi.fn().mockResolvedValue(undefined);
const procesarPurgaMock = vi.fn().mockResolvedValue({ purgados: 0 });
vi.mock("@/infra/jobs/purgaHuellaOrigenJob", () => ({
  encolarPurgaHuellaOrigen: (...args: unknown[]) => encolarPurgaMock(...args),
  procesarPurgaHuellaOrigen: (...args: unknown[]) => procesarPurgaMock(...args),
}));

const procesarImportacionesCsvMock = vi.fn().mockResolvedValue({ procesados: 0 });
vi.mock("@/infra/kpis/cobertura/job", () => ({
  procesarImportacionesCsv: (...args: unknown[]) => procesarImportacionesCsvMock(...args),
}));

// S8-03 -- cola de recomputo de AccionPrioritariaAgregada, mismo patron
// de mock que las demas colas de respaldo.
const procesarRecomputoAccionPrioritariaMock = vi.fn().mockResolvedValue({ procesados: 0 });
vi.mock("@/infra/jobs/recomputoAccionPrioritariaJob", () => ({
  procesarRecomputoAccionPrioritaria: (...args: unknown[]) => procesarRecomputoAccionPrioritariaMock(...args),
}));

const procesarConstruccionDatasetMock = vi.fn().mockResolvedValue({ procesados: 0 });
vi.mock("@/infra/investigacion/construccionDatasetJob", () => ({
  procesarConstruccionDataset: (...args: unknown[]) => procesarConstruccionDatasetMock(...args),
}));

const procesarGeneracionExportacionMock = vi.fn().mockResolvedValue({ procesados: 0 });
vi.mock("@/infra/investigacion/exportacionDatasetJob", () => ({
  procesarGeneracionExportacion: (...args: unknown[]) => procesarGeneracionExportacionMock(...args),
}));

const invalidarExportacionesMock = vi.fn().mockResolvedValue({ procesadas: 0 });
const expirarExportacionesMock = vi.fn().mockResolvedValue({ procesadas: 0 });
const limpiarExportacionCanceladaMock = vi.fn().mockResolvedValue({ procesadas: 0 });
const reencolarLeaseVencidoMock = vi.fn().mockResolvedValue({ procesadas: 0 });
vi.mock("@/infra/investigacion/exportacionMantenimiento", () => ({
  invalidarExportacionesPorDatasetRetirado: (...args: unknown[]) => invalidarExportacionesMock(...args),
  expirarSolicitudesExportacionCompletadas: (...args: unknown[]) => expirarExportacionesMock(...args),
  limpiarObjetosExportacionCancelada: (...args: unknown[]) => limpiarExportacionCanceladaMock(...args),
  // CORRECCION (segunda ronda de revision de Alex, 2026-12-06): nueva pieza
  // de mantenimiento (reencolado de leases vencidos) -- mismo patron de
  // mock que las tres anteriores.
  reencolarExportacionesConLeaseVencido: (...args: unknown[]) => reencolarLeaseVencidoMock(...args),
}));

vi.mock("@/infra/investigacion/almacenamientoExportacion", () => ({
  ClienteAlmacenamientoExportacionR2: class {},
}));

// RF24 PR-E -- cableado nuevo de las 3 funciones SQL de mantenimiento
// de solicitudes_derechos (reconciliacion/expiracion/purga), mismo
// patron de mock que las piezas de exportacionMantenimiento de arriba.
const reconciliarSolicitudesDerechosMock = vi.fn().mockResolvedValue({ canceladasPorAgotamiento: 0 });
const expirarSolicitudesDerechosMock = vi.fn().mockResolvedValue({ expiradasConToken: 0, expiradasSinToken: 0 });
const purgarSolicitudesDerechosMock = vi
  .fn()
  .mockResolvedValue({ secretosPurgados: 0, filasEliminadas: 0, intentosDescartadosPurgados: 0 });
vi.mock("@/infra/rf24/mantenimientoSolicitudesDerechos", () => ({
  reconciliarSolicitudesDerechosAgotadas: (...args: unknown[]) => reconciliarSolicitudesDerechosMock(...args),
  expirarSolicitudesDerechosVencidas: (...args: unknown[]) => expirarSolicitudesDerechosMock(...args),
  purgarSolicitudesDerechosSegunRetencion: (...args: unknown[]) => purgarSolicitudesDerechosMock(...args),
}));

function construirRequestAutorizada(): Request {
  return new Request("https://plataforma.example.com/api/internal/jobs/run", {
    headers: { authorization: "Bearer secreto-de-prueba" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  obtenerBossMock.mockResolvedValue(BOSS_FALSO);
  encolarPurgaMock.mockResolvedValue(undefined);
  procesarPurgaMock.mockResolvedValue({ purgados: 3 });
  procesarImportacionesCsvMock.mockResolvedValue({ procesados: 1 });
  procesarRecomputoAccionPrioritariaMock.mockResolvedValue({ procesados: 9 });
  procesarConstruccionDatasetMock.mockResolvedValue({ procesados: 2 });
  procesarGeneracionExportacionMock.mockResolvedValue({ procesados: 4 });
  invalidarExportacionesMock.mockResolvedValue({ procesadas: 5 });
  expirarExportacionesMock.mockResolvedValue({ procesadas: 6 });
  limpiarExportacionCanceladaMock.mockResolvedValue({ procesadas: 7 });
  reencolarLeaseVencidoMock.mockResolvedValue({ procesadas: 8 });
  reconciliarSolicitudesDerechosMock.mockResolvedValue({ canceladasPorAgotamiento: 10 });
  expirarSolicitudesDerechosMock.mockResolvedValue({ expiradasConToken: 11, expiradasSinToken: 12 });
  purgarSolicitudesDerechosMock.mockResolvedValue({
    secretosPurgados: 13,
    filasEliminadas: 14,
    intentosDescartadosPurgados: 15,
  });
});

describe("GET /api/internal/jobs/run", () => {
  it("sin autorizacion -- 401, nunca llama a ninguna cola", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("https://plataforma.example.com/api/internal/jobs/run"));

    expect(respuesta.status).toBe(401);
    expect(obtenerBossMock).not.toHaveBeenCalled();
  });

  it("#23 procesa TODAS las colas (purga, importaciones, construccion de dataset, generacion/invalidacion/expiracion de exportaciones, recomputo de accion prioritaria) y agrega sus resultados", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual(
      expect.objectContaining({
        ok: true,
        purgados: 3,
        importacionesCsv: { procesados: 1 },
        construccionDataset: { procesados: 2 },
        generacionExportacion: { procesados: 4 },
        invalidacionExportacion: { procesadas: 5 },
        expiracionExportacion: { procesadas: 6 },
        limpiezaExportacionCancelada: { procesadas: 7 },
        reencoladoLeaseVencido: { procesadas: 8 },
        recomputoAccionPrioritaria: { procesados: 9 },
        reconciliacionSolicitudesDerechos: { canceladasPorAgotamiento: 10 },
        expiracionSolicitudesDerechos: { expiradasConToken: 11, expiradasSinToken: 12 },
        purgaSolicitudesDerechos: { secretosPurgados: 13, filasEliminadas: 14, intentosDescartadosPurgados: 15 },
      }),
    );
    expect(procesarConstruccionDatasetMock).toHaveBeenCalledWith(BOSS_FALSO);
    expect(procesarGeneracionExportacionMock).toHaveBeenCalledWith(BOSS_FALSO, expect.anything());
    // CORRECCION (segunda ronda, 2026-12-06): reencolarExportacionesConLeaseVencido
    // necesita el boss (encola jobs), a diferencia de las otras tres piezas
    // de mantenimiento que solo usan prisma.
    expect(reencolarLeaseVencidoMock).toHaveBeenCalledWith(expect.anything(), BOSS_FALSO);
  });

  it("un fallo aislado en reencoladoLeaseVencido no oculta el resto (pieza nueva de la segunda correccion, 2026-12-06)", async () => {
    reencolarLeaseVencidoMock.mockRejectedValue(new Error("fallo reencolado"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.reencoladoLeaseVencido).toEqual({ procesadas: 0 });
    expect(cuerpo.limpiezaExportacionCancelada).toEqual({ procesadas: 7 });
    expect(cuerpo.expiracionExportacion).toEqual({ procesadas: 6 });
    expect(cuerpo.invalidacionExportacion).toEqual({ procesadas: 5 });
  });

  it("un fallo aislado en construccionDataset no oculta los resultados de las demas colas", async () => {
    procesarConstruccionDatasetMock.mockRejectedValue(new Error("fallo construccion"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.construccionDataset).toEqual({ procesados: 0 }); // valor por defecto, nunca el resultado del intento fallido
    expect(cuerpo.importacionesCsv).toEqual({ procesados: 1 });
    expect(cuerpo.generacionExportacion).toEqual({ procesados: 4 });
    expect(cuerpo.invalidacionExportacion).toEqual({ procesadas: 5 });
    expect(cuerpo.expiracionExportacion).toEqual({ procesadas: 6 });
  });

  it("un fallo aislado en recomputoAccionPrioritaria (S8-03) no oculta el resto de las colas", async () => {
    procesarRecomputoAccionPrioritariaMock.mockRejectedValue(new Error("fallo recomputo"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.recomputoAccionPrioritaria).toEqual({ procesados: 0 });
    expect(cuerpo.importacionesCsv).toEqual({ procesados: 1 });
    expect(cuerpo.construccionDataset).toEqual({ procesados: 2 });
    expect(cuerpo.generacionExportacion).toEqual({ procesados: 4 });
  });

    it("un fallo aislado en generacionExportacion no interrumpe invalidacion ni expiracion (cada una en su propio try/catch)", async () => {
    procesarGeneracionExportacionMock.mockRejectedValue(new Error("fallo generacion"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.generacionExportacion).toEqual({ procesados: 0 });
    expect(invalidarExportacionesMock).toHaveBeenCalled();
    expect(expirarExportacionesMock).toHaveBeenCalled();
    expect(cuerpo.invalidacionExportacion).toEqual({ procesadas: 5 });
    expect(cuerpo.expiracionExportacion).toEqual({ procesadas: 6 });
  });

  it("un fallo aislado en invalidacionExportacion no impide que expiracion corra ni oculta el resto", async () => {
    invalidarExportacionesMock.mockRejectedValue(new Error("fallo invalidacion"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.invalidacionExportacion).toEqual({ procesadas: 0 });
    expect(expirarExportacionesMock).toHaveBeenCalled();
    expect(cuerpo.expiracionExportacion).toEqual({ procesadas: 6 });
  });

  it("un fallo aislado en limpiezaExportacionCancelada no oculta el resto (pieza nueva de la correccion 2026-12-06)", async () => {
    limpiarExportacionCanceladaMock.mockRejectedValue(new Error("fallo limpieza"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.limpiezaExportacionCancelada).toEqual({ procesadas: 0 });
    expect(cuerpo.expiracionExportacion).toEqual({ procesadas: 6 });
    expect(cuerpo.invalidacionExportacion).toEqual({ procesadas: 5 });
  });

  it("un fallo de la purga (la cola original, pre-PR7) sigue devolviendo 500 general -- el comportamiento previo no cambia", async () => {
    procesarPurgaMock.mockRejectedValue(new Error("fallo purga"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());

    expect(respuesta.status).toBe(500);
  });

  it("RF24 PR-E -- un fallo aislado en la reconciliacion de solicitudes_derechos no oculta el resto", async () => {
    reconciliarSolicitudesDerechosMock.mockRejectedValue(new Error("fallo reconciliacion rf24"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.reconciliacionSolicitudesDerechos).toEqual({ canceladasPorAgotamiento: 0 });
    expect(expirarSolicitudesDerechosMock).toHaveBeenCalled();
    expect(purgarSolicitudesDerechosMock).toHaveBeenCalled();
    expect(cuerpo.expiracionSolicitudesDerechos).toEqual({ expiradasConToken: 11, expiradasSinToken: 12 });
    expect(cuerpo.purgaSolicitudesDerechos).toEqual({
      secretosPurgados: 13,
      filasEliminadas: 14,
      intentosDescartadosPurgados: 15,
    });
  });

  it("RF24 PR-E -- un fallo aislado en la expiracion de solicitudes_derechos no oculta el resto", async () => {
    expirarSolicitudesDerechosMock.mockRejectedValue(new Error("fallo expiracion rf24"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.expiracionSolicitudesDerechos).toEqual({ expiradasConToken: 0, expiradasSinToken: 0 });
    expect(purgarSolicitudesDerechosMock).toHaveBeenCalled();
    expect(cuerpo.reconciliacionSolicitudesDerechos).toEqual({ canceladasPorAgotamiento: 10 });
    expect(cuerpo.purgaSolicitudesDerechos).toEqual({
      secretosPurgados: 13,
      filasEliminadas: 14,
      intentosDescartadosPurgados: 15,
    });
  });

  it("RF24 PR-E -- un fallo aislado en la purga de solicitudes_derechos no oculta el resto", async () => {
    purgarSolicitudesDerechosMock.mockRejectedValue(new Error("fallo purga rf24"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirRequestAutorizada());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.purgaSolicitudesDerechos).toEqual({
      secretosPurgados: 0,
      filasEliminadas: 0,
      intentosDescartadosPurgados: 0,
    });
    expect(cuerpo.reconciliacionSolicitudesDerechos).toEqual({ canceladasPorAgotamiento: 10 });
    expect(cuerpo.expiracionSolicitudesDerechos).toEqual({ expiradasConToken: 11, expiradasSinToken: 12 });
  });
});
