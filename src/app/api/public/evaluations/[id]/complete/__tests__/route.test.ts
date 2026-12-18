// Pruebas — POST .../complete (RF21/RF22, idempotente). I2-34: confirma
// que esta ruta sigue devolviendo Macro puro (sin sourceQuestionIds ni
// ruleVersion) en ambas ramas, incluso cuando detalleDesbloqueado ya es
// true -- esta ruta nunca debe filtrar Detalle. Mismo criterio de mock
// que src/app/api/kpis/otif/observaciones/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const findUniqueMock = vi.fn();
const findFirstMock = vi.fn();
const transactionMock = vi.fn();
// RF24/PR-C: consentimientoExpres.findFirst, usado por
// verificarAccesoPublicoVigente (src/infra/public/accesoPublicoVigente.ts).
const consentimientoFindFirstMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({
  prisma: {
    evaluacionExpresV2: { findUnique: (...args: unknown[]) => findUniqueMock(...args) },
    respuesta: { findFirst: (...args: unknown[]) => findFirstMock(...args) },
    consentimientoExpres: { findFirst: (...args: unknown[]) => consentimientoFindFirstMock(...args) },
    $transaction: (...args: unknown[]) => transactionMock(...args),
  },
}));

const calcularDiagnosticoV2Mock = vi.fn();
vi.mock("@/engine/v2", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/engine/v2")>();
  return { ...actual, calcularDiagnosticoV2: (...args: unknown[]) => calcularDiagnosticoV2Mock(...args) };
});

const construirRespuestasV2Mock = vi.fn();
vi.mock("@/infra/public/construirRespuestasV2", () => ({
  construirRespuestasV2: (...args: unknown[]) => construirRespuestasV2Mock(...args),
}));

const persistirHallazgosMock = vi.fn();
vi.mock("@/infra/public/persistirHallazgos", () => ({
  persistirHallazgos: (...args: unknown[]) => persistirHallazgosMock(...args),
}));

function construirHallazgo(dimension: string, codigos: string[]) {
  return {
    id: `h-${dimension}`,
    dimension,
    estadoCategoria: "estado-de-prueba",
    enunciado: `enunciado-${dimension}`,
    estadoEvidencia: "DECLARADO",
    coberturaConfianza: 0.5,
    evidenciaFaltante: [],
    siguienteVerificacion: null,
    ruleVersion: "v2-preliminary",
    contextoSnapshot: { preguntaCodigos: codigos },
  };
}

const HALLAZGOS = [
  construirHallazgo("ALINEACION", ["Q1", "Q2", "Q3"]),
  construirHallazgo("COORDINACION", ["Q4"]),
  construirHallazgo("INTEGRACION", ["Q5"]),
  construirHallazgo("EVIDENCIA", ["Q6"]),
  construirHallazgo("RESILIENCIA", ["Q7"]),
];

function expectMacroPuro(hallazgos: Array<Record<string, unknown>>) {
  expect(hallazgos).toHaveLength(5);
  for (const h of hallazgos) {
    expect(h).not.toHaveProperty("sourceQuestionIds");
    expect(h).not.toHaveProperty("ruleVersion");
    expect(Object.keys(h).sort()).toEqual(["dimension", "status", "statement"].sort());
  }
}

function construirRequest(): Request {
  return new Request("http://localhost/x", { method: "POST", body: "{}" });
}

beforeEach(() => {
  vi.clearAllMocks();
  findFirstMock.mockResolvedValue(null);
  // RF24/PR-C: por defecto nunca hubo consentimiento -- la ausencia nunca
  // se trata como retiro (Seccion 10).
  consentimientoFindFirstMock.mockResolvedValue(null);
});

describe("POST /complete -- I2-34: siempre Macro puro, aun con detalleDesbloqueado=true", () => {
  it("rama idempotente (ya completada, detalleDesbloqueado=true): respuesta Macro pura", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [] },
      respuestas: [],
      hallazgos: HALLAZGOS,
      detalleDesbloqueado: true,
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });
    const body = await respuesta.json();
    expect(body.yaCompletada).toBe(true);
    expectMacroPuro(body.hallazgos);
  });

  it("rama recien creada: respuesta Macro pura", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [] },
      respuestas: [],
      hallazgos: [],
      detalleDesbloqueado: false,
      // Ampliacion de filtros de Investigacion (I6-14/I6-21/I6-23,
      // 2026-12-15): la ruta ahora tambien lee periodoInicio para armar
      // el bucket trimestral del contexto -- sin esto, calcularPeriodoTrimestral
      // lanza sobre un Date undefined y la rama atrapa el error (500), no
      // lo que esta prueba quiere ejercitar.
      periodoInicio: new Date("2026-10-01T00:00:00.000Z"),
    });
    construirRespuestasV2Mock.mockReturnValue({ respuestasV2: [], respuestaIdPorCodigo: {}, preguntasFaltantes: [] });
    calcularDiagnosticoV2Mock.mockReturnValue([]);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
    persistirHallazgosMock.mockResolvedValue(HALLAZGOS);

    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });
    const body = await respuesta.json();
    expect(body.yaCompletada).toBe(false);
    expectMacroPuro(body.hallazgos);
  });
});

