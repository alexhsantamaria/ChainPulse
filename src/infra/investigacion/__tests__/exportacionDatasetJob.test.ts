// Pruebas -- encolarGeneracionExportacion()/procesarGeneracionExportacion()
// con un PgBoss falso (mismo patron que construccionDatasetJob.test.ts) --
// mockea "../generacionExportacion" para probar SOLO la logica del
// wrapper (fetch/complete/fail, calculo de esUltimoIntento), nunca la
// orquestacion real (ver generacionExportacion.test.ts para eso,
// incluido el marcado FALLIDA fenced por leasePropio).
//
// CORRECCION (ronda de revision de Alex, 2026-12-06): LimiteExportacion
// ExcedidoError se renombro a ExportacionFallidaTerminalError -- el
// wrapper ahora completa el job (boss.complete con accion:
// "FALLIDA_TERMINAL") en vez de llamar boss.fail() para este error,
// incluso en un intento INTERMEDIO (nunca es util reintentar un error
// que, por definicion, siempre repetiria el mismo resultado) -- ver
// prueba #9 de la lista de Alex.
//
// CORRECCION 3 (tercera ronda de revision de Alex, 2026-12-06): este
// wrapper YA NO llama a marcarExportacionFallida() el mismo -- esa
// decision vive ahora DENTRO de generarExportacionSolicitud(), fenced por
// su propio `leasePropio` (nunca por el sentinela compartido
// `FECHA_LEASE_LIBERADO`, que cualquier OTRO worker tambien pudo haber
// escrito al liberar SU lease mientras tanto -- ver generacionExportacion
// .ts, cabecera, el contraejemplo real de Alex). Por eso este archivo ya
// no mockea ni verifica `marcarExportacionFallida` -- solo verifica que
// el wrapper le PASE `esUltimoIntento` correctamente a
// generarExportacionSolicitud(); el fencing real se prueba en
// generacionExportacion.test.ts (describe "CORRECCION 3").
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../prisma/client", () => ({ prisma: {} }));

const generarExportacionSolicitudMock = vi.fn();
vi.mock("../generacionExportacion", async () => {
  const actual = await vi.importActual<typeof import("../generacionExportacion")>("../generacionExportacion");
  return {
    ...actual,
    generarExportacionSolicitud: (...args: unknown[]) => generarExportacionSolicitudMock(...args),
  };
});

function crearBossFalso(overrides?: { jobs?: Array<{ id: string; data: { solicitudId: string }; retryCount?: number; retryLimit?: number }> }) {
  return {
    send: vi.fn().mockResolvedValue("job-id"),
    fetch: vi.fn().mockResolvedValue(
      (overrides?.jobs ?? []).map((j) => ({ retryCount: 0, retryLimit: 3, ...j })),
    ),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- solo los 4 metodos de arriba hacen falta.
  } as any;
}

function almacenamientoFalso() {
  return { subir: vi.fn(), existe: vi.fn(), eliminar: vi.fn() };
}

beforeEach(() => {
  generarExportacionSolicitudMock.mockReset();
});

describe("encolarGeneracionExportacion", () => {
  it("#22 encola con singletonKey=solicitudId -- impide un segundo job activo para la misma solicitud", async () => {
    const { encolarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso();

    await encolarGeneracionExportacion(boss, { solicitudId: "solicitud-1" });

    expect(boss.send).toHaveBeenCalledWith(
      COLA_GENERACION_EXPORTACION,
      { solicitudId: "solicitud-1" },
      expect.objectContaining({ singletonKey: "solicitud-1", retryLimit: 3 }),
    );
  });

  it("pasa opciones.db (adaptador fromPrisma(tx)) cuando se provee, para encolar en la misma transaccion", async () => {
    const { encolarGeneracionExportacion } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso();
    const dbFalso = { executeSql: vi.fn() };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- doble falso minimo de Db de pg-boss, solo para verificar que se propaga.
    await encolarGeneracionExportacion(boss, { solicitudId: "solicitud-1" }, { db: dbFalso as any });

    expect(boss.send).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ db: dbFalso }));
  });
});

