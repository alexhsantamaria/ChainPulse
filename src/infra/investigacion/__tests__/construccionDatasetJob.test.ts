// Pruebas -- encolarConstruccionDataset()/procesarConstruccionDataset()
// con un PgBoss falso (mismo patron que
// jobs/__tests__/purgaHuellaOrigenJob.test.ts) -- no depende de una
// conexion real a Postgres.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../prisma/client", () => ({ prisma: {} }));

const construirODecidirPublicacionMock = vi.fn();
const crearDatasetVersionBorradorMock = vi.fn();
vi.mock("../construccionDataset", () => ({
  construirODecidirPublicacion: (...args: unknown[]) => construirODecidirPublicacionMock(...args),
  crearDatasetVersionBorrador: (...args: unknown[]) => crearDatasetVersionBorradorMock(...args),
}));

function crearBossFalso(overrides?: { jobs?: Array<{ id: string; data: { datasetVersionId: string } }> }) {
  return {
    send: vi.fn().mockResolvedValue("job-id"),
    fetch: vi.fn().mockResolvedValue(overrides?.jobs ?? []),
    complete: vi.fn().mockResolvedValue(undefined),
    fail: vi.fn().mockResolvedValue(undefined),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- solo los 4 metodos de arriba hacen falta.
  } as any;
}

beforeEach(() => {
  construirODecidirPublicacionMock.mockReset();
  crearDatasetVersionBorradorMock.mockReset();
});

describe("encolarConstruccionDataset", () => {
  it("encola con singletonKey=datasetVersionId -- impide un segundo job activo para la misma version", async () => {
    const { encolarConstruccionDataset, COLA_CONSTRUCCION_DATASET } = await import("../construccionDatasetJob");
    const boss = crearBossFalso();

    await encolarConstruccionDataset(boss, { datasetVersionId: "version-1" });

    expect(boss.send).toHaveBeenCalledWith(
      COLA_CONSTRUCCION_DATASET,
      { datasetVersionId: "version-1" },
      expect.objectContaining({ singletonKey: "version-1" }),
    );
  });
});

describe("procesarConstruccionDataset", () => {
  it("sin jobs pendientes -- no llama a construirODecidirPublicacion ni a complete/fail", async () => {
    const { procesarConstruccionDataset } = await import("../construccionDatasetJob");
    const boss = crearBossFalso({ jobs: [] });

    const resultado = await procesarConstruccionDataset(boss);

    expect(resultado).toEqual({ procesados: 0 });
    expect(construirODecidirPublicacionMock).not.toHaveBeenCalled();
  });

  it("procesa cada job y llama a complete() con el resultado", async () => {
    construirODecidirPublicacionMock.mockResolvedValue({ ok: true, completo: true, publicado: true, datasetVersionId: "v1" });
    const { procesarConstruccionDataset, COLA_CONSTRUCCION_DATASET } = await import("../construccionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { datasetVersionId: "v1" } }] });

    const resultado = await procesarConstruccionDataset(boss);

    expect(resultado).toEqual({ procesados: 1 });
    expect(construirODecidirPublicacionMock).toHaveBeenCalledWith(expect.anything(), "v1", "job-1");
    expect(boss.complete).toHaveBeenCalledWith(COLA_CONSTRUCCION_DATASET, "job-1", {
      ok: true,
      completo: true,
      publicado: true,
      datasetVersionId: "v1",
    });
  });

  it("un no-op legitimo (ok:false, reclamada por otro worker) se marca complete(), nunca fail()", async () => {
    construirODecidirPublicacionMock.mockResolvedValue({ ok: false, motivo: "RECLAMADA_POR_OTRO_WORKER" });
    const { procesarConstruccionDataset } = await import("../construccionDatasetJob");
    const boss = crearBossFalso({ jobs: [{ id: "job-1", data: { datasetVersionId: "v1" } }] });

    await procesarConstruccionDataset(boss);

    expect(boss.complete).toHaveBeenCalled();
    expect(boss.fail).not.toHaveBeenCalled();
  });

  it("un job que lanza se marca con fail(), no interrumpe el procesamiento del resto", async () => {
    construirODecidirPublicacionMock
      .mockRejectedValueOnce(new Error("conexion caida"))
      .mockResolvedValueOnce({ ok: true, completo: false, datasetVersionId: "v2" });
    const { procesarConstruccionDataset, COLA_CONSTRUCCION_DATASET } = await import("../construccionDatasetJob");
    const boss = crearBossFalso({
      jobs: [
        { id: "job-1", data: { datasetVersionId: "v1" } },
        { id: "job-2", data: { datasetVersionId: "v2" } },
      ],
    });

    const resultado = await procesarConstruccionDataset(boss);

    expect(resultado).toEqual({ procesados: 2 });
    expect(boss.fail).toHaveBeenCalledWith(COLA_CONSTRUCCION_DATASET, "job-1", { mensaje: "conexion caida" });
    expect(boss.complete).toHaveBeenCalledWith(COLA_CONSTRUCCION_DATASET, "job-2", {
      ok: true,
      completo: false,
      datasetVersionId: "v2",
    });
  });

  it("respeta el batchSize pasado a boss.fetch()", async () => {
    const { procesarConstruccionDataset, COLA_CONSTRUCCION_DATASET } = await import("../construccionDatasetJob");
    const boss = crearBossFalso({ jobs: [] });

    await procesarConstruccionDataset(boss, 17);

    expect(boss.fetch).toHaveBeenCalledWith(COLA_CONSTRUCCION_DATASET, { batchSize: 17 });
  });
});
