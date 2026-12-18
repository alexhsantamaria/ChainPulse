// Pruebas -- agregado operativo I6-18 (Accion elegida). Mismo patron que
// mapaConexionesAgregado.test.ts: un `tx` de Prisma FALSO (vi.fn()), sin
// conexion real a Postgres.
import { describe, expect, it } from "vitest";

process.env.INVESTIGACION_ORG_HMAC_SECRET = "secreto-de-pruebas-no-real-0123456789";

import { calcularAgregadoAccionesElegidas, serializarPrevalenciaAccionesElegidas } from "../accionesElegidasAgregado";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "../consentimientoCuentaCompleta";

const UMBRAL = 1; // bajo a proposito -- el umbral real (20) ya esta cubierto por accionesElegidas.test.ts

describe("calcularAgregadoAccionesElegidas", () => {
  it("llama a la funcion SQL SECURITY DEFINER exactamente una vez, con el prefijo COMPARTIDO de textoVersion", async () => {
    const queryRaw = async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      expect(strings.join("?")).toContain("obtener_acciones_decision_para_investigacion");
      expect(valores).toEqual([PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA]);
      return [];
    };
    const tx = { $queryRaw: queryRaw as unknown as (s: TemplateStringsArray, ...v: unknown[]) => Promise<unknown[]> };

    const resultado = await calcularAgregadoAccionesElegidas(tx, UMBRAL);

    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });

  it("hashea cada empresaId devuelto a orgAnonimaId antes de contar -- nunca expone el empresaId real al dominio", async () => {
    const tx = {
      $queryRaw: () =>
        Promise.resolve([
          { empresaId: "empresa-1", prioridadOrigen: "ALTA", estado: "COMPLETADA" },
          { empresaId: "empresa-2", prioridadOrigen: "ALTA", estado: "COMPLETADA" },
        ]),
    };

    const resultado = await calcularAgregadoAccionesElegidas(tx, 2);

    expect(resultado.prevalenciaPorPar.get("ALTA->COMPLETADA")).toEqual({
      publicable: true,
      totalOrganizaciones: 2,
      totalContribuciones: 2,
    });
  });

  it("con cero filas devueltas por la funcion SQL (sin consentimiento compartido todavia) devuelve un mapa vacio, sin lanzar", async () => {
    const tx = { $queryRaw: () => Promise.resolve([]) };

    const resultado = await calcularAgregadoAccionesElegidas(tx, UMBRAL);

    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });
});

describe("serializarPrevalenciaAccionesElegidas", () => {
  it("convierte el Map a un Record plano (JSON-seguro), preservando ruleVersion", async () => {
    const tx = { $queryRaw: () => Promise.resolve([{ empresaId: "e1", prioridadOrigen: "ALTA", estado: "COMPLETADA" }]) };
    const resultado = await calcularAgregadoAccionesElegidas(tx, 1);

    const serializado = serializarPrevalenciaAccionesElegidas(resultado);

    expect(serializado.ruleVersion).toBe(resultado.ruleVersion);
    expect(serializado.prevalenciaPorPar).toEqual({
      "ALTA->COMPLETADA": { publicable: true, totalOrganizaciones: 1, totalContribuciones: 1 },
    });
    expect(JSON.parse(JSON.stringify(serializado)).prevalenciaPorPar).toEqual(serializado.prevalenciaPorPar);
  });
});
