// Pruebas -- registrarSeguimientoPreguntaSugerida() (Incremento 6, PR6).
// Mismo patron que accesoInvestigador.test.ts: un `tx` de Prisma FALSO
// (vi.fn()), sin depender de una conexion real a Postgres. Cubre las
// pruebas obligatorias #1-#9 de "Seguimiento" del contrato de PR6.
import { describe, expect, it, vi, beforeEach } from "vitest";

const logErrorMock = vi.fn();
vi.mock("../../log", () => ({ logError: (...args: unknown[]) => logErrorMock(...args) }));

import { registrarSeguimientoPreguntaSugerida } from "../seguimientoPregunta";

function crearTx(opciones: {
  pregunta: { id: string; estado: string } | null;
  conteoUpdate?: number;
  seguimientoCreado?: Record<string, unknown>;
  fallaCreate?: boolean;
}) {
  const seguimientoPorDefecto = {
    id: "seg-1",
    preguntaSugeridaId: opciones.pregunta?.id ?? "preg-1",
    estadoAnterior: null,
    estadoNuevo: null,
    veredicto: null,
    createdAt: new Date("2026-12-06T00:00:00.000Z"),
  };
  return {
    preguntaSugerida: {
      findUnique: vi.fn().mockResolvedValue(opciones.pregunta),
      updateMany: vi.fn().mockResolvedValue({ count: opciones.conteoUpdate ?? 1 }),
    },
    seguimientoPreguntaSugerida: {
      create: opciones.fallaCreate
        ? vi.fn().mockRejectedValue(new Error("fallo de escritura"))
        : vi.fn().mockResolvedValue(opciones.seguimientoCreado ?? seguimientoPorDefecto),
    },
  };
}

beforeEach(() => {
  logErrorMock.mockReset();
});

