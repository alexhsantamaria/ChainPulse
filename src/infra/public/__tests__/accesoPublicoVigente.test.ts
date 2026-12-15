// Pruebas — verificarAccesoPublicoVigente (RF24/PR-C, Seccion 10). Cubre
// la condicion exacta del diseno: accesoPublicoRevocadoEn poblado -> 410
// sin consultar consentimientos; ausente -> se consulta el vigente de
// DIAGNOSTICO; ausencia de fila o aceptado=true -> null (continuar);
// aceptado=false -> 410.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { verificarAccesoPublicoVigente } from "../accesoPublicoVigente";

const findFirstMock = vi.fn();
const clienteFalso = { consentimientoExpres: { findFirst: (...args: unknown[]) => findFirstMock(...args) } } as unknown as Parameters<
  typeof verificarAccesoPublicoVigente
>[0];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("verificarAccesoPublicoVigente", () => {
  it("accesoPublicoRevocadoEn poblado -> 410 ACCESO_REVOCADO, sin consultar consentimientos", async () => {
    const resultado = await verificarAccesoPublicoVigente(clienteFalso, "e1", new Date("2026-12-01T00:00:00Z"));
    expect(resultado).not.toBeNull();
    expect(resultado?.status).toBe(410);
    const body = await resultado?.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
    expect(findFirstMock).not.toHaveBeenCalled();
  });

  it("accesoPublicoRevocadoEn null + nunca hubo consentimiento de DIAGNOSTICO -> null (continuar), la ausencia nunca es retiro", async () => {
    findFirstMock.mockResolvedValue(null);
    const resultado = await verificarAccesoPublicoVigente(clienteFalso, "e1", null);
    expect(resultado).toBeNull();
    expect(findFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { evaluacionExpresV2Id: "e1", finalidad: "DIAGNOSTICO" } }),
    );
  });

  it("accesoPublicoRevocadoEn null + consentimiento vigente de DIAGNOSTICO aceptado=true -> null (continuar)", async () => {
    findFirstMock.mockResolvedValue({ aceptado: true });
    const resultado = await verificarAccesoPublicoVigente(clienteFalso, "e1", null);
    expect(resultado).toBeNull();
  });

  it("accesoPublicoRevocadoEn null + consentimiento vigente de DIAGNOSTICO aceptado=false -> 410 ACCESO_REVOCADO", async () => {
    findFirstMock.mockResolvedValue({ aceptado: false });
    const resultado = await verificarAccesoPublicoVigente(clienteFalso, "e1", null);
    expect(resultado).not.toBeNull();
    expect(resultado?.status).toBe(410);
    const body = await resultado?.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
  });
});
