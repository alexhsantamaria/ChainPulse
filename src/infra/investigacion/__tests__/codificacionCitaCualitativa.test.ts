// Pruebas -- codificacionCitaCualitativa.ts (I6-24/I6-25, capa 4). Mismo
// patron que curaduriaCitaCualitativa.test.ts: cliente/tx FALSO (vi.fn()),
// nunca mockea el modulo de prisma real.
import { describe, expect, it, vi } from "vitest";
import {
  listarCitasPublicadasInvestigador,
  obtenerCitaPublicadaConSugerencia,
  asignarCodigoCitaCualitativa,
  marcarCitaSinCodigoAplicable,
} from "../codificacionCitaCualitativa";

const ERROR_P2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

describe("listarCitasPublicadasInvestigador", () => {
  it("filtra por datasetVersionId + estado PUBLICADA, calcula skip/take, mapea codificada desde _count", async () => {
    const cliente = {
      citaCualitativa: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "c1",
            textoRedactado: "texto 1",
            dimensionSegmento: null,
            valorSegmento: null,
            createdAt: new Date("2026-12-16T00:00:00Z"),
            _count: { asignaciones: 0, ausencias: 1 },
          },
          {
            id: "c2",
            textoRedactado: "texto 2",
            dimensionSegmento: "sector",
            valorSegmento: "logistica",
            createdAt: new Date("2026-12-15T00:00:00Z"),
            _count: { asignaciones: 2, ausencias: 0 },
          },
        ]),
        count: vi.fn().mockResolvedValue(2),
      },
    };

    const resultado = await listarCitasPublicadasInvestigador("dv-1", { page: 2, limit: 10 }, cliente);

    expect(cliente.citaCualitativa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { datasetVersionId: "dv-1", estado: "PUBLICADA" }, skip: 10, take: 10 }),
    );
    expect(resultado.total).toBe(2);
    // c1: sin asignaciones, pero SI con una ausencia registrada -- no
    // son excluyentes, cada campo se calcula por separado.
    expect(resultado.filas[0]!.codificada).toBe(false);
    expect(resultado.filas[0]!.marcadaSinCodigo).toBe(true);
    expect(resultado.filas[1]!.codificada).toBe(true);
    expect(resultado.filas[1]!.marcadaSinCodigo).toBe(false);
    // Nunca expone datasetVersionId ni curadorId en la fila mapeada.
    expect(resultado.filas[0]).not.toHaveProperty("datasetVersionId");
    expect(resultado.filas[0]).not.toHaveProperty("curadorId");
  });
});

function clienteDetalle(fila: Record<string, unknown> | null, asignaciones: unknown[] = [], codigo: unknown = null) {
  return {
    citaCualitativa: { findUnique: vi.fn().mockResolvedValue(fila) },
    asignacionCodigoCita: { findMany: vi.fn().mockResolvedValue(asignaciones) },
    codigoCualitativo: { findUnique: vi.fn().mockResolvedValue(codigo) },
  };
}

const FILA_PUBLICADA = {
  id: "c1",
  datasetVersionId: "dv-1",
  textoRedactado: "el proveedor no avisó el retraso aduanero a tiempo",
  dimensionSegmento: null,
  valorSegmento: null,
  estado: "PUBLICADA",
  createdAt: new Date("2026-12-16T00:00:00Z"),
  _count: { asignaciones: 0, ausencias: 0 },
};

