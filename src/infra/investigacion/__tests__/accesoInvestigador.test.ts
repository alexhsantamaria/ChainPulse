// Pruebas -- autorizarAccesoDatasetInvestigador() (Incremento 6, PR4).
// Mismo patron que construccionDataset.test.ts: un `tx` de Prisma FALSO
// (vi.fn()), sin depender de una conexion real a Postgres.
import { describe, expect, it, vi, beforeEach } from "vitest";

const logErrorMock = vi.fn();
vi.mock("../../log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

import { autorizarAccesoDatasetInvestigador, ACCION_CONSULTAR_DATASET } from "../accesoInvestigador";

function crearTx(opciones: {
  datasetVersion: { id: string; numero: number; estado: string; manifiesto: unknown } | null;
  fallaAuditoria?: boolean;
}) {
  return {
    datasetVersion: { findUnique: vi.fn().mockResolvedValue(opciones.datasetVersion) },
    bitacoraAccesoInvestigador: {
      create: opciones.fallaAuditoria
        ? vi.fn().mockRejectedValue(new Error("conexion caida al registrar"))
        : vi.fn().mockResolvedValue(undefined),
    },
  };
}

beforeEach(() => {
  logErrorMock.mockReset();
});

describe("autorizarAccesoDatasetInvestigador", () => {
  it("investigador autenticado accede a un dataset PUBLICADO -- autorizado, registra exito", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "PUBLICADO", manifiesto: { ok: true } } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-investigador-1", "v1");

    expect(resultado).toEqual({ autorizado: true, datasetVersion: { id: "v1", numero: 3, manifiesto: { ok: true } } });
    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        usuarioPlataformaId: "usuario-investigador-1",
        datasetVersionId: "v1",
        accion: ACCION_CONSULTAR_DATASET,
        filtrosUsados: expect.objectContaining({ exito: true, motivo: "AUTORIZADO" }),
      }),
    });
  });

  it("dataset inexistente -- 404 generico, sin filtrar si existe o no", async () => {
    const tx = crearTx({ datasetVersion: null });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "no-existe");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it.each(["BORRADOR", "RETIRADO"])("dataset en estado %s -- acceso denegado, MISMO codigo/motivo que 'no existe'", async (estado) => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado, manifiesto: null } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("'fallido' (BORRADOR + ultimoError en el manifiesto, PR3) -- tambien denegado, mismo codigo", async () => {
    const tx = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "BORRADOR", manifiesto: { ultimoError: { mensaje: "x" } } },
    });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("intento de acceder a un recurso fuera del contrato (id arbitrario, de otra entidad o invalido) falla cerrado -- mismo 404", async () => {
    const tx = crearTx({ datasetVersion: null });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "recurso-fuera-de-contrato");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("intento AUTORIZADO y RECHAZADO ambos generan una entrada append-only -- solo create(), nunca update/delete", async () => {
    const txAutorizado = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: null } });
    const txRechazado = crearTx({ datasetVersion: null });

    await autorizarAccesoDatasetInvestigador(txAutorizado, "usuario-1", "v1");
    await autorizarAccesoDatasetInvestigador(txRechazado, "usuario-1", "no-existe");

    expect(txAutorizado.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(1);
    expect(txRechazado.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(1);
    // Ninguno de los dos tx expone update/delete en absoluto -- el codigo
    // de produccion no podria llamarlos aunque quisiera.
    expect((txAutorizado.bitacoraAccesoInvestigador as Record<string, unknown>).update).toBeUndefined();
    expect((txRechazado.bitacoraAccesoInvestigador as Record<string, unknown>).update).toBeUndefined();
  });

  it("dos accesos AL MISMO dataset generan DOS eventos distintos -- nunca se actualiza/fusiona uno existente", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: null } });

    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");
    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");

    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(2);
  });

  it("un fallo al registrar la bitacora CIERRA el acceso -- nunca se concede sin poder confirmar el registro", async () => {
    const tx = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: null },
      fallaAuditoria: true,
    });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 503, motivo: "FALLO_REGISTRO_AUDITORIA" });
    expect(logErrorMock).toHaveBeenCalled();
  });

  it("ningun resultado (autorizado o denegado) contiene PII ni identificadores prohibidos", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: { foo: "bar" } } });
    const resultadoOk = await autorizarAccesoDatasetInvestigador(tx, "usuario-correo@ejemplo.com", "v1");
    const txRechazo = crearTx({ datasetVersion: null });
    const resultadoRechazo = await autorizarAccesoDatasetInvestigador(txRechazo, "usuario-correo@ejemplo.com", "no-existe");

    const json = JSON.stringify([resultadoOk, resultadoRechazo]);
    expect(json).not.toContain("usuario-correo@ejemplo.com");
    expect(json).not.toContain("@");
  });

  it("la bitacora NUNCA registra el manifiesto ni ningun dato del dataset -- solo metadatos de la decision", async () => {
    const tx = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: { secreto: "dato-del-dataset-nunca-debe-salir" } },
    });

    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");

    const llamada = tx.bitacoraAccesoInvestigador.create.mock.calls[0]![0] as { data: { filtrosUsados: unknown } };
    expect(JSON.stringify(llamada.data.filtrosUsados)).not.toContain("dato-del-dataset-nunca-debe-salir");
  });

  it("nunca accede a hallazgos_expres_traza ni a evaluaciones_expres_v2", async () => {
    const tx: Record<string, unknown> = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO", manifiesto: null },
    });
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

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "v1");
    expect(resultado.autorizado).toBe(true);
  });

  it("un findUnique que lanza (p.ej. id con formato invalido) se trata igual que 'no encontrado' -- nunca propaga la excepcion", async () => {
    const tx = {
      datasetVersion: { findUnique: vi.fn().mockRejectedValue(new Error("invalid input syntax")) },
      bitacoraAccesoInvestigador: { create: vi.fn().mockResolvedValue(undefined) },
    };

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", "###no-es-un-id###");

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });
});
