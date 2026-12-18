// Pruebas -- recomputarAccionPrioritariaAgregada() (S8-03) con un cliente
// FALSO en memoria (nunca Postgres real, mismo motivo documentado en
// ejecutarConsultaPermitida.test.ts: "prisma generate" bloqueado en este
// entorno).
import { describe, expect, it, vi } from "vitest";
import { recomputarAccionPrioritariaAgregada } from "../accionPrioritariaAgregada";

function clienteFalso(hallazgos: Array<{ id: string; dimension: string; resultado: string; createdAt: Date }>) {
  return {
    hallazgoCadena: { findMany: vi.fn().mockResolvedValue(hallazgos) },
    accionPrioritariaAgregada: { upsert: vi.fn().mockResolvedValue({}) },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- solo los 2 modelos de arriba hacen falta.
  } as any;
}

describe("recomputarAccionPrioritariaAgregada", () => {
  it("cadena sin hallazgos vigentes -- upsert con totalHallazgos=0 y el ganador en null", async () => {
    const cliente = clienteFalso([]);

    const resultado = await recomputarAccionPrioritariaAgregada(cliente, "empresa-1", "cadena-1");

    expect(resultado).toEqual({ cadenaId: "cadena-1", totalHallazgos: 0, hallazgoGanadorId: null });
    expect(cliente.accionPrioritariaAgregada.upsert).toHaveBeenCalledWith({
      where: { cadenaId: "cadena-1" },
      create: {
        empresaId: "empresa-1",
        cadenaId: "cadena-1",
        totalHallazgos: 0,
        hallazgoId: null,
        dimension: null,
        resultado: null,
        hallazgoCreatedAt: null,
      },
      update: {
        totalHallazgos: 0,
        hallazgoId: null,
        dimension: null,
        resultado: null,
        hallazgoCreatedAt: null,
      },
    });
  });

  it("con hallazgos, persiste al GANADOR del orden de urgencia (DIFERENCIA le gana a ACUERDO_PARCIAL) y el total real", async () => {
    const fecha = new Date("2026-09-15");
    const cliente = clienteFalso([
      { id: "h-parcial", dimension: "NODO_CRITICO", resultado: "ACUERDO_PARCIAL", createdAt: new Date("2026-09-01") },
      { id: "h-diferencia", dimension: "FUENTE_DATOS", resultado: "DIFERENCIA", createdAt: fecha },
    ]);

    const resultado = await recomputarAccionPrioritariaAgregada(cliente, "empresa-1", "cadena-1");

    expect(resultado).toEqual({ cadenaId: "cadena-1", totalHallazgos: 2, hallazgoGanadorId: "h-diferencia" });
    expect(cliente.accionPrioritariaAgregada.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { cadenaId: "cadena-1" },
        create: expect.objectContaining({
          totalHallazgos: 2,
          hallazgoId: "h-diferencia",
          dimension: "FUENTE_DATOS",
          resultado: "DIFERENCIA",
          hallazgoCreatedAt: fecha,
        }),
      }),
    );
  });

  it("lee hallazgoCadena filtrado por la cadenaId recibida, nunca cross-cadena", async () => {
    const cliente = clienteFalso([]);

    await recomputarAccionPrioritariaAgregada(cliente, "empresa-1", "cadena-9");

    expect(cliente.hallazgoCadena.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { cadenaId: "cadena-9" } }),
    );
  });
});
