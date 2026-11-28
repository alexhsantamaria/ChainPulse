// Unitarias (SIN Postgres real) -- previsualizarObservacionStockoutConZona()
// y confirmarObservacionStockout() (persistir.ts). Mockea tenantClient()
// y el cliente base de Prisma -- mismo criterio y mismo motivo que
// src/infra/kpis/otifProveedor/__tests__/persistir.test.ts (Prisma Client
// generado en este Mac esta desactualizado, 403 contra
// binaries.prisma.sh -- limitacion de red ya documentada en todo el
// repositorio).
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({
  EstadoDato: { DECLARADO: "DECLARADO", INFERIDO: "INFERIDO", VERIFICADO: "VERIFICADO" },
}));

vi.mock("@/infra/log", () => ({ logError: vi.fn() }));

const definicionKpiFindFirstMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: { definicionKpi: { findFirst: (...args: unknown[]) => definicionKpiFindFirstMock(...args) } },
}));

const cadenaFindUniqueMock = vi.fn();
const observacionKpiFindUniqueMock = vi.fn();
const observacionKpiUpsertMock = vi.fn();
const tenantClientMock = vi.fn((empresaId: string) => ({
  __empresaId: empresaId,
  cadena: { findUnique: (...args: unknown[]) => cadenaFindUniqueMock(...args) },
  observacionKpi: {
    findUnique: (...args: unknown[]) => observacionKpiFindUniqueMock(...args),
    upsert: (...args: unknown[]) => observacionKpiUpsertMock(...args),
  },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: (empresaId: string) => tenantClientMock(empresaId) }));

import { previsualizarObservacionStockoutConZona, confirmarObservacionStockout } from "../persistir";

const PERIODO = { periodoInicio: "2026-11-01", periodoFin: "2026-11-30" };
const DEFINICION_KPI_ID = "def-stockout-1";
const FILA_VALIDA = { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2026-11-15", stockDisponible: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  definicionKpiFindFirstMock.mockResolvedValue({ id: DEFINICION_KPI_ID, zonaHoraria: "America/Lima" });
  cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: null });
  // Por defecto, NINGUNA observacion existente -- la mayoria de las
  // pruebas de este archivo ejercitan el camino "observacion nueva"
  // (resuelve desde Cadena/DefinicionKpi). Las pruebas de "zona historica
  // inmutable" (mas abajo) sobreescriben esto explicitamente para simular
  // una fila ya persistida.
  observacionKpiFindUniqueMock.mockResolvedValue(null);
  observacionKpiUpsertMock.mockImplementation(async (args: { where: unknown }) => ({ id: `obs-${JSON.stringify(args.where)}` }));
});

describe("resolucion de zona -- cadena-especifica", () => {
  it("usa cadena.zonaHoraria cuando esta presente y es valida, en vez del fallback de DefinicionKpi", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Bogota");
  });
});

describe("resolucion de zona -- fallback a DefinicionKpi", () => {
  it("cadena.zonaHoraria null -> usa definicionKpi.zonaHoraria", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: null });
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Lima");
  });
});

describe("resolucion de zona -- invalida / ausente", () => {
  it("cadena.zonaHoraria presente pero invalida -> ZONA_HORARIA_NO_CONFIGURADA, NUNCA cae al fallback", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "-05:00" });
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
  });

  it("ninguna fuente es valida (cadena null + definicionKpi invalida) -> ZONA_HORARIA_NO_CONFIGURADA", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: null });
    definicionKpiFindFirstMock.mockResolvedValue({ id: DEFINICION_KPI_ID, zonaHoraria: "EST" });
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
  });
});

describe("CADENA_INEXISTENTE / DEFINICION_KPI_NO_DISPONIBLE", () => {
  it("cadena no encontrada para el tenant -> CADENA_INEXISTENTE, nunca llega a buscar DefinicionKpi", async () => {
    cadenaFindUniqueMock.mockResolvedValue(null);
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-inexistente", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "CADENA_INEXISTENTE" });
    expect(definicionKpiFindFirstMock).not.toHaveBeenCalled();
  });

  it("DefinicionKpi STOCKOUT no publicada -> DEFINICION_KPI_NO_DISPONIBLE", async () => {
    definicionKpiFindFirstMock.mockResolvedValue(null);
    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" });
  });
});

describe("aislamiento de tenant (RNF1 capa 1)", () => {
  it("usa tenantClient(empresaId DE LA SESION) -- nunca un empresaId distinto", async () => {
    await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-aislada-7" },
    );
    expect(tenantClientMock).toHaveBeenCalledWith("empresa-aislada-7");
  });
});

describe("confirmarObservacionStockout -- persistencia de la zona efectiva", () => {
  it("el upsert incluye zonaHorariaReferencia igual a la zona efectiva resuelta", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    const resultado = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    const [args] = observacionKpiUpsertMock.mock.calls[0] as [{ create: Record<string, unknown>; update: Record<string, unknown> }];
    expect(args.create.zonaHorariaReferencia).toBe("America/Bogota");
    expect(args.update.zonaHorariaReferencia).toBe("America/Bogota");
  });

  it("where del upsert usa cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente -- misma clave de idempotencia que OTIF/Lead time", async () => {
    await confirmarObservacionStockout({ modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA }, { empresaId: "empresa-1" });
    const [args] = observacionKpiUpsertMock.mock.calls[0] as [{ where: { cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: Record<string, unknown> } }];
    const clave = args.where.cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente;
    expect(clave.cadenaId).toBe("cadena-1");
    expect(clave.definicionKpiId).toBe(DEFINICION_KPI_ID);
    expect(clave.fuente).toBe("manual");
  });

  it("zona invalida -> nunca llega a llamar upsert", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "EST" });
    const resultado = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
    expect(observacionKpiUpsertMock).not.toHaveBeenCalled();
  });
});

