// Pruebas -- POST /api/public/derechos/confirmar (RF24 PR-B). Mismo
// criterio de uniformidad que ../solicitar/__tests__/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const queryRawMock = vi.fn();
vi.mock("@/infra/prisma/client", () => ({ prisma: { $queryRaw: (...args: unknown[]) => queryRawMock(...args) } }));

const registrarIntentoMock = vi.fn();
vi.mock("@/infra/rateLimit/limiteTasa", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/rateLimit/limiteTasa")>();
  return { ...actual, registrarIntento: (...args: unknown[]) => registrarIntentoMock(...args) };
});

function construirRequest(body: string): Request {
  return new Request("http://localhost/api/public/derechos/confirmar", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
  });
}

const BODY_VALIDO = JSON.stringify({ token: "un-token-cualquiera-base64url" });

beforeEach(() => {
  vi.clearAllMocks();
  process.env.HUELLA_ORIGEN_SALT = "salto-pruebas-no-real";
  registrarIntentoMock.mockResolvedValue({ contador: 1, permitido: true, buckets: [] });
  queryRawMock.mockResolvedValue([{ procesada: true }]);
});

describe("POST /api/public/derechos/confirmar", () => {
  it("token valido -- 200 { ok: true }", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
  });

  it("token invalido/expirado/ya usado (procesada=false) -- MISMA respuesta 200 { ok: true }", async () => {
    queryRawMock.mockResolvedValue([{ procesada: false }]);
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
  });

  it("limite de tasa por origen alcanzado -- MISMA respuesta 200 { ok: true }, nunca 429", async () => {
    registrarIntentoMock.mockResolvedValue({ contador: 99, permitido: false, buckets: [] });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("nunca envia el token en claro a la funcion SQL -- solo su hash", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest(BODY_VALIDO));
    const valoresPasados = queryRawMock.mock.calls[0]!.slice(1) as string[];
    expect(valoresPasados).not.toContain("un-token-cualquiera-base64url");
    expect(valoresPasados[0]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("body invalido (sin token) -- 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(JSON.stringify({})));
    expect(respuesta.status).toBe(400);
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest("{ esto no es json"));
    expect(respuesta.status).toBe(400);
  });

  it("error interno real -- 500 generico, sin filtrar detalle", async () => {
    queryRawMock.mockRejectedValue(new Error("detalle sensible interno"));
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle sensible interno");
  });
});
