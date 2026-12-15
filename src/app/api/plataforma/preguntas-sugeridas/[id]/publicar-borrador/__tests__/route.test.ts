// Pruebas -- POST /api/plataforma/preguntas-sugeridas/[id]/publicar-borrador
// (I6-04, Opcion A, enlace de conveniencia hacia el editor de RF20).
// Mismo patron que corregir/__tests__/route.test.ts (RF20) y
// transicion/__tests__/route.test.ts (preguntas-sugeridas): origen/CSRF
// via PLATAFORMA_ORIGENES_PERMITIDOS, requireCuradorMetodologicoRuta y
// la funcion de orquestacion mockeadas por separado.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const publicarMock = vi.fn();
vi.mock("@/infra/investigacion/publicarPreguntaSugeridaComoBorrador", () => ({
  publicarPreguntaSugeridaComoBorrador: (...args: unknown[]) => publicarMock(...args),
}));

function construirRequest(conOrigen = true): Request {
  return new Request(
    "https://plataforma.example.com/api/plataforma/preguntas-sugeridas/preg-1/publicar-borrador",
    {
      method: "POST",
      body: "{}",
      headers: {
        "content-type": "application/json",
        ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
      },
    },
  );
}

function construirContext(id = "preg-1") {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  requireCuradorMock.mockResolvedValue({
    sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 },
  });
});

describe("POST /api/plataforma/preguntas-sugeridas/[id]/publicar-borrador", () => {
  it("1. origen no permitido -- 403, nunca llama a la orquestacion", async () => {
    const respuesta = await (await import("../route")).POST(construirRequest(false), construirContext());

    expect(respuesta.status).toBe(403);
    expect(publicarMock).not.toHaveBeenCalled();
  });

  it("2. sin sesion -- propaga la respuesta de requireCuradorMetodologicoRuta, nunca llama a la orquestacion", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext());

    expect(respuesta.status).toBe(401);
    expect(publicarMock).not.toHaveBeenCalled();
  });

  it("3. rol incorrecto -- 403, nunca llama a la orquestacion", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext());

    expect(respuesta.status).toBe(403);
    expect(publicarMock).not.toHaveBeenCalled();
  });

  it("4. exito -- 201 con versionId/numeroVersion, curadorId tomado de la sesion", async () => {
    publicarMock.mockResolvedValue({ ok: true, versionId: "v-nueva", numeroVersion: 6, preguntaVersionId: "pv-1" });
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext("preg-1"));

    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ ok: true, versionId: "v-nueva", numeroVersion: 6 });
    expect(publicarMock).toHaveBeenCalledWith("preg-1", "curador-1");
  });

  it("5. sugerencia inexistente -- 404, no 500", async () => {
    publicarMock.mockResolvedValue({ ok: false, motivo: "PREGUNTA_SUGERIDA_INEXISTENTE" });
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext("preg-inexistente"));

    expect(respuesta.status).toBe(404);
    expect(await respuesta.json()).toEqual({ ok: false, motivo: "PREGUNTA_SUGERIDA_INEXISTENTE" });
  });

  it("6. sugerencia no aprobada -- 409 (rechazo de estado, no de recurso inexistente)", async () => {
    publicarMock.mockResolvedValue({ ok: false, motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" });
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext());

    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toEqual({ ok: false, motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" });
  });

  it("7. error inesperado -- 500 generico, nunca propaga el mensaje interno", async () => {
    publicarMock.mockRejectedValue(new Error("fallo interno"));
    const respuesta = await (await import("../route")).POST(construirRequest(), construirContext());

    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({ ok: false, error: "ERROR_INTERNO" });
  });
});
