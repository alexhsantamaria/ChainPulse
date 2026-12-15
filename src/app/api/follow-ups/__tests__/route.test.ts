// Pruebas -- POST /api/follow-ups (Incremento 6, PR6).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const registrarSeguimientoMock = vi.fn();
vi.mock("@/infra/investigacion/seguimientoPregunta", () => ({
  registrarSeguimientoPreguntaSugerida: (...args: unknown[]) => registrarSeguimientoMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function construirRequest(body: string, conOrigen = true): Request {
  return new Request("https://plataforma.example.com/api/follow-ups", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
});

describe("POST /api/follow-ups", () => {
  it("6a. sin sesion -- 401, nunca llama a registrarSeguimientoPreguntaSugerida", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x" })));

    expect(respuesta.status).toBe(401);
    expect(registrarSeguimientoMock).not.toHaveBeenCalled();
  });

  it("6b. rol ADMINISTRADOR_PLATAFORMA/CURADOR_METODOLOGICO -- 403 (requireInvestigadorRuta ya lo filtra)", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x" })));

    expect(respuesta.status).toBe(403);
    expect(registrarSeguimientoMock).not.toHaveBeenCalled();
  });

  it("7. campos privilegiados en el body (investigadorId/estadoAnterior/createdAt/curadorId) -- 400, Zod estricto rechaza, nunca llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(
        JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x", investigadorId: "otro-usuario", curadorId: "curador-1" }),
      ),
    );

    expect(respuesta.status).toBe(400);
    expect(registrarSeguimientoMock).not.toHaveBeenCalled();
  });

  it("nota vacia tras trim -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "   " })));

    expect(respuesta.status).toBe(400);
    expect(registrarSeguimientoMock).not.toHaveBeenCalled();
  });

  it("estadoNuevo fuera del catalogo -- 400", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x", estadoNuevo: "NO_EXISTE" })),
    );

    expect(respuesta.status).toBe(400);
  });

  it("(I6-19) veredicto fuera del catalogo -- 400, nunca llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x", veredicto: "TAL_VEZ" })),
    );

    expect(respuesta.status).toBe(400);
    expect(registrarSeguimientoMock).not.toHaveBeenCalled();
  });

  it("payload excesivo -- 413", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("a".repeat(10_001)));

    expect(respuesta.status).toBe(413);
  });

  it("solicitud valida -- 201, cuerpo cerrado sin investigadorId", async () => {
    registrarSeguimientoMock.mockResolvedValue({
      ok: true,
      seguimiento: {
        id: "seg-1",
        preguntaSugeridaId: "preg-1",
        estadoAnterior: null,
        estadoNuevo: null,
        veredicto: null,
        createdAt: new Date("2026-12-06T00:00:00.000Z"),
      },
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x" })));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(cuerpo.seguimiento).not.toHaveProperty("investigadorId");
    expect(Object.keys(cuerpo.seguimiento).sort()).toEqual(
      ["createdAt", "estadoAnterior", "estadoNuevo", "id", "preguntaSugeridaId", "veredicto"].sort(),
    );
  });

  it("(I6-19) veredicto valido -- se pasa a la capa de infra y vuelve en la respuesta", async () => {
    registrarSeguimientoMock.mockResolvedValue({
      ok: true,
      seguimiento: {
        id: "seg-1",
        preguntaSugeridaId: "preg-1",
        estadoAnterior: null,
        estadoNuevo: null,
        veredicto: "CONFIRMA",
        createdAt: new Date("2026-12-15T00:00:00.000Z"),
      },
    });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "La evaluacion lo confirma.", veredicto: "CONFIRMA" })),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(201);
    expect(registrarSeguimientoMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ veredicto: "CONFIRMA" }),
    );
    expect(cuerpo.seguimiento.veredicto).toBe("CONFIRMA");
  });

  it("5. pregunta inexistente -- 404 generico propagado desde la capa de infra", async () => {
    registrarSeguimientoMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "PREGUNTA_NO_ENCONTRADA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "no-existe", nota: "x" })));

    expect(respuesta.status).toBe(404);
  });

  it("4. transicion al mismo estado -- 409 propagado", async () => {
    registrarSeguimientoMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "TRANSICION_INVALIDA" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x", estadoNuevo: "AGRUPADA" })),
    );

    expect(respuesta.status).toBe(409);
  });

  it("origen no permitido -- 403 antes de tocar sesion", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      new Request("https://plataforma.example.com/api/follow-ups", {
        method: "POST",
        body: JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x" }),
        headers: { "content-type": "application/json", origin: "https://sitio-ajeno.example.com" },
      }),
    );

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    registrarSeguimientoMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ preguntaSugeridaId: "preg-1", nota: "x" })));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