describe("obtenerCitaPublicadaConSugerencia", () => {
  it("cita inexistente -- 404 generico", async () => {
    const cliente = clienteDetalle(null);
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "no-existe", cliente);
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("cita de OTRO datasetVersionId -- 404 generico, nunca filtra que existe en otro dataset", async () => {
    const cliente = clienteDetalle({ ...FILA_PUBLICADA, datasetVersionId: "dv-2" });
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "c1", cliente);
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("cita todavia PENDIENTE_REVISION o ya RECHAZADA -- 404 generico (nunca expuesta al investigador)", async () => {
    const cliente = clienteDetalle({ ...FILA_PUBLICADA, estado: "PENDIENTE_REVISION" });
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "c1", cliente);
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("sin citas codificadas todavia en el dataset -- sugerencia null", async () => {
    const cliente = clienteDetalle(FILA_PUBLICADA, []);
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "c1", cliente);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.detalle.sugerencia).toBeNull();
      expect(resultado.detalle.cita.codificada).toBe(false);
    }
  });

  it("con una cita similar ya codificada -- sugerencia con etiqueta resuelta", async () => {
    const cliente = clienteDetalle(
      FILA_PUBLICADA,
      [{ citaId: "c2", codigoId: "cod-1", cita: { textoRedactado: "el proveedor no avisó el retraso aduanero" } }],
      { etiqueta: "retraso aduanero" },
    );
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "c1", cliente);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.detalle.sugerencia).toEqual({
        codigoId: "cod-1",
        etiqueta: "retraso aduanero",
        citaIdMasParecida: "c2",
        similitud: expect.any(Number),
      });
    }
    // La cita a excluir de la comparacion es la propia -- nunca se compara consigo misma.
    expect(cliente.asignacionCodigoCita.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cita: { datasetVersionId: "dv-1" }, citaId: { not: "c1" } } }),
    );
  });

  it("codigo sugerido desaparecido entre el calculo y la lectura -- sugerencia omitida (null), nunca a medias", async () => {
    const cliente = clienteDetalle(
      FILA_PUBLICADA,
      [{ citaId: "c2", codigoId: "cod-borrado", cita: { textoRedactado: "el proveedor no avisó el retraso aduanero" } }],
      null,
    );
    const resultado = await obtenerCitaPublicadaConSugerencia("dv-1", "c1", cliente);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.detalle.sugerencia).toBeNull();
    }
  });
});

