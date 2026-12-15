// Pruebas -- solicitarExportacionInvestigador() / consultarSolicitud
// ExportacionInvestigador() / cancelarSolicitudExportacionInvestigador()
// (Incremento 6, PR6). Mismo patron que accesoInvestigador.test.ts: un
// `tx` de Prisma FALSO (vi.fn()), sin depender de una conexion real a
// Postgres. Cubre la logica de dominio/infra de las pruebas obligatorias
// #10-#22 de "Exportacion" del contrato de PR6 (las de sesion/rol/body
///origen viven en los tests de ruta).
import { describe, expect, it, vi, beforeEach } from "vitest";

const logErrorMock = vi.fn();
vi.mock("../../log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

import { FalloRegistroAuditoriaError } from "../accesoInvestigador";
import {
  solicitarExportacionInvestigador,
  consultarSolicitudExportacionInvestigador,
  cancelarSolicitudExportacionInvestigador,
  ReintentarSolicitudExportacionError,
} from "../solicitudExportacion";

const DATASET_PUBLICADO = { id: "dv-1", numero: 3, estado: "PUBLICADO" };
const SOLICITUD_BASE = {
  id: "exp-1",
  estado: "PENDIENTE",
  formato: "CSV",
  proposito: "Tesis de maestria sobre resiliencia de cadena.",
  datasetVersionId: "dv-1",
  createdAt: new Date("2026-12-06T00:00:00.000Z"),
};

class ViolacionUnicaFalsa extends Error {
  code = "P2002";
}

function crearTx(opciones: {
  datasetVersion?: { id: string; numero: number; estado: string } | null;
  existentePorClave?: Record<string, unknown> | null;
  activaExistente?: { id: string } | null;
  creaLanzaP2002?: boolean;
  filaTrasCarrera?: Record<string, unknown> | null;
  creada?: Record<string, unknown>;
  fallaAuditoria?: boolean;
}) {
  const dataset = opciones.datasetVersion === undefined ? DATASET_PUBLICADO : opciones.datasetVersion;
  return {
    datasetVersion: {
      findUnique: vi.fn().mockResolvedValue(
        dataset === null
          ? null
          : { ...dataset, totalOrganizaciones: 25, totalContribuciones: 140, publicadoEn: new Date("2026-12-01T00:00:00.000Z") },
      ),
    },
    bitacoraAccesoInvestigador: {
      create: opciones.fallaAuditoria
        ? vi.fn().mockRejectedValue(new Error("conexion caida"))
        : vi.fn().mockResolvedValue(undefined),
    },
    solicitudExportacionInvestigador: {
      findUnique: vi.fn().mockResolvedValue(opciones.existentePorClave ?? null),
      findFirst: vi.fn().mockResolvedValue(opciones.activaExistente ?? null),
      create: opciones.creaLanzaP2002
        ? vi.fn().mockRejectedValue(new ViolacionUnicaFalsa())
        : vi.fn().mockResolvedValue(opciones.creada ?? SOLICITUD_BASE),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

beforeEach(() => {
  logErrorMock.mockReset();
});

describe("solicitarExportacionInvestigador", () => {
  it("10. solicitud valida crea PENDIENTE y responde creada=true (202)", async () => {
    const tx = crearTx({});

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "Tesis de maestria sobre resiliencia de cadena.",
      claveIdempotencia: "clave-abc-1",
    });

    expect(resultado).toEqual({ ok: true, creada: true, solicitud: { id: "exp-1", estado: "PENDIENTE", formato: "CSV", createdAt: SOLICITUD_BASE.createdAt } });
    expect(tx.solicitudExportacionInvestigador.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          datasetVersionId: "dv-1",
          usuarioPlataformaId: "inv-1",
          formato: "CSV",
          proposito: "Tesis de maestria sobre resiliencia de cadena.",
          claveIdempotencia: "clave-abc-1",
        },
      }),
    );
  });

  it("11. repeticion EXACTA con la misma clave devuelve la misma fila -- creada=false (200), nunca llama create", async () => {
    const tx = crearTx({ existentePorClave: SOLICITUD_BASE });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "Tesis de maestria sobre resiliencia de cadena.",
      claveIdempotencia: "clave-abc-1",
    });

    expect(resultado).toEqual({ ok: true, creada: false, solicitud: expect.objectContaining({ id: "exp-1" }) });
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  it("12. misma clave con contenido distinto (otro formato) -- 409 IDEMPOTENCY_KEY_REUSED", async () => {
    const tx = crearTx({ existentePorClave: { ...SOLICITUD_BASE, formato: "JSON" } });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "Tesis de maestria sobre resiliencia de cadena.",
      claveIdempotencia: "clave-abc-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "IDEMPOTENCY_KEY_REUSED" });
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  // I6-21 -- filtros reales de la solicitud de exportacion.
  it("I6-21. solicitud con filtros los normaliza (dedupe+orden) y los persiste en data.filtros", async () => {
    const tx = crearTx({});

    await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "x",
      claveIdempotencia: "clave-filtros-1",
      filtros: { pais: ["Colombia", "Peru", "Peru"], desde: "2026-01-01" },
    });

    expect(tx.solicitudExportacionInvestigador.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          filtros: { pais: ["Colombia", "Peru"], desde: "2026-01-01" },
        }),
      }),
    );
  });

  it("I6-21. sin filtros, data.filtros queda undefined (nunca {} ni null)", async () => {
    const tx = crearTx({});

    await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "x",
      claveIdempotencia: "clave-sin-filtros",
    });

    const llamada = tx.solicitudExportacionInvestigador.create.mock.calls[0]![0];
    expect(llamada.data.filtros).toBeUndefined();
  });

  it("I6-21. repeticion con la MISMA clave y filtros equivalentes (otro orden/duplicados) -- reutiliza, 200", async () => {
    const tx = crearTx({ existentePorClave: { ...SOLICITUD_BASE, filtros: { pais: ["Peru", "Colombia"] } } });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: SOLICITUD_BASE.proposito,
      claveIdempotencia: "clave-abc-1",
      filtros: { pais: ["Colombia", "Peru", "Peru"] },
    });

    expect(resultado).toEqual({ ok: true, creada: false, solicitud: expect.objectContaining({ id: "exp-1" }) });
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  it("I6-21. misma clave pero con filtros DISTINTOS -- 409 IDEMPOTENCY_KEY_REUSED", async () => {
    const tx = crearTx({ existentePorClave: { ...SOLICITUD_BASE, filtros: { pais: ["Peru"] } } });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: SOLICITUD_BASE.proposito,
      claveIdempotencia: "clave-abc-1",
      filtros: { pais: ["Colombia"] },
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "IDEMPOTENCY_KEY_REUSED" });
  });

  it("I6-21. misma clave, un lado sin filtros y el otro con {} -- se tratan como equivalentes (ambos normalizan a 'sin filtro')", async () => {
    const tx = crearTx({ existentePorClave: { ...SOLICITUD_BASE, filtros: {} } });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: SOLICITUD_BASE.proposito,
      claveIdempotencia: "clave-abc-1",
    });

    expect(resultado).toEqual({ ok: true, creada: false, solicitud: expect.objectContaining({ id: "exp-1" }) });
  });

  it("I6-21. autorizarAccesoDatasetInvestigador registra los filtros normalizados en BitacoraAccesoInvestigador.filtrosUsados.filtrosExportacion", async () => {
    const tx = crearTx({});

    await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "x",
      claveIdempotencia: "clave-bitacora",
      filtros: { sector: ["Manufactura"] },
    });

    expect(tx.bitacoraAccesoInvestigador.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          filtrosUsados: expect.objectContaining({ filtrosExportacion: { sector: ["Manufactura"] } }),
        }),
      }),
    );
  });

  it("13. distinta clave con una solicitud ACTIVA para el mismo dataset+investigador -- 409 SOLICITUD_EXPORTACION_ACTIVA", async () => {
    const tx = crearTx({ activaExistente: { id: "exp-otra" } });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "x",
      claveIdempotencia: "clave-nueva",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_EXPORTACION_ACTIVA" });
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  it("14. dataset no publicado/inexistente -- mismo 404 generico que el resto de Investigacion", async () => {
    const tx = crearTx({ datasetVersion: null });

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 999,
      formato: "CSV",
      proposito: "x",
      claveIdempotencia: "clave-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
  });

  it("15. fallo de bitacora -- LANZA FalloRegistroAuditoriaError (PR6: ya no se devuelve un valor 503 desde dentro de la transaccion, ver cabecera de accesoInvestigador.ts); no se crea la solicitud", async () => {
    const tx = crearTx({ fallaAuditoria: true });

    await expect(
      solicitarExportacionInvestigador(tx, {
        usuarioPlataformaId: "inv-1",
        numeroSolicitado: 3,
        formato: "CSV",
        proposito: "x",
        claveIdempotencia: "clave-1",
      }),
    ).rejects.toThrow(FalloRegistroAuditoriaError);
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  it("no queda solicitud creada cuando la bitacora falla -- el flujo nunca llega a tocar la tabla de solicitudes (el throw ocurre en la capa de autorizacion, antes de cualquier lectura/escritura de SolicitudExportacionInvestigador)", async () => {
    const tx = crearTx({ fallaAuditoria: true });

    await expect(
      solicitarExportacionInvestigador(tx, {
        usuarioPlataformaId: "inv-1",
        numeroSolicitado: 3,
        formato: "CSV",
        proposito: "x",
        claveIdempotencia: "clave-1",
      }),
    ).rejects.toThrow(FalloRegistroAuditoriaError);

    expect(tx.solicitudExportacionInvestigador.findUnique).not.toHaveBeenCalled();
    expect(tx.solicitudExportacionInvestigador.findFirst).not.toHaveBeenCalled();
    expect(tx.solicitudExportacionInvestigador.create).not.toHaveBeenCalled();
  });

  it("16. nunca llama a un cliente R2 ni genera una URL -- el modulo no importa ningun modulo de R2/colas", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const fuente = readFileSync(resolve(__dirname, "../solicitudExportacion.ts"), "utf-8");

    expect(fuente).not.toMatch(/pg-boss|PgBoss|encolar|r2Client|@aws-sdk|PutObjectCommand|signedUrl|getSignedUrl/i);
  });

  it("17. la solicitud devuelta nunca expone storageKey/manifiesto/error interno/PII -- shape cerrado", async () => {
    const tx = crearTx({});

    const resultado = await solicitarExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      numeroSolicitado: 3,
      formato: "CSV",
      proposito: "Tesis de maestria sobre resiliencia de cadena.",
      claveIdempotencia: "clave-abc-1",
    });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(Object.keys(resultado.solicitud).sort()).toEqual(["createdAt", "estado", "formato", "id"]);
    }
  });

  it("22. carrera P2002 en el INSERT -- LANZA ReintentarSolicitudExportacionError, NUNCA relee con el mismo tx (PR6: una violacion unica deja la transaccion de Postgres abortada -- ver cabecera del archivo y la demostracion con Postgres real documentada en el reporte de PR6)", async () => {
    const tx = crearTx({ creaLanzaP2002: true });

    await expect(
      solicitarExportacionInvestigador(tx, {
        usuarioPlataformaId: "inv-1",
        numeroSolicitado: 3,
        formato: "CSV",
        proposito: "Tesis de maestria sobre resiliencia de cadena.",
        claveIdempotencia: "clave-abc-1",
      }),
    ).rejects.toThrow(ReintentarSolicitudExportacionError);

    // Ni un segundo findUnique ni ningun otro comando sobre el mismo tx
    // tras el P2002 -- exactamente UNA llamada (el chequeo optimista
    // previo al INSERT), nunca una relectura posterior.
    expect(tx.solicitudExportacionInvestigador.findUnique).toHaveBeenCalledTimes(1);
  });

  it("el llamador (la ruta HTTP) es quien decide reintentar en una transaccion NUEVA tras ReintentarSolicitudExportacionError -- esta funcion en si misma nunca reintenta ni abre una segunda transaccion", async () => {
    const tx = crearTx({ creaLanzaP2002: true });

    await expect(
      solicitarExportacionInvestigador(tx, {
        usuarioPlataformaId: "inv-1",
        numeroSolicitado: 3,
        formato: "CSV",
        proposito: "x",
        claveIdempotencia: "clave-1",
      }),
    ).rejects.toThrow(ReintentarSolicitudExportacionError);

    // Un unico intento de create() -- nunca un segundo intento de INSERT
    // dentro de esta misma invocacion.
    expect(tx.solicitudExportacionInvestigador.create).toHaveBeenCalledTimes(1);
  });

  it("un error que NO es violacion unica se propaga (nunca se confunde con una carrera resuelta)", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.create = vi.fn().mockRejectedValue(new Error("timeout de conexion"));

    await expect(
      solicitarExportacionInvestigador(tx, {
        usuarioPlataformaId: "inv-1",
        numeroSolicitado: 3,
        formato: "CSV",
        proposito: "x",
        claveIdempotencia: "clave-1",
      }),
    ).rejects.toThrow("timeout de conexion");
  });
});