describe("confirmarObservacionStockout -- historico inmutable ante un cambio posterior de zona", () => {
  it("confirmar una observacion de un periodo/cadena NUNCA toca el upsert de una confirmacion anterior de otro periodo -- cada llamada es independiente", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", periodoInicio: "2026-10-01", periodoFin: "2026-10-31", fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    const primeraLlamada = observacionKpiUpsertMock.mock.calls[0]?.[0] as { where: unknown };

    // La cadena cambia de zona DESPUES de esa primera confirmacion.
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Lima" });
    await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", periodoInicio: "2026-11-01", periodoFin: "2026-11-30", fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    const segundaLlamada = observacionKpiUpsertMock.mock.calls[1]?.[0] as { where: unknown; create: Record<string, unknown> };

    // Confirma periodos DISTINTOS -- la primera fila (octubre, Bogota)
    // nunca se vuelve a tocar; la segunda (noviembre) usa la zona NUEVA.
    // Esta prueba demuestra el limite exacto de "historico inmutable":
    // cada upsert es una llamada independiente con su propio `where` de
    // periodo -- un cambio de zona NUNCA reescribe, en esta misma
    // ejecucion, el upsert ya hecho para el periodo anterior.
    expect(observacionKpiUpsertMock).toHaveBeenCalledTimes(2);
    expect(primeraLlamada.where).not.toEqual(segundaLlamada.where);
    expect(segundaLlamada.create.zonaHorariaReferencia).toBe("America/Lima");
  });

  // CORRECCION (Alex, 2026-11-28, segunda ronda de revision): la prueba
  // que ocupaba este lugar afirmaba (de forma incorrecta) que reconfirmar
  // la MISMA observacion actualizaba zonaHorariaReferencia a la zona
  // VIGENTE de la cadena -- Alex corrigio ese criterio explicitamente,
  // ver el comentario de cabecera de confirmarObservacionStockout() en
  // persistir.ts. Las pruebas de abajo fijan el comportamiento CORRECTO.
  it("crea con America/Lima; la cadena cambia de zona despues; previsualizar y reconfirmar la MISMA observacion conservan America/Lima (nunca la zona nueva)", async () => {
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Lima" });
    const creada = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(creada.ok).toBe(true);
    if (!creada.ok) throw new Error("se esperaba ok:true");
    expect(creada.zonaHorariaEfectiva).toBe("America/Lima");

    // La cadena cambia de zona DESPUES de la primera confirmacion. A
    // partir de aca la observacion YA existe -- se simula la busqueda por
    // clave unica que resolverContextoStockout() hace en persistir.ts
    // devolviendo la zona historica ya persistida (America/Lima).
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    observacionKpiFindUniqueMock.mockResolvedValue({ zonaHorariaReferencia: "America/Lima" });

    const previsualizada = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(previsualizada.ok).toBe(true);
    if (!previsualizada.ok) throw new Error("se esperaba ok:true");
    expect(previsualizada.zonaHorariaEfectiva).toBe("America/Lima");

    const reconfirmada = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(reconfirmada.ok).toBe(true);
    if (!reconfirmada.ok) throw new Error("se esperaba ok:true");
    expect(reconfirmada.zonaHorariaEfectiva).toBe("America/Lima");

    const [args] = observacionKpiUpsertMock.mock.calls[observacionKpiUpsertMock.mock.calls.length - 1] as [
      { update: Record<string, unknown> },
    ];
    expect(args.update.zonaHorariaReferencia).toBe("America/Lima");
  });

  it("calcula usando la zona HISTORICA conservada, no la configuracion vigente de la cadena -- demostrado con una fecha de corte que solo es representable en la zona historica", async () => {
    // 2011-12-30 no existe en Pacific/Apia (salto historico de linea de
    // fecha -- ver declarar.test.ts) pero SI existe en America/Lima. Si
    // esta llamada usara la zona NUEVA de la cadena (Pacific/Apia) en vez
    // de la historica conservada (America/Lima), construirFilaStockout()
    // rechazaria la fila (DATOS_INVALIDOS) -- que la previsualizacion
    // tenga EXITO demuestra que el calculo usa la zona conservada, no la
    // vigente (no solo que el STRING devuelto coincide).
    const filaSaltoFecha = { sku: "SKU-1", ubicacion: "U1", fechaCorte: "2011-12-30", stockDisponible: 5 };

    observacionKpiFindUniqueMock.mockResolvedValue({ zonaHorariaReferencia: "America/Lima" });
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "Pacific/Apia" });

    const resultado = await previsualizarObservacionStockoutConZona(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: filaSaltoFecha },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true (la zona historica America/Lima SI representa 2011-12-30)");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Lima");
    expect(resultado.resultado.filasEvaluadas).toBe(1);
  });

  it("una observacion NUEVA (sin fila existente para esa clave) SI usa la configuracion vigente de la cadena", async () => {
    observacionKpiFindUniqueMock.mockResolvedValue(null);
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    const resultado = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Bogota");
  });

  it("una fila HEREDADA con zonaHorariaReferencia null adopta la zona vigente en su primera confirmacion Stockout", async () => {
    observacionKpiFindUniqueMock.mockResolvedValue({ zonaHorariaReferencia: null });
    cadenaFindUniqueMock.mockResolvedValue({ zonaHoraria: "America/Bogota" });
    const resultado = await confirmarObservacionStockout(
      { modo: "manual", cadenaId: "cadena-1", ...PERIODO, fila: FILA_VALIDA },
      { empresaId: "empresa-1" },
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error("se esperaba ok:true");
    expect(resultado.zonaHorariaEfectiva).toBe("America/Bogota");
  });
});
