// Pruebas -- autorizarAccesoDatasetInvestigador() (Incremento 6,
// PR4/PR5/PR6). Mismo patron que construccionDataset.test.ts: un `tx` de
// Prisma FALSO (vi.fn()), sin depender de una conexion real a Postgres.
//
// CORRECCION PR6 (ronda de revision): un fallo de auditoria ya NO se
// representa como un valor devuelto {autorizado:false, codigoHttp:503,
// ...} -- la funcion LANZA FalloRegistroAuditoriaError (ver su cabecera:
// un INSERT que falla deja la transaccion de Postgres abortada, y
// devolver un valor desde ahi nunca llega a buen puerto porque el COMMIT
// posterior de prisma.$transaction(...) fallaria igual). Las pruebas de
// ese caso usan `rejects.toThrow`, nunca `toEqual` sobre un valor 503.
import { describe, expect, it, vi, beforeEach } from "vitest";

const logErrorMock = vi.fn();
vi.mock("../../log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  ACCION_SOLICITAR_EXPORTACION,
  FalloRegistroAuditoriaError,
} from "../accesoInvestigador";

function crearTx(opciones: {
  datasetVersion:
    | {
        id: string;
        numero: number;
        estado: string;
        totalOrganizaciones?: number;
        totalContribuciones?: number;
        publicadoEn?: Date | null;
      }
    | null;
  fallaAuditoria?: boolean;
}) {
  const fila =
    opciones.datasetVersion === null
      ? null
      : {
          totalOrganizaciones: 25,
          totalContribuciones: 140,
          publicadoEn: new Date("2026-12-01T00:00:00.000Z"),
          ...opciones.datasetVersion,
        };
  return {
    datasetVersion: { findUnique: vi.fn().mockResolvedValue(fila) },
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
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "PUBLICADO" } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-investigador-1", 3);

    expect(resultado).toEqual({
      autorizado: true,
      datasetVersion: {
        id: "v1",
        numero: 3,
        totalOrganizaciones: 25,
        totalContribuciones: 140,
        publicadoEn: new Date("2026-12-01T00:00:00.000Z"),
      },
    });
    expect(tx.datasetVersion.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { numero: 3 } }),
    );
    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        usuarioPlataformaId: "usuario-investigador-1",
        datasetVersionId: "v1",
        accion: ACCION_CONSULTAR_DATASET,
        filtrosUsados: expect.objectContaining({ exito: true, motivo: "AUTORIZADO", numeroSolicitado: 3 }),
      }),
    });
  });

  it("ACCION_SOLICITAR_EXPORTACION sobre un dataset PUBLICADO -- SI autoriza (PR6: la capa de 'no fingir completado' ya no vive aqui, ver solicitudExportacion.ts)", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "PUBLICADO" } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 3, ACCION_SOLICITAR_EXPORTACION);

    expect(resultado).toEqual({
      autorizado: true,
      datasetVersion: {
        id: "v1",
        numero: 3,
        totalOrganizaciones: 25,
        totalContribuciones: 140,
        publicadoEn: new Date("2026-12-01T00:00:00.000Z"),
      },
    });
    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accion: ACCION_SOLICITAR_EXPORTACION,
        filtrosUsados: expect.objectContaining({ exito: true, motivo: "AUTORIZADO" }),
      }),
    });
  });

  it("ACCION_SOLICITAR_EXPORTACION sobre un dataset NO publicado -- el MISMO 404 generico que ACCION_CONSULTAR_DATASET (el dataset en si no es elegible)", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "BORRADOR" } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 3, ACCION_SOLICITAR_EXPORTACION);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("ACCION_CONSULTAR_DATASET (default) sobre un dataset PUBLICADO sigue autorizando -- ambas acciones comparten la misma regla de elegibilidad desde PR6", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "PUBLICADO" } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 3);

    expect(resultado.autorizado).toBe(true);
  });

  it("fallo de bitacora durante una solicitud de exportacion LANZA FalloRegistroAuditoriaError, antes de cualquier autorizacion", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 3, estado: "PUBLICADO" }, fallaAuditoria: true });

    await expect(
      autorizarAccesoDatasetInvestigador(tx, "usuario-1", 3, ACCION_SOLICITAR_EXPORTACION),
    ).rejects.toThrow(FalloRegistroAuditoriaError);
  });

  it("dataset inexistente -- 404 generico, sin filtrar si existe o no", async () => {
    const tx = crearTx({ datasetVersion: null });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 999);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it.each(["BORRADOR", "RETIRADO"])("dataset en estado %s -- acceso denegado, MISMO codigo/motivo que 'no existe'", async (estado) => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("'fallido' (BORRADOR + ultimoError en el manifiesto, PR3) -- tambien denegado, mismo codigo", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "BORRADOR" } });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("intento de acceder a un recurso fuera del contrato (numero que nunca existio) falla cerrado -- mismo 404", async () => {
    const tx = crearTx({ datasetVersion: null });

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 123456);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("intento AUTORIZADO y RECHAZADO ambos generan una entrada append-only -- solo create(), nunca update/delete", async () => {
    const txAutorizado = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" } });
    const txRechazado = crearTx({ datasetVersion: null });

    await autorizarAccesoDatasetInvestigador(txAutorizado, "usuario-1", 1);
    await autorizarAccesoDatasetInvestigador(txRechazado, "usuario-1", 999);

    expect(txAutorizado.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(1);
    expect(txRechazado.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(1);
    expect((txAutorizado.bitacoraAccesoInvestigador as Record<string, unknown>).update).toBeUndefined();
    expect((txRechazado.bitacoraAccesoInvestigador as Record<string, unknown>).update).toBeUndefined();
  });

  it("dos accesos AL MISMO dataset generan DOS eventos distintos -- nunca se actualiza/fusiona uno existente", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" } });

    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);
    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);

    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledTimes(2);
  });

  it("un fallo al registrar la bitacora CIERRA el acceso -- LANZA en vez de conceder acceso sin poder confirmar el registro", async () => {
    const tx = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" },
      fallaAuditoria: true,
    });

    await expect(autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1)).rejects.toThrow(FalloRegistroAuditoriaError);
    expect(logErrorMock).toHaveBeenCalled();
  });

  it("ningun resultado (autorizado o denegado) contiene PII ni identificadores prohibidos", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" } });
    const resultadoOk = await autorizarAccesoDatasetInvestigador(tx, "usuario-correo@ejemplo.com", 1);
    const txRechazo = crearTx({ datasetVersion: null });
    const resultadoRechazo = await autorizarAccesoDatasetInvestigador(txRechazo, "usuario-correo@ejemplo.com", 999);

    const json = JSON.stringify([resultadoOk, resultadoRechazo]);
    expect(json).not.toContain("usuario-correo@ejemplo.com");
    expect(json).not.toContain("@");
  });

  it("la bitacora NUNCA registra el manifiesto ni ningun dato del dataset -- solo metadatos de la decision", async () => {
    const tx = crearTx({ datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" } });

    await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);

    const llamada = tx.bitacoraAccesoInvestigador.create.mock.calls[0]![0] as { data: { filtrosUsados: unknown } };
    const claves = Object.keys(llamada.data.filtrosUsados as object);
    expect(claves.sort()).toEqual(["exito", "motivo", "numeroSolicitado"]);
  });

  it("nunca accede a hallazgos_expres_traza ni a evaluaciones_expres_v2", async () => {
    const tx: Record<string, unknown> = crearTx({
      datasetVersion: { id: "v1", numero: 1, estado: "PUBLICADO" },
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

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", 1);
    expect(resultado.autorizado).toBe(true);
  });

  // I6-21 -- filtros reales de exportacion, registrados en la bitacora.
  it("I6-21. ACCION_SOLICITAR_EXPORTACION con filtrosExportacion los agrega a filtrosUsados.filtrosExportacion, sin pisar exito/motivo/numeroSolicitado", async () => {
    const tx = crearTx({ datasetVersion: { id: "dv-1", numero: 7, estado: "PUBLICADO" } });

    await autorizarAccesoDatasetInvestigador(tx, "inv-1", 7, ACCION_SOLICITAR_EXPORTACION, { pais: ["Peru"] });

    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith({
      data: {
        usuarioPlataformaId: "inv-1",
        datasetVersionId: "dv-1",
        accion: ACCION_SOLICITAR_EXPORTACION,
        filtrosUsados: { exito: true, motivo: "AUTORIZADO", numeroSolicitado: 7, filtrosExportacion: { pais: ["Peru"] } },
      },
    });
  });

  it("I6-21. ACCION_CONSULTAR_DATASET nunca agrega filtrosExportacion (parametro no provisto) -- la forma de filtrosUsados no cambia para esta accion", async () => {
    const tx = crearTx({ datasetVersion: { id: "dv-1", numero: 7, estado: "PUBLICADO" } });

    await autorizarAccesoDatasetInvestigador(tx, "inv-1", 7, ACCION_CONSULTAR_DATASET);

    const llamada = tx.bitacoraAccesoInvestigador.create.mock.calls[0]![0];
    expect(llamada.data.filtrosUsados).not.toHaveProperty("filtrosExportacion");
  });

  it("un findUnique que lanza (p.ej. numero con formato invalido a nivel de driver) se trata igual que 'no encontrado' -- nunca propaga la excepcion", async () => {
    const tx = {
      datasetVersion: { findUnique: vi.fn().mockRejectedValue(new Error("invalid input syntax")) },
      bitacoraAccesoInvestigador: { create: vi.fn().mockResolvedValue(undefined) },
    };

    const resultado = await autorizarAccesoDatasetInvestigador(tx, "usuario-1", -1);

    expect(resultado).toEqual({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });
});
