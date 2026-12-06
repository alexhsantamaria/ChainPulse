import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCION_DESCARGAR_EXPORTACION,
  autorizarDescargaExportacionInvestigador,
} from "../descargaExportacion";
import { FalloRegistroAuditoriaError } from "../accesoInvestigador";

const AHORA = new Date("2026-12-06T12:00:00.000Z");

function fila(overrides: Record<string, unknown> = {}) {
  return {
    id: "solicitud1",
    usuarioPlataformaId: "investigador1",
    datasetVersionId: "dataset1",
    estado: "COMPLETADA",
    formato: "CSV",
    expiraEn: new Date("2026-12-06T13:00:00.000Z"),
    objetoStorageKey: "research/exports/dataset1/solicitud1.csv",
    datasetVersion: { estado: "PUBLICADO" },
    ...overrides,
  };
}

function tx(resultado: unknown = fila()) {
  return {
    solicitudExportacionInvestigador: { findFirst: vi.fn().mockResolvedValue(resultado) },
    bitacoraAccesoInvestigador: { create: vi.fn().mockResolvedValue({ id: "audit1" }) },
  };
}

describe("autorizarDescargaExportacionInvestigador", () => {
  beforeEach(() => vi.clearAllMocks());

  it("autoriza una exportacion propia, completada, vigente y de dataset publicado", async () => {
    const cliente = tx();
    const resultado = await autorizarDescargaExportacionInvestigador(cliente, {
      usuarioPlataformaId: "investigador1",
      solicitudId: "solicitud1",
      ahora: AHORA,
    });

    expect(resultado).toEqual({
      autorizado: true,
      descarga: {
        solicitudId: "solicitud1",
        datasetVersionId: "dataset1",
        objetoStorageKey: "research/exports/dataset1/solicitud1.csv",
        formato: "CSV",
        expiraEn: new Date("2026-12-06T13:00:00.000Z"),
      },
    });
    expect(cliente.solicitudExportacionInvestigador.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "solicitud1", usuarioPlataformaId: "investigador1" } }),
    );
    expect(cliente.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ accion: ACCION_DESCARGAR_EXPORTACION, datasetVersionId: "dataset1" }),
    });
  });

  it.each([
    ["inexistente o de otro investigador", null],
    ["pendiente", fila({ estado: "PENDIENTE" })],
    ["procesando", fila({ estado: "PROCESANDO" })],
    ["fallida", fila({ estado: "FALLIDA" })],
    ["cancelada", fila({ estado: "CANCELADA" })],
    ["sin expiracion", fila({ expiraEn: null })],
    ["expirada", fila({ expiraEn: AHORA })],
    ["sin objeto", fila({ objetoStorageKey: null })],
    ["clave fuera del prefijo privado", fila({ objetoStorageKey: "otro/objeto.csv" })],
    ["extension que no coincide con el formato", fila({ objetoStorageKey: "research/exports/dataset1/solicitud1.json" })],
    ["dataset retirado", fila({ datasetVersion: { estado: "RETIRADO" } })],
  ])("deniega con el mismo 404 generico: %s", async (_caso, registro) => {
    const cliente = tx(registro);
    const resultado = await autorizarDescargaExportacionInvestigador(cliente, {
      usuarioPlataformaId: "investigador1",
      solicitudId: "solicitud1",
      ahora: AHORA,
    });
    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "EXPORTACION_NO_DISPONIBLE" });
    expect(cliente.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(1);
  });

  it("la bitacora no contiene URL, storage key, proposito ni contenido", async () => {
    const cliente = tx();
    await autorizarDescargaExportacionInvestigador(cliente, {
      usuarioPlataformaId: "investigador1",
      solicitudId: "solicitud1",
      ahora: AHORA,
    });
    const serializado = JSON.stringify(cliente.bitacoraAccesoInvestigador.create.mock.calls[0]);
    expect(serializado).not.toContain("research/exports");
    expect(serializado).not.toContain("proposito");
    expect(serializado).not.toContain("http");
  });

  it("falla cerrado si no puede registrar auditoria", async () => {
    const cliente = tx();
    cliente.bitacoraAccesoInvestigador.create.mockRejectedValue(new Error("db audit failure"));
    await expect(
      autorizarDescargaExportacionInvestigador(cliente, {
        usuarioPlataformaId: "investigador1",
        solicitudId: "solicitud1",
        ahora: AHORA,
      }),
    ).rejects.toBeInstanceOf(FalloRegistroAuditoriaError);
  });
});