describe("asignarCodigoCitaCualitativa", () => {
  function construirTx(opciones: {
    fila?: Record<string, unknown> | null;
    codigoExistente?: { id: string; etiqueta: string } | null;
    crearCodigoImpl?: () => Promise<{ id: string; etiqueta: string }>;
    citasCodificadas?: unknown[];
    crearAsignacionImpl?: () => Promise<{ id: string; createdAt: Date }>;
  }) {
    const {
      fila = FILA_PUBLICADA,
      codigoExistente = null,
      crearCodigoImpl,
      citasCodificadas = [],
      crearAsignacionImpl,
    } = opciones;
    return {
      citaCualitativa: { findUnique: vi.fn().mockResolvedValue(fila) },
      codigoCualitativo: {
        findUnique: vi.fn().mockResolvedValue(codigoExistente),
        create: vi.fn(crearCodigoImpl ?? (async () => ({ id: "cod-nuevo", etiqueta: "retraso aduanero" }))),
      },
      asignacionCodigoCita: {
        findMany: vi.fn().mockResolvedValue(citasCodificadas),
        create: vi.fn(
          crearAsignacionImpl ?? (async () => ({ id: "asig-1", createdAt: new Date("2026-12-16T00:00:00Z") })),
        ),
      },
    };
  }

  const PARAMS_BASE = { datasetVersionId: "dv-1", citaId: "c1", investigadorId: "inv-1" } as const;

  it("cita inexistente -- 404, nunca toca CodigoCualitativo ni AsignacionCodigoCita", async () => {
    const tx = construirTx({ fila: null });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    expect(tx.codigoCualitativo.findUnique).not.toHaveBeenCalled();
  });

  it("cita de otro dataset -- 404", async () => {
    const tx = construirTx({ fila: { ...FILA_PUBLICADA, datasetVersionId: "dv-2" } });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("cita no PUBLICADA -- 404", async () => {
    const tx = construirTx({ fila: { ...FILA_PUBLICADA, estado: "PENDIENTE_REVISION" } });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("codigo nuevo, sin citas previas codificadas -- origen MANUAL, etiqueta normalizada antes de crear", async () => {
    const tx = construirTx({});
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "  Retraso  Aduanero  " });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.asignacion.origen).toBe("MANUAL");
    }
    expect(tx.codigoCualitativo.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { etiqueta: "retraso aduanero" } }),
    );
    expect(tx.codigoCualitativo.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { etiqueta: "retraso aduanero", creadoPorId: "inv-1" } }),
    );
  });

  it("codigo ya existente (misma etiqueta normalizada) -- reutiliza, nunca crea de nuevo", async () => {
    const tx = construirTx({ codigoExistente: { id: "cod-1", etiqueta: "retraso aduanero" } });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "Retraso Aduanero" });
    expect(resultado.ok).toBe(true);
    expect(tx.codigoCualitativo.create).not.toHaveBeenCalled();
    if (resultado.ok) {
      expect(resultado.asignacion.codigoId).toBe("cod-1");
    }
  });

  it("carrera de creacion (P2002 en codigoCualitativo.create) -- relee en vez de fallar", async () => {
    const tx = construirTx({
      crearCodigoImpl: async () => {
        throw ERROR_P2002;
      },
    });
    // La segunda llamada a findUnique (post-carrera) debe encontrar el codigo creado por el otro investigador.
    tx.codigoCualitativo.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "cod-ganador-carrera", etiqueta: "retraso aduanero" });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso aduanero" });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.asignacion.codigoId).toBe("cod-ganador-carrera");
    }
  });

  it("sugerencia coincide con el codigo resuelto -- origen SUGERENCIA_ACEPTADA", async () => {
    const tx = construirTx({
      codigoExistente: { id: "cod-1", etiqueta: "retraso aduanero" },
      citasCodificadas: [
        { citaId: "c2", codigoId: "cod-1", cita: { textoRedactado: "el proveedor no avisó el retraso aduanero" } },
      ],
    });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso aduanero" });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.asignacion.origen).toBe("SUGERENCIA_ACEPTADA");
    }
  });

  it("sugerencia NO coincide con el codigo finalmente elegido -- origen SUGERENCIA_EDITADA", async () => {
    const tx = construirTx({
      codigoExistente: { id: "cod-otro", etiqueta: "falta de visibilidad" },
      citasCodificadas: [
        { citaId: "c2", codigoId: "cod-sugerido", cita: { textoRedactado: "el proveedor no avisó el retraso aduanero" } },
      ],
    });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "falta de visibilidad" });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.asignacion.origen).toBe("SUGERENCIA_EDITADA");
    }
  });

  it("codigo ya asignado a esta cita (P2002 en asignacionCodigoCita.create) -- 409 CODIGO_YA_ASIGNADO", async () => {
    const tx = construirTx({
      crearAsignacionImpl: async () => {
        throw ERROR_P2002;
      },
    });
    const resultado = await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso aduanero" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CODIGO_YA_ASIGNADO" });
  });

  it("error inesperado (no P2002) al crear la asignacion -- se propaga, nunca se traga", async () => {
    const tx = construirTx({
      crearAsignacionImpl: async () => {
        throw new Error("fallo de conexion");
      },
    });
    await expect(asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso" })).rejects.toThrow(
      "fallo de conexion",
    );
  });

  // I6-25 ("notas", matriz v12 S14.2).
  it("notas provista -- se pasa tal cual a data.notas y se devuelve en el resultado", async () => {
    const tx = construirTx({
      crearAsignacionImpl: async () => ({
        id: "asig-1",
        createdAt: new Date("2026-12-16T00:00:00Z"),
        notas: "contexto adicional",
      }),
    });
    const resultado = await asignarCodigoCitaCualitativa(tx, {
      ...PARAMS_BASE,
      etiqueta: "retraso",
      notas: "contexto adicional",
    });
    expect(tx.asignacionCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notas: "contexto adicional" }) }),
    );
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.asignacion.notas).toBe("contexto adicional");
    }
  });

  it("notas ausente -- se persiste null en data.notas, nunca undefined", async () => {
    const tx = construirTx({
      crearAsignacionImpl: async () => ({ id: "asig-1", createdAt: new Date("2026-12-16T00:00:00Z"), notas: null }),
    });
    await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso" });
    expect(tx.asignacionCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notas: null }) }),
    );
  });

  it("notas como cadena vacia -- se normaliza a null antes de persistir (nunca una cadena vacia en la base)", async () => {
    const tx = construirTx({
      crearAsignacionImpl: async () => ({ id: "asig-1", createdAt: new Date("2026-12-16T00:00:00Z"), notas: null }),
    });
    await asignarCodigoCitaCualitativa(tx, { ...PARAMS_BASE, etiqueta: "retraso", notas: "" });
    expect(tx.asignacionCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notas: null }) }),
    );
  });
});

function clienteAusencia(fila: Record<string, unknown> | null) {
  return {
    citaCualitativa: { findUnique: vi.fn().mockResolvedValue(fila) },
    ausenciaCodigoCita: { create: vi.fn() },
  };
}