describe("consultarSolicitudExportacionInvestigador", () => {
  it("18a. el dueño puede consultar su propia solicitud", async () => {
    const tx = crearTx({ activaExistente: null });
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue(SOLICITUD_BASE);

    const resultado = await consultarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: true, solicitud: expect.objectContaining({ id: "exp-1" }) });
    expect(tx.solicitudExportacionInvestigador.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "exp-1", usuarioPlataformaId: "inv-1" } }),
    );
  });

  it("18b. otro investigador, inexistente, o un id que no resuelve -- el MISMO 404 generico en los tres casos", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue(null);

    const porOtroDueno = await consultarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-ajeno",
      solicitudId: "exp-1",
    });
    const inexistente = await consultarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "no-existe",
    });

    expect(porOtroDueno).toEqual({ ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" });
    expect(inexistente).toEqual({ ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" });
  });
});

describe("cancelarSolicitudExportacionInvestigador", () => {
  it("19. cancelacion atomica desde PENDIENTE -- transicion a CANCELADA con canceladoEn/motivoCancelacion", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue({ id: "exp-1", estado: "PENDIENTE" });
    tx.solicitudExportacionInvestigador.findUnique = vi
      .fn()
      .mockResolvedValue({ ...SOLICITUD_BASE, estado: "CANCELADA" });

    const resultado = await cancelarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: true, solicitud: expect.objectContaining({ estado: "CANCELADA" }) });
    expect(tx.solicitudExportacionInvestigador.updateMany).toHaveBeenCalledWith({
      where: { id: "exp-1", usuarioPlataformaId: "inv-1", estado: "PENDIENTE" },
      data: { estado: "CANCELADA", canceladoEn: expect.any(Date), motivoCancelacion: "SOLICITADA_POR_INVESTIGADOR" },
    });
  });

  it("20a. estado terminal (COMPLETADA) -- conflicto idempotente, nunca llama updateMany", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue({ id: "exp-1", estado: "COMPLETADA" });

    const resultado = await cancelarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" });
    expect(tx.solicitudExportacionInvestigador.updateMany).not.toHaveBeenCalled();
  });

  it("20b. cancelacion repetida (ya CANCELADA) -- mismo conflicto idempotente, nunca muta", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue({ id: "exp-1", estado: "CANCELADA" });

    const resultado = await cancelarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" });
  });

  it("carrera en la cancelacion: updateMany devuelve count=0 (otra cancelacion/transicion gano primero) -- conflicto, no relee como exito", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue({ id: "exp-1", estado: "PENDIENTE" });
    tx.solicitudExportacionInvestigador.updateMany = vi.fn().mockResolvedValue({ count: 0 });

    const resultado = await cancelarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-1",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" });
  });

  it("solicitud inexistente/ajena -- 404 generico, nunca llama updateMany", async () => {
    const tx = crearTx({});
    tx.solicitudExportacionInvestigador.findFirst = vi.fn().mockResolvedValue(null);

    const resultado = await cancelarSolicitudExportacionInvestigador(tx, {
      usuarioPlataformaId: "inv-ajeno",
      solicitudId: "exp-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" });
    expect(tx.solicitudExportacionInvestigador.updateMany).not.toHaveBeenCalled();
  });
});