describe("registrarSeguimientoPreguntaSugerida", () => {
  it("1. INVESTIGADOR crea nota SIN transicion -- estadoAnterior/estadoNuevo quedan null, nunca se llama updateMany", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" } });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "Codificacion cualitativa intermedia, sin cambio de estado.",
    });

    expect(resultado.ok).toBe(true);
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
    expect(tx.seguimientoPreguntaSugerida.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estadoAnterior: null, estadoNuevo: null }) }),
    );
  });

  it("2. INVESTIGADOR crea nota CON transicion real -- updateMany condicional y create en la misma invocacion", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" } });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "Pasa a revision cualitativa.",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado.ok).toBe(true);
    expect(tx.preguntaSugerida.updateMany).toHaveBeenCalledWith({
      where: { id: "preg-1", estado: "RECIBIDA" },
      data: { estado: "AGRUPADA", estadoCambiadoEn: expect.any(Date) },
    });
  });

  it("3. snapshot anterior/nuevo correcto -- el seguimiento creado lleva EXACTAMENTE el estado observado y el solicitado", async () => {
    const tx = crearTx({
      pregunta: { id: "preg-1", estado: "RECIBIDA" },
      seguimientoCreado: {
        id: "seg-1",
        preguntaSugeridaId: "preg-1",
        estadoAnterior: "RECIBIDA",
        estadoNuevo: "AGRUPADA",
        createdAt: new Date("2026-12-06T00:00:00.000Z"),
      },
    });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "x",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toMatchObject({
      ok: true,
      seguimiento: { estadoAnterior: "RECIBIDA", estadoNuevo: "AGRUPADA" },
    });
    expect(tx.seguimientoPreguntaSugerida.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estadoAnterior: "RECIBIDA", estadoNuevo: "AGRUPADA" }) }),
    );
  });

  it("4. transicion al MISMO estado rechazada -- 409, nunca llama updateMany ni create", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "AGRUPADA" } });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "x",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
    expect(tx.seguimientoPreguntaSugerida.create).not.toHaveBeenCalled();
  });

  it("5. pregunta inexistente -- 404 generico, nunca toca updateMany ni create", async () => {
    const tx = crearTx({ pregunta: null });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-inexistente",
      nota: "x",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
    expect(tx.seguimientoPreguntaSugerida.create).not.toHaveBeenCalled();
  });

  it("7. campos privilegiados nunca llegan a esta capa -- la firma de la funcion no acepta investigadorId/estadoAnterior/createdAt/curadorId mas alla de lo explicito", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" } });

    await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "x",
    });

    const llamada = tx.seguimientoPreguntaSugerida.create.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(Object.keys(llamada.data).sort()).toEqual(
      ["estadoAnterior", "estadoNuevo", "investigadorId", "nota", "preguntaSugeridaId", "veredicto"].sort(),
    );
    // Sin veredicto pedido, se persiste null explicito -- nunca undefined
    // (mismo criterio que estadoAnterior/estadoNuevo).
    expect(llamada.data.veredicto).toBeNull();
  });

  it("10. (I6-19) veredicto SIN transicion de estado -- eje independiente, nunca pasa por updateMany ni por la validacion de 'mismo estado'", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "APROBADA" } });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "La evaluacion de diciembre confirma el riesgo que origino esta sugerencia.",
      veredicto: "CONFIRMA",
    });

    expect(resultado.ok).toBe(true);
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
    expect(tx.seguimientoPreguntaSugerida.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estadoAnterior: null, estadoNuevo: null, veredicto: "CONFIRMA" }),
      }),
    );
  });

  it("11. (I6-19) veredicto CONTRADICE combinado con una transicion real de estado en la misma nota", async () => {
    const tx = crearTx({
      pregunta: { id: "preg-1", estado: "EN_PRUEBA" },
      seguimientoCreado: {
        id: "seg-1",
        preguntaSugeridaId: "preg-1",
        estadoAnterior: "EN_PRUEBA",
        estadoNuevo: "RECHAZADA",
        veredicto: "CONTRADICE",
        createdAt: new Date("2026-12-15T00:00:00.000Z"),
      },
    });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "La muestra en prueba contradice la hipotesis -- se rechaza.",
      estadoNuevo: "RECHAZADA",
      veredicto: "CONTRADICE",
    });

    expect(resultado).toMatchObject({
      ok: true,
      seguimiento: { estadoAnterior: "EN_PRUEBA", estadoNuevo: "RECHAZADA", veredicto: "CONTRADICE" },
    });
    expect(tx.seguimientoPreguntaSugerida.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estadoNuevo: "RECHAZADA", veredicto: "CONTRADICE" }),
      }),
    );
  });

  it("8. fallo transaccional (create lanza tras un updateMany ya confirmado) propaga el error -- el llamador revierte la transaccion exterior, nunca queda un cambio de estado sin su seguimiento", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" }, fallaCreate: true });

    await expect(
      registrarSeguimientoPreguntaSugerida(tx, {
        investigadorId: "inv-1",
        preguntaSugeridaId: "preg-1",
        nota: "x",
        estadoNuevo: "AGRUPADA",
      }),
    ).rejects.toThrow("fallo de escritura");

    expect(logErrorMock).toHaveBeenCalled();
  });

  it("9. dos cambios concurrentes -- el segundo en escribir ve count=0 (el estado ya no es el observado) y NO registra un estadoAnterior falso", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" }, conteoUpdate: 0 });

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "preg-1",
      nota: "x",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" });
    expect(tx.seguimientoPreguntaSugerida.create).not.toHaveBeenCalled();
  });

  it("un findUnique que lanza se trata igual que 'no encontrado' -- fail-closed, nunca propaga la excepcion", async () => {
    const tx = {
      preguntaSugerida: {
        findUnique: vi.fn().mockRejectedValue(new Error("invalid input syntax")),
        updateMany: vi.fn(),
      },
      seguimientoPreguntaSugerida: { create: vi.fn() },
    };

    const resultado = await registrarSeguimientoPreguntaSugerida(tx, {
      investigadorId: "inv-1",
      preguntaSugeridaId: "id-invalido",
      nota: "x",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
  });
});
