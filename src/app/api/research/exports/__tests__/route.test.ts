// Pruebas -- POST /api/research/exports (S11-18 de la matriz v12). No
// reimplementa las pruebas de auth/idempotencia/reintento/encolado de
// api/research/datasets/[version]/export/route.ts (esas ya existen y no
// cambiaron) -- esta suite prueba SOLO lo que este wrapper agrega: la
// extraccion de datasetVersion del body y su paso como context.params.
import { describe, expect, it, vi, beforeEach } from "vitest";

const postDelegadoMock = vi.fn();
vi.mock("@/app/api/research/datasets/[version]/export/route", () => ({
  POST: (...args: unknown[]) => postDelegadoMock(...args),
}));

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/research/exports", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", "content-length": String(JSON.stringify(body).length) },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  postDelegadoMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 202 }));
});

describe("POST /research/exports -- extraccion de datasetVersion", () => {
  it("pasa datasetVersion como context.params.version (string) a la ruta delegada", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest({ datasetVersion: 3, formato: "csv", proposito: "estudio" }));

    expect(postDelegadoMock).toHaveBeenCalledTimes(1);
    const [, contexto] = postDelegadoMock.mock.calls[0]!;
    await expect((contexto as { params: Promise<{ version: string }> }).params).resolves.toEqual({ version: "3" });
  });

  it("el body reenviado nunca incluye datasetVersion (el schema delegado es .strict())", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest({ datasetVersion: 3, formato: "csv", proposito: "estudio" }));

    const [solicitudDelegada] = postDelegadoMock.mock.calls[0]! as [Request, unknown];
    const cuerpoDelegado = await solicitudDelegada.json();
    expect(cuerpoDelegado).toEqual({ formato: "csv", proposito: "estudio" });
  });

  it("elimina content-length del header reenviado", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest({ datasetVersion: 3, formato: "csv", proposito: "estudio" }));

    const [solicitudDelegada] = postDelegadoMock.mock.calls[0]! as [Request, unknown];
    expect(solicitudDelegada.headers.get("content-length")).toBeNull();
  });

  it("sin datasetVersion en el body -> CUERPO_INVALIDO 400, nunca delega", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ formato: "csv", proposito: "estudio" }));

    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("CUERPO_INVALIDO");
    expect(postDelegadoMock).not.toHaveBeenCalled();
  });

  it("body no es JSON -> CUERPO_INVALIDO 400, nunca delega", async () => {
    const { POST } = await import("../route");
    const request = new Request("http://localhost/api/research/exports", {
      method: "POST",
      body: "esto no es json",
      headers: { "content-type": "application/json" },
    });
    const respuesta = await POST(request);

    expect(respuesta.status).toBe(400);
    expect(postDelegadoMock).not.toHaveBeenCalled();
  });

  it("body demasiado grande -> 413, nunca delega", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ datasetVersion: 3, formato: "csv", proposito: "a".repeat(20_000) }));

    expect(respuesta.status).toBe(413);
    expect(postDelegadoMock).not.toHaveBeenCalled();
  });

  it("devuelve exactamente la respuesta de la ruta delegada", async () => {
    postDelegadoMock.mockResolvedValue(new Response(JSON.stringify({ ok: false, error: "DATASET_NO_DISPONIBLE" }), { status: 404 }));
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest({ datasetVersion: 999, formato: "csv", proposito: "estudio" }));

    expect(respuesta.status).toBe(404);
    expect(await respuesta.json()).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
  });
});
