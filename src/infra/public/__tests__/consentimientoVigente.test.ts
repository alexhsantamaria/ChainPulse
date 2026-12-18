// Pruebas — obtenerConsentimientoVigente (RF24, Seccion 2 de
// chainpulse/diseno-v5-final-consolidado-paquete-rf24-derechos-retiro-
// 2026-10-21.md). Mismo criterio de mock de cliente inyectado que
// src/infra/public/__tests__/obtenerIndiceQ1.test.ts (si existe) --
// client.consentimientoExpres.findFirst mockeado directamente, sin
// mockear el modulo @/infra/prisma/client, ya que la funcion recibe el
// cliente por parametro (Prisma.TransactionClient).
import { describe, expect, it, vi } from "vitest";
import { obtenerConsentimientoVigente } from "../consentimientoVigente";

function construirClienteFalso(resultado: { aceptado: boolean } | null) {
  const findFirstMock = vi.fn().mockResolvedValue(resultado);
  return {
    cliente: { consentimientoExpres: { findFirst: findFirstMock } } as unknown as Parameters<
      typeof obtenerConsentimientoVigente
    >[0],
    findFirstMock,
  };
}

describe("obtenerConsentimientoVigente", () => {
  it("ausencia de fila (nunca hubo consentimiento) -> null, NUNCA se interpreta como retiro", async () => {
    const { cliente } = construirClienteFalso(null);
    const resultado = await obtenerConsentimientoVigente(cliente, "e1", "DIAGNOSTICO");
    expect(resultado).toBeNull();
  });

  it("fila vigente con aceptado=true -> {aceptado:true}", async () => {
    const { cliente } = construirClienteFalso({ aceptado: true });
    const resultado = await obtenerConsentimientoVigente(cliente, "e1", "DIAGNOSTICO");
    expect(resultado).toEqual({ aceptado: true });
  });

  it("fila vigente con aceptado=false (retirado) -> {aceptado:false}", async () => {
    const { cliente } = construirClienteFalso({ aceptado: false });
    const resultado = await obtenerConsentimientoVigente(cliente, "e1", "DIAGNOSTICO");
    expect(resultado).toEqual({ aceptado: false });
  });

  it("consulta con el criterio exacto: where evaluacion+finalidad, orderBy createdAt desc, limit 1 (select aceptado)", async () => {
    const { cliente, findFirstMock } = construirClienteFalso(null);
    await obtenerConsentimientoVigente(cliente, "eval-123", "INVESTIGACION");
    expect(findFirstMock).toHaveBeenCalledWith({
      where: { evaluacionExpresV2Id: "eval-123", finalidad: "INVESTIGACION" },
      orderBy: { createdAt: "desc" },
      select: { aceptado: true },
    });
  });
});
