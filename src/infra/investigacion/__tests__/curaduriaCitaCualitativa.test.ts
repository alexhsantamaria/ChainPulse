// Pruebas -- curaduriaCitaCualitativa.ts (I6-24/I6-25, capa 4). Mismo
// patron que curaduriaPreguntaSugerida.test.ts: tx/prisma FALSO (vi.fn()).
import { describe, expect, it, vi } from "vitest";
import {
  listarCitasCualitativasCurador,
  obtenerCitaCualitativaCuradorPorId,
  editarCitaCualitativaCurador,
  transicionarCitaCualitativaCurador,
} from "../curaduriaCitaCualitativa";

describe("listarCitasCualitativasCurador", () => {
  it("sin filtro de estado -- where vacio, devuelve filas y total", async () => {
    const cliente = {
      citaCualitativa: {
        findMany: vi.fn().mockResolvedValue([{ id: "c1" }]),
        count: vi.fn().mockResolvedValue(1),
      },
    };
    const resultado = await listarCitasCualitativasCurador({ page: 1, limit: 20 }, cliente);
    expect(resultado).toEqual({ filas: [{ id: "c1" }], total: 1 });
    expect(cliente.citaCualitativa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {}, skip: 0, take: 20 }),
    );
  });

  it("con filtro de estado -- where incluye el estado, pagina 2 calcula skip correctamente", async () => {
    const cliente = {
      citaCualitativa: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    };
    await listarCitasCualitativasCurador({ estado: "PENDIENTE_REVISION", page: 2, limit: 10 }, cliente);
    expect(cliente.citaCualitativa.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { estado: "PENDIENTE_REVISION" }, skip: 10, take: 10 }),
    );
  });
});

describe("obtenerCitaCualitativaCuradorPorId", () => {
  it("devuelve la fila cuando existe", async () => {
    const cliente = { citaCualitativa: { findUnique: vi.fn().mockResolvedValue({ id: "c1" }) } };
    expect(await obtenerCitaCualitativaCuradorPorId("c1", cliente)).toEqual({ id: "c1" });
  });

  it("devuelve null si no existe", async () => {
    const cliente = { citaCualitativa: { findUnique: vi.fn().mockResolvedValue(null) } };
    expect(await obtenerCitaCualitativaCuradorPorId("no-existe", cliente)).toBeNull();
  });

  it("devuelve null (nunca lanza) si el driver lanza por un id con formato invalido", async () => {
    const cliente = {
      citaCualitativa: { findUnique: vi.fn().mockRejectedValue(new Error("invalid id format")) },
    };
    expect(await obtenerCitaCualitativaCuradorPorId("???", cliente)).toBeNull();
  });
});

function txConFila(fila: { id: string; estado: string; createdAt?: Date } | undefined, countUpdate = 1) {
  return {
    citaCualitativa: {
      findUnique: vi.fn().mockResolvedValue(fila ?? null),
      updateMany: vi.fn().mockResolvedValue({ count: countUpdate }),
    },
  };
}

