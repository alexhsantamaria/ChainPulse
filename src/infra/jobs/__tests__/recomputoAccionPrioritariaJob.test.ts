// Pruebas -- encolarRecomputoAccionPrioritaria()/procesarRecomputoAccionPrioritaria()
// (S8-03) con un PgBoss falso (solo send/fetch/complete/fail) y
// tenantClient()/recomputarAccionPrioritariaAgregada() mockeados -- mismo
// criterio que purgaHuellaOrigenJob.test.ts: nunca depende de una
// conexion real a Postgres ni de "prisma generate" (bloqueado en este
// entorno).
import { describe, expect, it, vi, beforeEach } from "vitest";

const tenantClientMock = vi.fn();
vi.mock("../../prisma/tenantClient", () => ({ tenantClient: (...args: unknown[]) => tenantClientMock(...args) }));

const recomputarMock = vi.fn();
vi.mock("../../cadena/agregados/accionPrioritariaAgregada", () => ({
  recomputarAccionPrioritariaAgregada: (...args: unknown[]) => recomputarMock(...args),
}));

function crearBossFalso(overrides?: { jobs?: Array<{ id: string; data: { cadenaId: string; empresaId: string } }> }) {
  return {
    send: vi.fn().mockResolvedValue("job-id"),
    fetch: vi.fn().mockResolvedValue(overrides?.jobs ?? []),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- solo los 4 metodos de arriba hacen falta.
  } as any;
}

beforeEach(() => {
  tenantClientMock.mockReset();
  recomputarMock.mockReset();
});

describe("encolarRecomputoAccionPrioritaria", () => {
  it("encola el job con singletonKey=cadenaId y los mismos retry que encolarImportacionCsv()", async () => {
    const { encolarRecomputoAccionPrioritaria, COLA_RECOMPUTO_ACCION_PRIORITARIA } = await import(
      "../recomputoAccionPrioritariaJob"
    );
    const boss = crearBossFalso();

    await encolarRecomputoAccionPrioritaria(boss, { cadenaId: "cadena-1", empresaId: "empresa-1" });

    expect(boss.send).toHaveBeenCalledWith(
      COLA_RECOMPUTO_ACCION_PRIORITARIA,
      { cadenaId: "cadena-1", empresaId: "empresa-1" },
      { singletonKey: "cadena-1", retryLimit: 3, retryDelay: 30, retryBackoff: true },
    );
  });
});

