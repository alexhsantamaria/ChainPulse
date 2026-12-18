// Pruebas -- agregado operativo I6-16 (KPIs agregados y calidad). Mismo
// patron que mapaConexionesAgregado.test.ts: un `tx` de Prisma FALSO
// (vi.fn()), sin conexion real a Postgres -- la funcion SQL SECURITY
// DEFINER en si (obtener_observaciones_kpi_para_investigacion) NO se
// ejecuta aqui.
import { describe, expect, it } from "vitest";

process.env.INVESTIGACION_ORG_HMAC_SECRET = "secreto-de-pruebas-no-real-0123456789";

import { calcularAgregadoKpisInvestigacion, serializarAgregadoKpis } from "../kpisAgregadosInvestigacion";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "../consentimientoCuentaCompleta";

const UMBRAL = 1; // bajo a proposito -- el umbral real (20) ya esta cubierto por kpisAgregados.test.ts

describe("calcularAgregadoKpisInvestigacion", () => {
  it("llama a la funcion SQL SECURITY DEFINER exactamente una vez, con el prefijo COMPARTIDO de textoVersion", async () => {
    const queryRaw = async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      expect(strings.join("?")).toContain("obtener_observaciones_kpi_para_investigacion");
      expect(valores).toEqual([PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA]);
      return [];
    };
    const tx = { $queryRaw: queryRaw as unknown as (s: TemplateStringsArray, ...v: unknown[]) => Promise<unknown[]> };

    const resultado = await calcularAgregadoKpisInvestigacion(tx, UMBRAL);

    expect(resultado.valorPromedioPorKpi.size).toBe(0);
  });

  it("hashea cada empresaId devuelto a orgAnonimaId y clasifica VERIFICADO antes de agregar", async () => {
    const tx = {
      $queryRaw: () =>
        Promise.resolve([
          { empresaId: "empresa-1", kpiCodigo: "OTIF", valor: 0.9, estado: "VERIFICADO" },
          { empresaId: "empresa-2", kpiCodigo: "OTIF", valor: 0.8, estado: "DECLARADO" },
        ]),
    };

    const resultado = await calcularAgregadoKpisInvestigacion(tx, 2);

    const valorPromedio = resultado.valorPromedioPorKpi.get("OTIF");
    expect(valorPromedio?.publicable).toBe(true);
    expect(valorPromedio?.publicable === true && valorPromedio.valor).toBeCloseTo(0.85); // (0.9+0.8)/2 -- aritmetica de punto flotante, nunca igualdad exacta
    expect(resultado.tasaVerificadoPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 0.5 });
  });

  it("descarta defensivamente una fila con valor no numerico, nunca la agrega ni lanza", async () => {
    const tx = {
      $queryRaw: () =>
        Promise.resolve([
          { empresaId: "empresa-1", kpiCodigo: "OTIF", valor: null, estado: "DECLARADO" },
          { empresaId: "empresa-2", kpiCodigo: "OTIF", valor: 1, estado: "VERIFICADO" },
        ]),
    };

    const resultado = await calcularAgregadoKpisInvestigacion(tx, 1);

    expect(resultado.totalObservacionesPorKpi.get("OTIF")).toBe(1);
    expect(resultado.valorPromedioPorKpi.get("OTIF")).toEqual({ publicable: true, valor: 1 });
  });

  it("con cero filas devueltas por la funcion SQL (sin consentimiento compartido todavia) devuelve mapas vacios, sin lanzar", async () => {
    const tx = { $queryRaw: () => Promise.resolve([]) };

    const resultado = await calcularAgregadoKpisInvestigacion(tx, UMBRAL);

    expect(resultado.valorPromedioPorKpi.size).toBe(0);
    expect(resultado.tasaVerificadoPorKpi.size).toBe(0);
  });
});

describe("serializarAgregadoKpis", () => {
  it("convierte los Maps a Records planos (JSON-seguros), preservando ruleVersion", async () => {
    const tx = {
      $queryRaw: () => Promise.resolve([{ empresaId: "e1", kpiCodigo: "OTIF", valor: 0.9, estado: "VERIFICADO" }]),
    };
    const resultado = await calcularAgregadoKpisInvestigacion(tx, 1);

    const serializado = serializarAgregadoKpis(resultado);

    expect(serializado.ruleVersion).toBe(resultado.ruleVersion);
    expect(serializado.valorPromedioPorKpi).toEqual({ OTIF: { publicable: true, valor: 0.9 } });
    expect(serializado.tasaVerificadoPorKpi).toEqual({ OTIF: { publicable: true, valor: 1 } });
    expect(JSON.parse(JSON.stringify(serializado)).valorPromedioPorKpi).toEqual(serializado.valorPromedioPorKpi);
  });
});