describe("procesarGeneracionExportacion", () => {
  it("sin jobs pendientes -- no llama a generarExportacionSolicitud ni a complete/fail", async () => {
    const { procesarGeneracionExportacion } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [] });

    const resultado = await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(resultado).toEqual({ procesados: 0 });
    expect(generarExportacionSolicitudMock).not.toHaveBeenCalled();
  });

  it("procesa cada job y llama a complete() con el resultado", async () => {
    generarExportacionSolicitudMock.mockResolvedValue({ ok: true, accion: "COMPLETADA" });
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { solicitudId: "s1" } }] });

    const resultado = await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(resultado).toEqual({ procesados: 1 });
    expect(boss.complete).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", { ok: true, accion: "COMPLETADA" });
    expect(boss.fail).not.toHaveBeenCalled();
  });

  it("#23 llama a boss.fetch con includeMetadata:true y el batchSize indicado", async () => {
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [] });

    await procesarGeneracionExportacion(boss, almacenamientoFalso(), 11);

    expect(boss.fetch).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, { batchSize: 11, includeMetadata: true });
  });

  it("#11 fallo transitorio en el ULTIMO intento permitido (retryCount>=retryLimit) -- le pasa esUltimoIntento=true a generarExportacionSolicitud() (que decide el marcado FALLIDA, fenced por SU leasePropio -- ver generacionExportacion.test.ts) y hace fail()", async () => {
    generarExportacionSolicitudMock.mockRejectedValue(new Error("timeout de red hacia R2"));
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { solicitudId: "s1" }, retryCount: 3, retryLimit: 3 }] });

    await procesarGeneracionExportacion(boss, almacenamientoFalso());

    // CORRECCION 3 (tercera ronda de revision de Alex, 2026-12-06): el
    // wrapper ya NO marca FALLIDA el mismo -- solo informa esUltimoIntento;
    // la orquestacion (mockeada aqui) decide con su propio leasePropio.
    expect(generarExportacionSolicitudMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      "s1",
      { esUltimoIntento: true },
    );
    expect(boss.fail).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", { mensaje: expect.stringContaining("timeout de red hacia R2") });
  });

  it("fallo transitorio en un intento INTERMEDIO (retryCount<retryLimit) -- le pasa esUltimoIntento=false a generarExportacionSolicitud(), y si hace fail() del job en pg-boss", async () => {
    generarExportacionSolicitudMock.mockRejectedValue(new Error("conexion caida"));
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { solicitudId: "s1" }, retryCount: 0, retryLimit: 3 }] });

    await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(generarExportacionSolicitudMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      "s1",
      { esUltimoIntento: false },
    );
    expect(boss.fail).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", { mensaje: expect.stringContaining("conexion caida") });
  });

  it("#9 (lista de Alex) ExportacionFallidaTerminalError (SIEMPRE terminal, ya marco FALLIDA dentro de la orquestacion) -- NUNCA se reintenta: completa el job con accion=FALLIDA_TERMINAL, jamas llama boss.fail() ni vuelve a marcar FALLIDA", async () => {
    const { ExportacionFallidaTerminalError } = await import("../generacionExportacion");
    generarExportacionSolicitudMock.mockRejectedValue(new ExportacionFallidaTerminalError("excede el limite"));
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    // Incluso en el ULTIMO intento -- ExportacionFallidaTerminalError nunca
    // debe disparar un SEGUNDO marcarExportacionFallida (la orquestacion
    // ya lo hizo ella misma antes de lanzar) ni un retry via boss.fail().
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { solicitudId: "s1" }, retryCount: 3, retryLimit: 3 }] });

    await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(boss.fail).not.toHaveBeenCalled();
    expect(boss.complete).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", { ok: true, accion: "FALLIDA_TERMINAL" });
  });

  it("#9 (lista de Alex) ExportacionFallidaTerminalError en un intento INTERMEDIO -- tampoco se reintenta (completa igual, nunca depende de retryCount/retryLimit)", async () => {
    const { ExportacionFallidaTerminalError } = await import("../generacionExportacion");
    generarExportacionSolicitudMock.mockRejectedValue(new ExportacionFallidaTerminalError("celda no publicable"));
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { solicitudId: "s1" }, retryCount: 0, retryLimit: 3 }] });

    await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(boss.fail).not.toHaveBeenCalled();
    expect(boss.complete).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", { ok: true, accion: "FALLIDA_TERMINAL" });
  });

  it("un job que lanza no interrumpe el procesamiento del resto del lote", async () => {
    generarExportacionSolicitudMock
      .mockRejectedValueOnce(new Error("fallo s1"))
      .mockResolvedValueOnce({ ok: true, accion: "COMPLETADA" });
    const { procesarGeneracionExportacion, COLA_GENERACION_EXPORTACION } = await import("../exportacionDatasetJob");
    const boss = crearBossFalso({
      jobs: [
        { id: "job-1", data: { solicitudId: "s1" } },
        { id: "job-2", data: { solicitudId: "s2" } },
      ],
    });

    const resultado = await procesarGeneracionExportacion(boss, almacenamientoFalso());

    expect(resultado).toEqual({ procesados: 2 });
    expect(boss.fail).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-1", expect.anything());
    expect(boss.complete).toHaveBeenCalledWith(COLA_GENERACION_EXPORTACION, "job-2", { ok: true, accion: "COMPLETADA" });
  });
});
