// Pruebas unitarias -- RF24 PR-E, cableado de las 3 funciones SQL de
// mantenimiento de solicitudes_derechos que hasta este cambio nunca se
// invocaban desde codigo de aplicacion. Mismo patron que
// agregadosOperativos.test.ts/construccionDataset.test.ts: un `tx` de
// Prisma FALSO (vi.fn()), sin conexion real a Postgres -- la logica SQL
// en si ya esta cubierta por las pruebas de integracion existentes
// (rf24RetencionYPurgas.integration.test.ts,
// rf24DespachoYReconciliacion.integration.test.ts), preparadas pero no
// ejecutadas en este entorno. Lo que SI se prueba aca es la traduccion
// de la fila cruda (snake_case) al objeto camelCase que el resto de la
// aplicacion consume, y el caso defensivo de "la funcion no devolvio
// fila" (nunca deberia pasar en produccion -- las 3 funciones son
// agregados que siempre devuelven exactamente una fila incluso sobre
// una tabla vacia -- pero si pasara, debe fallar con un error claro, no
// silenciosamente devolver `undefined` en los contadores).
import { describe, expect, it, vi } from "vitest";
import {
  reconciliarSolicitudesDerechosAgotadas,
  expirarSolicitudesDerechosVencidas,
  purgarSolicitudesDerechosSegunRetencion,
} from "../mantenimientoSolicitudesDerechos";

describe("reconciliarSolicitudesDerechosAgotadas", () => {
  it("traduce la columna cruda al campo camelCase esperado", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([{ reconciliar_solicitudes_derechos_agotadas: 3 }]) };

    const resultado = await reconciliarSolicitudesDerechosAgotadas(tx);

    expect(resultado).toEqual({ canceladasPorAgotamiento: 3 });
  });

  it("cero filas canceladas -- devuelve 0, no undefined ni null", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([{ reconciliar_solicitudes_derechos_agotadas: 0 }]) };

    const resultado = await reconciliarSolicitudesDerechosAgotadas(tx);

    expect(resultado).toEqual({ canceladasPorAgotamiento: 0 });
  });

  it("la funcion SQL no devuelve ninguna fila -- lanza, nunca devuelve undefined en silencio", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([]) };

    await expect(reconciliarSolicitudesDerechosAgotadas(tx)).rejects.toThrow(/no devolvio ninguna fila/);
  });
});

describe("expirarSolicitudesDerechosVencidas", () => {
  it("traduce ambas columnas crudas a los campos camelCase esperados", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ expiradas_con_token: 2, expiradas_sin_token: 5 }]),
    };

    const resultado = await expirarSolicitudesDerechosVencidas(tx);

    expect(resultado).toEqual({ expiradasConToken: 2, expiradasSinToken: 5 });
  });

  it("sin solicitudes vencidas -- ambos contadores en 0", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ expiradas_con_token: 0, expiradas_sin_token: 0 }]),
    };

    const resultado = await expirarSolicitudesDerechosVencidas(tx);

    expect(resultado).toEqual({ expiradasConToken: 0, expiradasSinToken: 0 });
  });

  it("la funcion SQL no devuelve ninguna fila -- lanza", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([]) };

    await expect(expirarSolicitudesDerechosVencidas(tx)).rejects.toThrow(/no devolvio ninguna fila/);
  });
});

describe("purgarSolicitudesDerechosSegunRetencion", () => {
  it("traduce las 3 columnas crudas a los campos camelCase esperados", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ secretos_purgados: 4, filas_eliminadas: 1, intentos_descartados_purgados: 9 }]),
    };

    const resultado = await purgarSolicitudesDerechosSegunRetencion(tx);

    expect(resultado).toEqual({ secretosPurgados: 4, filasEliminadas: 1, intentosDescartadosPurgados: 9 });
  });

  it("corrida idempotente (nada que purgar) -- los 3 contadores en 0", async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ secretos_purgados: 0, filas_eliminadas: 0, intentos_descartados_purgados: 0 }]),
    };

    const resultado = await purgarSolicitudesDerechosSegunRetencion(tx);

    expect(resultado).toEqual({ secretosPurgados: 0, filasEliminadas: 0, intentosDescartadosPurgados: 0 });
  });

  it("la funcion SQL no devuelve ninguna fila -- lanza", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValueOnce([]) };

    await expect(purgarSolicitudesDerechosSegunRetencion(tx)).rejects.toThrow(/no devolvio ninguna fila/);
  });
});
