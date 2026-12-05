// Pruebas -- POST /api/question-suggestions (Incremento 6, PR5).
import { describe, expect, it, vi, beforeEach } from "vitest";

// El primer import dinamico de una ruta (next/server + zod + @sentry/nextjs bajo esbuild) puede tardar mas que el timeout por defecto de un test (5s) en este sandbox -- mismo patron de flakiness ya documentado en .../evaluations/[id]/complete/__tests__/route.test.ts. Un testTimeout mas generoso para TODO el archivo (en vez de un beforeAll con su propio hookTimeout, que solo mueve el problema) cubre ese costo sin esconder un cuelgue real: las pruebas siguientes, con el modulo ya cargado, corren en milisegundos.
vi.setConfig({ testTimeout: 20_000 });

const createMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({ prisma: { preguntaSugerida: { create: (...args: unknown[]) => createMock(...args) } } }));

const registrarIntentoMock = vi.fn();
vi.mock("@/infra/rateLimit/limiteTasa", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/rateLimit/limiteTasa")>();
  return { ...actual, registrarIntento: (...args: unknown[]) => registrarIntentoMock(...args) };
});

function construirRequest(body: string): Request {
  return new Request("http://localhost/api/question-suggestions", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Mismo patron que src/app/api/consultas/ejecutar/__tests__/route.test.ts:
  // hashHuellaOrigen() (real, no mockeado aqui) exige esta variable.
  process.env.HUELLA_ORIGEN_SALT = "salto-pruebas-no-real";
  registrarIntentoMock.mockResolvedValue({ contador: 1, permitido: true, buckets: [] });
});

describe("POST /api/question-suggestions", () => {
  it("body valido -- crea la sugerencia y responde 201 con estado RECIBIDA", async () => {
    createMock.mockResolvedValue({ id: "sugerencia-1", estado: "RECIBIDA" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ texto: "Nos falta preguntar sobre backups.", razon: "RIESGO" })),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo).toEqual({ ok: true, id: "sugerencia-1", estado: "RECIBIDA" });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ texto: "Nos falta preguntar sobre backups.", razon: "RIESGO" }),
      }),
    );
  });

  it("nunca acepta estado/curadorId/contextoSnapshot del cliente -- el payload solo llega con los campos del schema", async () => {
    createMock.mockResolvedValue({ id: "sugerencia-1", estado: "RECIBIDA" });
    const { POST } = await import("../route");

    await POST(
      construirRequest(
        JSON.stringify({
          texto: "Intento de inyectar estado",
          razon: "OTRA",
          estado: "APROBADA",
          curadorId: "curador-ajeno",
          contextoSnapshot: { hackeado: true },
        }),
      ),
    );

    const llamada = createMock.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(llamada.data).not.toHaveProperty("estado");
    expect(llamada.data).not.toHaveProperty("curadorId");
    expect(llamada.data).not.toHaveProperty("contextoSnapshot");
  });

  it("body invalido (razon fuera del catalogo) -- 400, no llama a create()", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ texto: "x", razon: "NO_EXISTE" })));

    expect(respuesta.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("body invalido (texto vacio) -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ texto: "", razon: "RIESGO" })));

    expect(respuesta.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400, no llama a create()", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("{ esto no es json"));

    expect(respuesta.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("payload excesivo (> 10 KB) -- 413, ni siquiera intenta parsear JSON", async () => {
    const { POST } = await import("../route");
    const textoEnorme = "a".repeat(10_001);

    const respuesta = await POST(construirRequest(textoEnorme));

    expect(respuesta.status).toBe(413);
    expect(createMock).not.toHaveBeenCalled();
    expect(registrarIntentoMock).not.toHaveBeenCalled();
  });

  it("limite de tasa excedido -- 429, no llama a create()", async () => {
    registrarIntentoMock.mockResolvedValue({ contador: 99, permitido: false, buckets: [] });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ texto: "x", razon: "RIESGO" })));

    expect(respuesta.status).toBe(429);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("fallo al crear -- 500 generico, sin filtrar detalle del error", async () => {
    createMock.mockRejectedValue(new Error("conexion caida con detalle sensible interno"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ texto: "x", razon: "RIESGO" })));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("conexion caida con detalle sensible interno");
  });

  it("campos minimos opcionales (rolSugerido/decisionAyuda/evaluacionExpresV2Id) se aceptan cuando vienen", async () => {
    createMock.mockResolvedValue({ id: "sugerencia-2", estado: "RECIBIDA" });
    const { POST } = await import("../route");

    await POST(
      construirRequest(
        JSON.stringify({
          texto: "Deberiamos preguntar por el plan de contingencia.",
          razon: "DEPENDENCIA",
          rolSugerido: "Gerente de operaciones",
          decisionAyuda: "Decidir si activar el plan B",
          evaluacionExpresV2Id: "eval-123",
        }),
      ),
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rolSugerido: "Gerente de operaciones",
          decisionAyuda: "Decidir si activar el plan B",
          evaluacionExpresV2Id: "eval-123",
        }),
      }),
    );
  });
});
