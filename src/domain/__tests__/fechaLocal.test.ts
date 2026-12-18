import { afterEach, describe, expect, it } from "vitest";
import { formatearFechaHoraLocal, formatearFechaLocal } from "../fechaLocal";
import { fijarZonaHorariaDePrueba } from "../../app/dashboard/kpis/_compartido/__tests__/entornoPruebaZonaHoraria";

// Mismo defecto que ya cubre accionesDecisionKpiUi.test.ts
// (formatearFechaObjetivo) pero al reves: alli el valor es date-only y
// la prueba exige que la zona del host NO cambie el dia mostrado (por
// eso se fuerza timeZone: "UTC"); aqui el valor es un instante real y
// la prueba exige exactamente lo opuesto -- que la zona del host SI
// cambie el dia mostrado, porque eso es lo que hara el navegador de
// quien mire la pagina.
describe("formatearFechaLocal", () => {
  let restaurar: (() => void) | undefined;

  afterEach(() => {
    restaurar?.();
    restaurar = undefined;
  });

  it("en America/Lima (UTC-5) un instante real se traduce a la zona local, no se queda en UTC", () => {
    restaurar = fijarZonaHorariaDePrueba("America/Lima");
    // 2026-12-17T02:00:00Z en UTC-5 es 2026-12-16T21:00 -- un dia antes.
    expect(
      formatearFechaLocal("2026-12-17T02:00:00.000Z", "es-AR", {
        year: "numeric",
        month: "short",
        day: "2-digit",
      }),
    ).toBe("16 de dic de 2026");
  });

  it("en Europe/Moscow (UTC+3) el mismo instante cae un dia despues en hora local", () => {
    restaurar = fijarZonaHorariaDePrueba("Europe/Moscow");
    expect(
      formatearFechaLocal("2026-12-17T23:00:00.000Z", "es-AR", {
        year: "numeric",
        month: "short",
        day: "2-digit",
      }),
    ).toBe("18 de dic de 2026");
  });

  it("acepta un objeto Date ademas de un string ISO (asi llegan los campos DateTime de Prisma a un Componente de Servidor)", () => {
    restaurar = fijarZonaHorariaDePrueba("America/Lima");
    expect(
      formatearFechaLocal(new Date("2026-12-17T02:00:00.000Z"), "es-AR", {
        year: "numeric",
        month: "short",
        day: "2-digit",
      }),
    ).toBe("16 de dic de 2026");
  });
});

describe("formatearFechaHoraLocal", () => {
  let restaurar: (() => void) | undefined;

  afterEach(() => {
    restaurar?.();
    restaurar = undefined;
  });

  it("en America/Lima (UTC-5) muestra fecha Y hora en la zona local (incidentes/page.tsx, ocurrioEn)", () => {
    restaurar = fijarZonaHorariaDePrueba("America/Lima");
    expect(formatearFechaHoraLocal("2026-12-17T02:00:00.000Z", "es-PE")).toBe("16/12/2026, 9:00:00 p. m.");
  });

  it("en Europe/Moscow (UTC+3), sin locale explicito (rf20/cuestionarios/[codigo]/page.tsx, publicadaEn/retiradaEn), tambien cae un dia despues", () => {
    restaurar = fijarZonaHorariaDePrueba("Europe/Moscow");
    expect(formatearFechaHoraLocal("2026-12-17T23:00:00.000Z")).toBe("12/18/2026, 2:00:00 AM");
  });
});
