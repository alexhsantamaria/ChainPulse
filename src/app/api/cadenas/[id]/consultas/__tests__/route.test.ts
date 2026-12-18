// Pruebas -- POST /api/cadenas/[id]/consultas (S11-13 de la matriz v12).
// No reimplementa las pruebas de autorizacion/rate-limit/latencia de
// api/consultas/ejecutar/route.ts (esas ya existen y no cambiaron) --
// esta suite prueba SOLO lo que este wrapper agrega: el reensamblado del
// body con cadenaId desde el PATH.
import { describe, expect, it, vi, beforeEach } from "vitest";

const postDelegadoMock = vi.fn();
vi.mock("@/app/api/consultas/ejecutar/route", () => ({
  POST: (...args: unknown[]) => postDelegadoMock(...args),
}));

function construirRequest(id: string, body: unknown, extraHeaders: Record<string, string> = {}): { request: Request; contexto: { params: Promise<{ id: string }> } } {
  const cuerpo = JSON.stringify(body);
  return {
    request: new Request(`http://localhost/api/cadenas/${id}/consultas`, {
      method: "POST",
      body: cuerpo,
      headers: { "content-type": "application/json", "content-length": String(cuerpo.length), ...extraHeaders },
    }),
    contexto: { params: Promise.resolve({ id }) },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  postDelegadoMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
});

describe("POST /cadenas/:id/consultas -- reensamblado del body", () => {
  it("inyecta cadenaId de la URL en el body antes de delegar", async () => {
    const { POST } = await import("../route");
    const { request, contexto } = construirRequest("cadena-1", { catalogoId: "otif_caida" });
    await POST(request, contexto);

    expect(postDelegadoMock).toHaveBeenCalledTimes(1);
    const solicitudDelegada = postDelegadoMock.mock.calls[0]![0] as Request;
    const cuerpoDelegado = await solicitudDelegada.json();
    expect(cuerpoDelegado).toEqual({ catalogoId: "otif_caida", cadenaId: "cadena-1" });
  });

  it("el cadenaId de la URL gana si el body tambien trae uno distinto", async () => {
    const { POST } = await import("../route");
    const { request, contexto } = construirRequest("cadena-de-la-url", { catalogoId: "otif_caida", cadenaId: "otra-cadena" });
    await POST(request, contexto);

    const solicitudDelegada = postDelegadoMock.mock.calls[0]![0] as Request;
    const cuerpoDelegado = await solicitudDelegada.json();
    expect(cuerpoDelegado.cadenaId).toBe("cadena-de-la-url");
  });

  it("elimina content-length del header reenviado (el body cambio de tamaño)", async () => {
    const { POST } = await import("../route");
    const { request, contexto } = construirRequest("cadena-1", { catalogoId: "otif_caida" });
    await POST(request, contexto);

    const solicitudDelegada = postDelegadoMock.mock.calls[0]![0] as Request;
    expect(solicitudDelegada.headers.get("content-length")).toBeNull();
  });

  it("body demasiado grande -> 413, nunca delega", async () => {
    const { POST } = await import("../route");
    const cuerpoEnorme = "a".repeat(2_000_000);
    const { request, contexto } = construirRequest("cadena-1", { catalogoId: "otif_caida", nota: cuerpoEnorme });
    const respuesta = await POST(request, contexto);

    expect(respuesta.status).toBe(413);
    expect(postDelegadoMock).not.toHaveBeenCalled();
  });

  it("body invalido (no JSON) -> 400, nunca delega", async () => {
    const { POST } = await import("../route");
    const contexto = { params: Promise.resolve({ id: "cadena-1" }) };
    const request = new Request("http://localhost/api/cadenas/cadena-1/consultas", {
      method: "POST",
      body: "esto no es json",
      headers: { "content-type": "application/json" },
    });
    const respuesta = await POST(request, contexto);

    expect(respuesta.status).toBe(400);
    expect(postDelegadoMock).not.toHaveBeenCalled();
  });

  it("devuelve exactamente la respuesta de la ruta delegada", async () => {
    postDelegadoMock.mockResolvedValue(new Response(JSON.stringify({ ok: false, error: "PERMISO_DENEGADO" }), { status: 403 }));
    const { POST } = await import("../route");
    const { request, contexto } = construirRequest("cadena-1", { catalogoId: "otif_caida" });
    const respuesta = await POST(request, contexto);

    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toEqual({ ok: false, error: "PERMISO_DENEGADO" });
  });
});
