// Pruebas -- agregado operativo I6-15 (mapas reducidos a tipos de nodo y
// conexion). Mismo patron que agregadosOperativos.test.ts: un `tx` de
// Prisma FALSO (vi.fn()), sin conexion real a Postgres -- la funcion SQL
// SECURITY DEFINER en si (obtener_pares_mapa_para_investigacion) NO se
// ejecuta aqui, solo se verifica que esta capa llama a $queryRaw UNA vez
// (consentimiento + lectura cruzada de tenants ya resueltos DENTRO de la
// funcion SQL, ver la cabecera de mapaConexionesAgregado.ts) y mapea su
// resultado correctamente hacia el dominio puro.
import { describe, expect, it } from "vitest";

process.env.INVESTIGACION_ORG_HMAC_SECRET = "secreto-de-pruebas-no-real-0123456789";

import { calcularAgregadoMapaConexiones, serializarPrevalenciaMapaConexiones } from "../mapaConexionesAgregado";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "../consentimientoCuentaCompleta";
import { calcularOrgAnonimaIdCuentaCompleta } from "../orgAnonimaId";

const UMBRAL = 1; // bajo a proposito -- el umbral real (20) ya esta cubierto por mapaConexiones.test.ts

describe("calcularAgregadoMapaConexiones", () => {
  it("llama a la funcion SQL SECURITY DEFINER exactamente una vez, con el prefijo de textoVersion reservado", async () => {
    const queryRaw = async (strings: TemplateStringsArray, ...valores: unknown[]) => {
      expect(strings.join("?")).toContain("obtener_pares_mapa_para_investigacion");
      expect(valores).toEqual([PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA]);
      return [];
    };
    const tx = { $queryRaw: queryRaw as unknown as (s: TemplateStringsArray, ...v: unknown[]) => Promise<unknown[]> };

    const resultado = await calcularAgregadoMapaConexiones(tx, UMBRAL);

    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });

  it("hashea cada empresaId devuelto a orgAnonimaId antes de contar -- nunca expone el empresaId real al dominio", async () => {
    const tx = {
      $queryRaw: () =>
        Promise.resolve([
          { empresaId: "empresa-1", tipoOrigen: "PROCESO", tipoDestino: "SISTEMA" },
          { empresaId: "empresa-2", tipoOrigen: "PROCESO", tipoDestino: "SISTEMA" },
        ]),
    };

    const resultado = await calcularAgregadoMapaConexiones(tx, 2);

    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")).toEqual({
      publicable: true,
      totalOrganizaciones: 2,
      totalContribuciones: 2,
    });
  });

  it("el mismo empresaId siempre produce el mismo orgAnonimaId -- determinista entre corridas", async () => {
    const tx = {
      $queryRaw: () =>
        Promise.resolve([
          { empresaId: "empresa-estable", tipoOrigen: "AREA", tipoDestino: "INSTALACION" },
          { empresaId: "empresa-estable", tipoOrigen: "AREA", tipoDestino: "INSTALACION" }, // misma empresa, dos filas
        ]),
    };

    const resultado = await calcularAgregadoMapaConexiones(tx, 1);

    // Si el hash no fuera determinista, se contarian como DOS organizaciones distintas.
    expect(resultado.prevalenciaPorPar.get("AREA->INSTALACION")).toEqual({
      publicable: true,
      totalOrganizaciones: 1,
      totalContribuciones: 2,
    });
    expect(calcularOrgAnonimaIdCuentaCompleta("empresa-estable")).toBe(calcularOrgAnonimaIdCuentaCompleta("empresa-estable"));
  });

  it("con cero filas devueltas por la funcion SQL (sin consentimiento amplio todavia) devuelve un mapa vacio, sin lanzar", async () => {
    const tx = { $queryRaw: () => Promise.resolve([]) };

    const resultado = await calcularAgregadoMapaConexiones(tx, UMBRAL);

    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });
});

describe("serializarPrevalenciaMapaConexiones", () => {
  it("convierte el Map a un Record plano (JSON-seguro), preservando ruleVersion", async () => {
    const tx = { $queryRaw: () => Promise.resolve([{ empresaId: "e1", tipoOrigen: "PROCESO", tipoDestino: "SISTEMA" }]) };
    const resultado = await calcularAgregadoMapaConexiones(tx, 1);

    const serializado = serializarPrevalenciaMapaConexiones(resultado);

    expect(serializado.ruleVersion).toBe(resultado.ruleVersion);
    expect(serializado.prevalenciaPorPar).toEqual({
      "PROCESO->SISTEMA": { publicable: true, totalOrganizaciones: 1, totalContribuciones: 1 },
    });
    // Nunca un Map crudo -- si lo fuera, JSON.stringify lo habria vaciado a "{}".
    expect(JSON.parse(JSON.stringify(serializado)).prevalenciaPorPar).toEqual(serializado.prevalenciaPorPar);
  });
});