describe("editarCitaCualitativaCurador", () => {
  const PARAMS_EDICION = {
    citaId: "c1",
    textoRedactado: "texto editado por el curador",
    dimensionSegmento: null,
    valorSegmento: null,
  } as const;

  it("edita una cita PENDIENTE_REVISION -- ok, devuelve el texto/segmento ya escrito", async () => {
    const tx = txConFila({ id: "c1", estado: "PENDIENTE_REVISION", createdAt: new Date("2026-12-16T00:00:00Z") });
    const resultado = await editarCitaCualitativaCurador(tx, PARAMS_EDICION);
    expect(resultado).toEqual({
      ok: true,
      cita: {
        id: "c1",
        textoRedactado: "texto editado por el curador",
        dimensionSegmento: null,
        valorSegmento: null,
        estado: "PENDIENTE_REVISION",
        createdAt: new Date("2026-12-16T00:00:00Z"),
        revisadaEn: null,
      },
    });
    expect(tx.citaCualitativa.updateMany).toHaveBeenCalledWith({
      where: { id: "c1", estado: "PENDIENTE_REVISION" },
      data: { textoRedactado: "texto editado por el curador", dimensionSegmento: null, valorSegmento: null },
    });
  });

  it("cita inexistente -- 404, nunca llama a updateMany", async () => {
    const tx = txConFila(undefined);
    const resultado = await editarCitaCualitativaCurador(tx, PARAMS_EDICION);
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" });
    expect(tx.citaCualitativa.updateMany).not.toHaveBeenCalled();
  });

  it("cita ya PUBLICADA -- 409 CITA_NO_EDITABLE, nunca llama a updateMany (decision ya tomada)", async () => {
    const tx = txConFila({ id: "c1", estado: "PUBLICADA", createdAt: new Date() });
    const resultado = await editarCitaCualitativaCurador(tx, PARAMS_EDICION);
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" });
    expect(tx.citaCualitativa.updateMany).not.toHaveBeenCalled();
  });

  it("cita ya RECHAZADA -- 409 CITA_NO_EDITABLE", async () => {
    const tx = txConFila({ id: "c1", estado: "RECHAZADA", createdAt: new Date() });
    const resultado = await editarCitaCualitativaCurador(tx, PARAMS_EDICION);
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" });
  });

  it("carrera concurrente (la fila cambio de estado entre la lectura y la escritura) -- 409 CITA_NO_EDITABLE", async () => {
    const tx = txConFila({ id: "c1", estado: "PENDIENTE_REVISION", createdAt: new Date() }, 0);
    const resultado = await editarCitaCualitativaCurador(tx, PARAMS_EDICION);
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" });
  });
});

describe("transicionarCitaCualitativaCurador", () => {
  const PARAMS_BASE = { curadorId: "curador-1", citaId: "c1" } as const;

  it("PENDIENTE_REVISION -> PUBLICADA -- ok", async () => {
    const tx = txConFila({ id: "c1", estado: "PENDIENTE_REVISION" });
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "PUBLICADA" });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.cita).toMatchObject({
        id: "c1",
        estadoAnterior: "PENDIENTE_REVISION",
        estadoNuevo: "PUBLICADA",
        curadorId: "curador-1",
      });
    }
    expect(tx.citaCualitativa.updateMany).toHaveBeenCalledWith({
      where: { id: "c1", estado: "PENDIENTE_REVISION" },
      data: expect.objectContaining({ estado: "PUBLICADA", curadorId: "curador-1" }),
    });
  });

  it("PENDIENTE_REVISION -> RECHAZADA -- ok", async () => {
    const tx = txConFila({ id: "c1", estado: "PENDIENTE_REVISION" });
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "RECHAZADA" });
    expect(resultado.ok).toBe(true);
  });

  it("cita inexistente -- 404", async () => {
    const tx = txConFila(undefined);
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "PUBLICADA" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" });
  });

  it("cita ya PUBLICADA -- 409 TRANSICION_INVALIDA, PUBLICADA es terminal (no se puede 'transicionar' de nuevo)", async () => {
    const tx = txConFila({ id: "c1", estado: "PUBLICADA" });
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "RECHAZADA" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    expect(tx.citaCualitativa.updateMany).not.toHaveBeenCalled();
  });

  it("cita ya RECHAZADA -- 409 TRANSICION_INVALIDA, nunca vuelve a PENDIENTE_REVISION ni a PUBLICADA", async () => {
    const tx = txConFila({ id: "c1", estado: "RECHAZADA" });
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "PUBLICADA" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
  });

  it("carrera concurrente (dos curadores transicionan la misma cita a la vez) -- 409 CONFLICTO_CONCURRENCIA", async () => {
    const tx = txConFila({ id: "c1", estado: "PENDIENTE_REVISION" }, 0);
    const resultado = await transicionarCitaCualitativaCurador(tx, { ...PARAMS_BASE, estadoNuevo: "PUBLICADA" });
    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" });
  });
});