const FILA_PUBLICADA_PARA_AUSENCIA = {
  id: "c1",
  datasetVersionId: "dv-1",
  estado: "PUBLICADA",
};

describe("marcarCitaSinCodigoAplicable", () => {
  it("cita inexistente -- 404 generico, nunca llega a crear la ausencia", async () => {
    const tx = clienteAusencia(null);

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "no-existe",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    expect(tx.ausenciaCodigoCita.create).not.toHaveBeenCalled();
  });

  it("cita de OTRO datasetVersionId -- 404 generico, nunca filtra que existe en otro dataset", async () => {
    const tx = clienteAusencia({ ...FILA_PUBLICADA_PARA_AUSENCIA, datasetVersionId: "dv-2" });

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    expect(tx.ausenciaCodigoCita.create).not.toHaveBeenCalled();
  });

  it("cita no PUBLICADA (PENDIENTE_REVISION/RECHAZADA) -- 404 generico", async () => {
    const tx = clienteAusencia({ ...FILA_PUBLICADA_PARA_AUSENCIA, estado: "PENDIENTE_REVISION" });

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("findUnique lanza (cuid invalido) -- se trata igual que no encontrada, nunca propaga el error", async () => {
    const tx = {
      citaCualitativa: { findUnique: vi.fn().mockRejectedValue(new Error("invalid cuid")) },
      ausenciaCodigoCita: { create: vi.fn() },
    };

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "no-es-un-cuid",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
  });

  it("registro exitoso sin notas -- persiste null, nunca una cadena vacia", async () => {
    const tx = clienteAusencia(FILA_PUBLICADA_PARA_AUSENCIA);
    tx.ausenciaCodigoCita.create.mockResolvedValue({
      id: "ausencia-1",
      createdAt: new Date("2026-12-16T00:00:00Z"),
      notas: null,
    });

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({
      ok: true,
      ausencia: { id: "ausencia-1", citaId: "c1", notas: null, createdAt: new Date("2026-12-16T00:00:00Z") },
    });
    expect(tx.ausenciaCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { citaId: "c1", investigadorId: "inv-1", notas: null } }),
    );
  });

  it("notas '' (cadena vacia tras trim en el schema de dominio) -- se persiste como null, nunca como cadena vacia", async () => {
    const tx = clienteAusencia(FILA_PUBLICADA_PARA_AUSENCIA);
    tx.ausenciaCodigoCita.create.mockResolvedValue({ id: "ausencia-1", createdAt: new Date(), notas: null });

    await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
      notas: "",
    });

    expect(tx.ausenciaCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notas: null }) }),
    );
  });

  it("notas con contenido -- se persiste tal cual", async () => {
    const tx = clienteAusencia(FILA_PUBLICADA_PARA_AUSENCIA);
    tx.ausenciaCodigoCita.create.mockResolvedValue({
      id: "ausencia-1",
      createdAt: new Date(),
      notas: "revisada, ninguno aplica",
    });

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
      notas: "revisada, ninguno aplica",
    });

    expect(resultado.ok).toBe(true);
    expect(tx.ausenciaCodigoCita.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notas: "revisada, ninguno aplica" }) }),
    );
  });

  it("este investigador ya habia registrado esta ausencia para esta cita (P2002) -- 409 AUSENCIA_YA_REGISTRADA", async () => {
    const tx = clienteAusencia(FILA_PUBLICADA_PARA_AUSENCIA);
    tx.ausenciaCodigoCita.create.mockRejectedValue(ERROR_P2002);

    const resultado = await marcarCitaSinCodigoAplicable(tx, {
      datasetVersionId: "dv-1",
      citaId: "c1",
      investigadorId: "inv-1",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "AUSENCIA_YA_REGISTRADA" });
  });

  it("error inesperado (no P2002) en el create -- se propaga, nunca se confunde con 409", async () => {
    const tx = clienteAusencia(FILA_PUBLICADA_PARA_AUSENCIA);
    const errorInesperado = new Error("fallo de conexion");
    tx.ausenciaCodigoCita.create.mockRejectedValue(errorInesperado);

    await expect(
      marcarCitaSinCodigoAplicable(tx, { datasetVersionId: "dv-1", citaId: "c1", investigadorId: "inv-1" }),
    ).rejects.toThrow("fallo de conexion");
  });
});