// I6-24/I6-25 (2026-12-16) -- esta ruta es el UNICO lugar del sistema
// donde coexisten el texto libre de la pregunta de citas cualitativas y
// los valores identificables de la evaluacion: aqui se redacta, nunca mas
// adelante. Usa redactarTextoCita y extraerCitaCualitativaPendiente REALES
// (sin mockear) para probar la cadena completa con el codigo de
// produccion, no una reimplementacion en la prueba.
describe("POST /complete -- I6-24/I6-25: redaccion de la cita cualitativa antes de persistir", () => {
  const PREGUNTA_CITA = { id: "pv-q8", codigo: "Q8-cualitativo" };

  it("con la pregunta respondida, redacta el texto usando los valores identificables de ESTA evaluacion y lo pasa como 6to parametro a persistirHallazgos", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [PREGUNTA_CITA] },
      respuestas: [{ preguntaVersionId: "pv-q8", contextoLibre: "El proveedor Acme Corp no avisó a tiempo" }],
      hallazgos: [],
      detalleDesbloqueado: false,
      periodoInicio: new Date("2026-10-01T00:00:00.000Z"),
      empresaNombre: "Acme Corp",
      nombreCompleto: null,
      correo: null,
      telefono: null,
    });
    construirRespuestasV2Mock.mockReturnValue({ respuestasV2: [], respuestaIdPorCodigo: {}, preguntasFaltantes: [] });
    calcularDiagnosticoV2Mock.mockReturnValue([]);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
    persistirHallazgosMock.mockResolvedValue([]);

    const { POST } = await import("../route");
    await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });

    expect(persistirHallazgosMock).toHaveBeenCalledTimes(1);
    const sextoArgumento = persistirHallazgosMock.mock.calls[0]![5];
    expect(sextoArgumento).toBe("El proveedor [REDACTADO] no avisó a tiempo");
    // Nunca el texto original ni el nombre de la empresa, sin redactar, en
    // el valor que se pasa a persistencia.
    expect(sextoArgumento).not.toContain("Acme Corp");
  });

  it("sin pregunta de citas en el cuestionario, pasa null como 6to parametro (comportamiento historico sin cambios)", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [] },
      respuestas: [],
      hallazgos: [],
      detalleDesbloqueado: false,
      periodoInicio: new Date("2026-10-01T00:00:00.000Z"),
    });
    construirRespuestasV2Mock.mockReturnValue({ respuestasV2: [], respuestaIdPorCodigo: {}, preguntasFaltantes: [] });
    calcularDiagnosticoV2Mock.mockReturnValue([]);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
    persistirHallazgosMock.mockResolvedValue([]);

    const { POST } = await import("../route");
    await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });

    expect(persistirHallazgosMock.mock.calls[0]![5]).toBeNull();
  });

  it("pregunta respondida pero sin ningun valor identificable en la evaluacion (todos null) -- redacta igual (patrones genericos: email/URL/telefono), nunca lanza", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [PREGUNTA_CITA] },
      respuestas: [{ preguntaVersionId: "pv-q8", contextoLibre: "retraso de dos semanas sin explicacion" }],
      hallazgos: [],
      detalleDesbloqueado: false,
      periodoInicio: new Date("2026-10-01T00:00:00.000Z"),
      empresaNombre: null,
      nombreCompleto: null,
      correo: null,
      telefono: null,
    });
    construirRespuestasV2Mock.mockReturnValue({ respuestasV2: [], respuestaIdPorCodigo: {}, preguntasFaltantes: [] });
    calcularDiagnosticoV2Mock.mockReturnValue([]);
    transactionMock.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({}));
    persistirHallazgosMock.mockResolvedValue([]);

    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });

    expect(respuesta.status).toBe(200);
    expect(persistirHallazgosMock.mock.calls[0]![5]).toBe("retraso de dos semanas sin explicacion");
  });
});

describe("POST /complete -- RF24/PR-C: acceso revocado (Seccion 10)", () => {
  it("accesoPublicoRevocadoEn poblado -> 410 ACCESO_REVOCADO, incluso en la rama idempotente (nunca sirve hallazgos ya calculados)", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: new Date("2026-12-01T00:00:00Z"),
      cuestionarioVersion: { preguntas: [] },
      respuestas: [],
      hallazgos: HALLAZGOS,
      detalleDesbloqueado: true,
    });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(410);
    const body = await respuesta.json();
    expect(body).toEqual({ ok: false, error: "ACCESO_REVOCADO" });
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("accesoPublicoRevocadoEn null pero consentimiento vigente de DIAGNOSTICO aceptado=false -> 410 ACCESO_REVOCADO", async () => {
    findUniqueMock.mockResolvedValue({
      accesoPublicoRevocadoEn: null,
      cuestionarioVersion: { preguntas: [] },
      respuestas: [],
      hallazgos: HALLAZGOS,
      detalleDesbloqueado: true,
    });
    consentimientoFindFirstMock.mockResolvedValue({ aceptado: false });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(410);
  });

  it("evaluacion inexistente -> 404 ANTES de cualquier chequeo de acceso revocado", async () => {
    findUniqueMock.mockResolvedValue(null);
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(), { params: Promise.resolve({ id: "e1" }) });
    expect(respuesta.status).toBe(404);
    expect(consentimientoFindFirstMock).not.toHaveBeenCalled();
  });
});
