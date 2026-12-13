// Pruebas -- capa de infraestructura del flujo seguro de PreguntaSugerida
// para CURADOR_METODOLOGICO (P1). Mismo patron que
// seguimientoPregunta.test.ts: un cliente/tx de Prisma FALSO (vi.fn()),
// sin depender de una conexion real a Postgres. Cubre las partes de las
// 12 categorias de prueba obligatorias que viven en esta capa:
// #6 (paginacion/orden/limites), #9 (transicion invalida / carrera
// concurrente), #10 (ninguna fila expone campos internos de mas), y la
// mitad "sin oraculo de enumeracion" de #5 (id inexistente vs. id
// malformado se comportan identico).
import { describe, expect, it, vi } from "vitest";

// El parametro por defecto de listarPreguntasSugeridasCurador /
// obtenerPreguntaSugeridaCuradorPorId es `cliente = prisma` (el
// singleton real de src/infra/prisma/client.ts) -- estas pruebas
// siempre pasan un cliente/tx falso explicito, pero el solo hecho de
// importar curaduriaPreguntaSugerida.ts ya evalua ese modulo. Se
// mockea aqui (mismo patron que consultas.test.ts /
// gobernanzaVersiones.test.ts) para no construir el PrismaClient real
// -- que en este entorno de pruebas no esta generado -- solo para
// descartarlo de inmediato.
vi.mock("@/infra/prisma/client", () => ({ prisma: {} }));

import {
  listarPreguntasSugeridasCurador,
  obtenerPreguntaSugeridaCuradorPorId,
  transicionarPreguntaSugeridaCurador,
} from "../curaduriaPreguntaSugerida";

describe("listarPreguntasSugeridasCurador", () => {
  it("1. sin filtro de estado -- where vacio, select de CLAVES EXACTAS (sin evaluacionExpresV2Id/contextoSnapshot/curadorId/tenantId), orden determinista createdAt desc + id desc", async () => {
    const filaFalsa = {
      id: "preg-1",
      texto: "texto",
      razon: "OTRA",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "RECIBIDA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: null,
    };
    const cliente = {
      preguntaSugerida: {
        findMany: vi.fn().mockResolvedValue([filaFalsa]),
        count: vi.fn().mockResolvedValue(1),
      },
    };

    const resultado = await listarPreguntasSugeridasCurador({ page: 1, limit: 20 }, cliente);

    expect(resultado).toEqual({ filas: [filaFalsa], total: 1 });
    expect(cliente.preguntaSugerida.findMany).toHaveBeenCalledWith({
      where: {},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: 0,
      take: 20,
      select: {
        id: true,
        texto: true,
        razon: true,
        rolSugerido: true,
        decisionAyuda: true,
        estado: true,
        createdAt: true,
        estadoCambiadoEn: true,
      },
    });
    // Claves EXACTAS del select -- no solo "no tiene evaluacionExpresV2Id":
    // tambien confirma la ausencia de contextoSnapshot/curadorId/tenantId y
    // de cualquier otra propiedad interna de Prisma que una version futura
    // pudiera agregar por error.
    const selectUsado = (cliente.preguntaSugerida.findMany.mock.calls[0]![0] as { select: Record<string, unknown> })
      .select;
    expect(Object.keys(selectUsado).sort()).toEqual(
      ["id", "texto", "razon", "rolSugerido", "decisionAyuda", "estado", "createdAt", "estadoCambiadoEn"].sort(),
    );
    for (const campoProhibido of ["evaluacionExpresV2Id", "contextoSnapshot", "curadorId", "tenantId"]) {
      expect(selectUsado).not.toHaveProperty(campoProhibido);
    }
  });

  it("2. con filtro de estado -- where = { estado } se aplica IGUAL en findMany y en count", async () => {
    const cliente = {
      preguntaSugerida: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
    };

    await listarPreguntasSugeridasCurador({ estado: "CANDIDATA", page: 1, limit: 20 }, cliente);

    expect(cliente.preguntaSugerida.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { estado: "CANDIDATA" } }),
    );
    expect(cliente.preguntaSugerida.count).toHaveBeenCalledWith({ where: { estado: "CANDIDATA" } });
  });

  it("3. paginacion -- page=3, limit=10 produce skip=20 take=10", async () => {
    const cliente = {
      preguntaSugerida: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
    };

    await listarPreguntasSugeridasCurador({ page: 3, limit: 10 }, cliente);

    expect(cliente.preguntaSugerida.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });

  it("4. total viene de count(), independiente del numero de filas devueltas por findMany (pagina intermedia)", async () => {
    const cliente = {
      preguntaSugerida: {
        findMany: vi.fn().mockResolvedValue([{ id: "a" }, { id: "b" }]),
        count: vi.fn().mockResolvedValue(57),
      },
    };

    const resultado = await listarPreguntasSugeridasCurador({ page: 2, limit: 2 }, cliente);

    expect(resultado.total).toBe(57);
    expect(resultado.filas).toHaveLength(2);
  });
});