describe("procesarRecomputoAccionPrioritaria", () => {
  it("sin jobs pendientes -- no llama a recomputarAccionPrioritariaAgregada ni a complete/fail", async () => {
    const { procesarRecomputoAccionPrioritaria } = await import("../recomputoAccionPrioritariaJob");
    const boss = crearBossFalso({ jobs: [] });

    const resultado = await procesarRecomputoAccionPrioritaria(boss);

    expect(resultado).toEqual({ procesados: 0 });
    expect(recomputarMock).not.toHaveBeenCalled();
    expect(boss.complete).not.toHaveBeenCalled();
    expect(boss.fail).not.toHaveBeenCalled();
  });

  it("procesa cada job retirado con un tenantClient scoped a SU empresaId y llama a complete() con el resultado", async () => {
    const clienteFalsoA = { nombre: "cliente-empresa-a" };
    const clienteFalsoB = { nombre: "cliente-empresa-b" };
    tenantClientMock.mockImplementation((empresaId: string) => (empresaId === "empresa-a" ? clienteFalsoA : clienteFalsoB));
    recomputarMock
      .mockResolvedValueOnce({ cadenaId: "cadena-1", totalHallazgos: 2, hallazgoGanadorId: "h-1" })
      .mockResolvedValueOnce({ cadenaId: "cadena-2", totalHallazgos: 0, hallazgoGanadorId: null });
    const { procesarRecomputoAccionPrioritaria, COLA_RECOMPUTO_ACCION_PRIORITARIA } = await import(
      "../recomputoAccionPrioritariaJob"
    );
    const boss = crearBossFalso({
      jobs: [
        { id: "job-1", data: { cadenaId: "cadena-1", empresaId: "empresa-a" } },
        { id: "job-2", data: { cadenaId: "cadena-2", empresaId: "empresa-b" } },
      ],
    });

    const resultado = await procesarRecomputoAccionPrioritaria(boss, 5);

    expect(resultado).toEqual({ procesados: 2 });
    expect(tenantClientMock).toHaveBeenNthCalledWith(1, "empresa-a");
    expect(tenantClientMock).toHaveBeenNthCalledWith(2, "empresa-b");
    expect(recomputarMock).toHaveBeenNthCalledWith(1, clienteFalsoA, "empresa-a", "cadena-1");
    expect(recomputarMock).toHaveBeenNthCalledWith(2, clienteFalsoB, "empresa-b", "cadena-2");
    expect(boss.complete).toHaveBeenNthCalledWith(1, COLA_RECOMPUTO_ACCION_PRIORITARIA, "job-1", {
      cadenaId: "cadena-1",
      totalHallazgos: 2,
      hallazgoGanadorId: "h-1",
    });
    expect(boss.complete).toHaveBeenNthCalledWith(2, COLA_RECOMPUTO_ACCION_PRIORITARIA, "job-2", {
      cadenaId: "cadena-2",
      totalHallazgos: 0,
      hallazgoGanadorId: null,
    });
    expect(boss.fail).not.toHaveBeenCalled();
  });

  it("respeta el batchSize pasado a boss.fetch() (default 10)", async () => {
    const { procesarRecomputoAccionPrioritaria, COLA_RECOMPUTO_ACCION_PRIORITARIA } = await import(
      "../recomputoAccionPrioritariaJob"
    );
    const boss = crearBossFalso({ jobs: [] });

    await procesarRecomputoAccionPrioritaria(boss);
    expect(boss.fetch).toHaveBeenCalledWith(COLA_RECOMPUTO_ACCION_PRIORITARIA, { batchSize: 10 });

    await procesarRecomputoAccionPrioritaria(boss, 25);
    expect(boss.fetch).toHaveBeenCalledWith(COLA_RECOMPUTO_ACCION_PRIORITARIA, { batchSize: 25 });
  });

  it("un job que falla se marca con fail(), no interrumpe el procesamiento del resto", async () => {
    recomputarMock
      .mockRejectedValueOnce(new Error("conexion caida"))
      .mockResolvedValueOnce({ cadenaId: "cadena-2", totalHallazgos: 1, hallazgoGanadorId: "h-2" });
    const { procesarRecomputoAccionPrioritaria, COLA_RECOMPUTO_ACCION_PRIORITARIA } = await import(
      "../recomputoAccionPrioritariaJob"
    );
    const boss = crearBossFalso({
      jobs: [
        { id: "job-1", data: { cadenaId: "cadena-1", empresaId: "empresa-a" } },
        { id: "job-2", data: { cadenaId: "cadena-2", empresaId: "empresa-a" } },
      ],
    });

    const resultado = await procesarRecomputoAccionPrioritaria(boss);

    expect(resultado).toEqual({ procesados: 2 });
    expect(boss.fail).toHaveBeenCalledWith(COLA_RECOMPUTO_ACCION_PRIORITARIA, "job-1", { mensaje: "conexion caida" });
    expect(boss.complete).toHaveBeenCalledWith(COLA_RECOMPUTO_ACCION_PRIORITARIA, "job-2", {
      cadenaId: "cadena-2",
      totalHallazgos: 1,
      hallazgoGanadorId: "h-2",
    });
  });

  it("un error que no es Error (string/objeto) igual se registra en fail() como texto", async () => {
    recomputarMock.mockRejectedValueOnce("algo raro");
    const { procesarRecomputoAccionPrioritaria, COLA_RECOMPUTO_ACCION_PRIORITARIA } = await import(
      "../recomputoAccionPrioritariaJob"
    );
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { cadenaId: "cadena-1", empresaId: "empresa-a" } }] });

    await procesarRecomputoAccionPrioritaria(boss);

    expect(boss.fail).toHaveBeenCalledWith(COLA_RECOMPUTO_ACCION_PRIORITARIA, "job-1", { mensaje: "algo raro" });
  });
});