describe("obtenerPreguntaSugeridaCuradorPorId", () => {
  it("5. encontrada -- MISMO shape cerrado que el listado, select de CLAVES EXACTAS (sin evaluacionExpresV2Id/contextoSnapshot/curadorId/tenantId)", async () => {
    // Correccion de ronda de revision (2026-12-13): una version anterior
    // de esta prueba esperaba evaluacionExpresV2Id en la respuesta -- la
    // funcion ya nunca lo selecciona ni lo devuelve, ver comentario de
    // obtenerPreguntaSugeridaCuradorPorId en curaduriaPreguntaSugerida.ts.
    const filaFalsa = {
      id: "preg-1",
      texto: "texto",
      razon: "OTRA",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "RECIBIDA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: null,
    };
    const cliente = { preguntaSugerida: { findUnique: vi.fn().mockResolvedValue(filaFalsa) } };

    const resultado = await obtenerPreguntaSugeridaCuradorPorId("preg-1", cliente);

    expect(resultado).toEqual(filaFalsa);
    expect(cliente.preguntaSugerida.findUnique).toHaveBeenCalledWith({
      where: { id: "preg-1" },
      select: {
        id: true,
        texto: true,
        razon: true,
        rolSugerido: true,
        decisionAyuda: true,
        estado: true,
        createdAt: true,
        estadoCambiadoEn: true,
      },
    });
    const selectUsado = (cliente.preguntaSugerida.findUnique.mock.calls[0]![0] as { select: Record<string, unknown> })
      .select;
    expect(Object.keys(selectUsado).sort()).toEqual(
      ["id", "texto", "razon", "rolSugerido", "decisionAyuda", "estado", "createdAt", "estadoCambiadoEn"].sort(),
    );
    for (const campoProhibido of ["evaluacionExpresV2Id", "contextoSnapshot", "curadorId", "tenantId"]) {
      expect(selectUsado).not.toHaveProperty(campoProhibido);
      expect(resultado).not.toHaveProperty(campoProhibido);
    }
  });

  it("6. no encontrada -- null, sin lanzar", async () => {
    const cliente = { preguntaSugerida: { findUnique: vi.fn().mockResolvedValue(null) } };

    const resultado = await obtenerPreguntaSugeridaCuradorPorId("preg-inexistente", cliente);

    expect(resultado).toBeNull();
  });

  it("7. id con formato invalido a nivel de driver -- se trata IGUAL que 'no encontrada' (null), sin oraculo de enumeracion, nunca propaga la excepcion", async () => {
    const cliente = {
      preguntaSugerida: { findUnique: vi.fn().mockRejectedValue(new Error("invalid input syntax for type uuid")) },
    };

    const resultado = await obtenerPreguntaSugeridaCuradorPorId("id-malformado", cliente);

    expect(resultado).toBeNull();
  });
});

describe("transicionarPreguntaSugeridaCurador", () => {
  function crearTx(opciones: { pregunta: { id: string; estado: string } | null; conteoUpdate?: number }) {
    return {
      preguntaSugerida: {
        findUnique: vi.fn().mockResolvedValue(opciones.pregunta),
        updateMany: vi.fn().mockResolvedValue({ count: opciones.conteoUpdate ?? 1 }),
      },
    };
  }

  it("8. transicion valida -- updateMany condicionado al estado observado, curadorId asignado, estadoAnterior/estadoNuevo correctos", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" } });

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "preg-1",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toMatchObject({
      ok: true,
      pregunta: { id: "preg-1", estadoAnterior: "RECIBIDA", estadoNuevo: "AGRUPADA", curadorId: "curador-1" },
    });
    if (resultado.ok) expect(resultado.pregunta.estadoCambiadoEn).toBeInstanceOf(Date);
    expect(tx.preguntaSugerida.updateMany).toHaveBeenCalledWith({
      where: { id: "preg-1", estado: "RECIBIDA" },
      data: { estado: "AGRUPADA", estadoCambiadoEn: expect.any(Date), curadorId: "curador-1" },
    });
  });

  it("9. pregunta inexistente -- 404 generico, nunca llama updateMany", async () => {
    const tx = crearTx({ pregunta: null });

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "preg-inexistente",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
  });

  it("10. id con formato invalido a nivel de driver en la transicion -- se trata igual que 'no encontrada' (404), fail-closed", async () => {
    const tx = {
      preguntaSugerida: {
        findUnique: vi.fn().mockRejectedValue(new Error("invalid input syntax for type uuid")),
        updateMany: vi.fn(),
      },
    };

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "id-malformado",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
  });

  it("11. transicion al MISMO estado rechazada -- 409 TRANSICION_INVALIDA, nunca llama updateMany", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "CANDIDATA" } });

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "preg-1",
      estadoNuevo: "CANDIDATA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    expect(tx.preguntaSugerida.updateMany).not.toHaveBeenCalled();
  });

  it("12. carrera concurrente -- updateMany devuelve count=0 (otro curador o el investigador vía /api/follow-ups ya cambio el estado) -- 409 CONFLICTO_CONCURRENCIA, no persiste un estadoAnterior falso", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" }, conteoUpdate: 0 });

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "preg-1",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado).toEqual({ ok: false, codigoHttp: 409, motivo: "CONFLICTO_CONCURRENCIA" });
  });

  it("13. la fila devuelta en exito nunca expone mas campos que el shape cerrado PreguntaSugeridaTransicionada", async () => {
    const tx = crearTx({ pregunta: { id: "preg-1", estado: "RECIBIDA" } });

    const resultado = await transicionarPreguntaSugeridaCurador(tx, {
      curadorId: "curador-1",
      preguntaSugeridaId: "preg-1",
      estadoNuevo: "AGRUPADA",
    });

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(Object.keys(resultado.pregunta).sort()).toEqual(
        ["curadorId", "estadoAnterior", "estadoCambiadoEn", "estadoNuevo", "id"].sort(),
      );
    }
  });
});
