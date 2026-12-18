// Pruebas -- GET (detalle cerrado) y PATCH (editar texto/segmento) de
// /api/plataforma/citas-cualitativas/[id] (I6-24/I6-25, capa 4).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireCuradorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireCuradorMetodologicoRuta: (...args: unknown[]) => requireCuradorMock(...args),
}));

const validarOrigenMock = vi.fn();
vi.mock("@/infra/auth/seguridadPlataforma", () => ({
  validarSolicitudEscrituraPlataforma: (...args: unknown[]) => validarOrigenMock(...args),
}));

const obtenerMock = vi.fn();
const editarMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaCitaCualitativa", () => ({
  obtenerCitaCualitativaCuradorPorId: (...args: unknown[]) => obtenerMock(...args),
  editarCitaCualitativaCurador: (...args: unknown[]) => editarMock(...args),
}));

vi.mock("@/infra/prisma/client", () => ({
  prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn({}) },
}));

function construirContexto(id = "cita-1") {
  return { params: Promise.resolve({ id }) };
}

function construirGetRequest(): Request {
  return new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1");
}

function construirPatchRequest(body: unknown, origin = "https://plataforma.example.com"): Request {
  return new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1", {
    method: "PATCH",
    headers: { "content-type": "application/json", origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const CITA_BASE = {
  id: "cita-1",
  textoRedactado: "el proveedor [REDACTADO] no avisó a tiempo",
  dimensionSegmento: null,
  valorSegmento: null,
  estado: "PENDIENTE_REVISION",
  createdAt: new Date("2026-12-16T00:00:00.000Z"),
  revisadaEn: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  requireCuradorMock.mockResolvedValue({ sesion: { usuarioId: "curador-1", rol: "CURADOR_METODOLOGICO", sessionVersion: 1 } });
  validarOrigenMock.mockReturnValue(null);
  obtenerMock.mockResolvedValue(CITA_BASE);
  editarMock.mockResolvedValue({ ok: true, cita: CITA_BASE });
});

describe("GET /api/plataforma/citas-cualitativas/[id]", () => {
  it("sin sesion -- 401, nunca llama a la capa de infra", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirGetRequest(), construirContexto());

    expect(respuesta.status).toBe(401);
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(construirGetRequest(), construirContexto());

    expect(respuesta.status).toBe(403);
    expect(obtenerMock).not.toHaveBeenCalled();
  });

  it("cita inexistente -- 404 generico", async () => {
    obtenerMock.mockResolvedValue(null);
    const { GET } = await import("../route");

    const respuesta = await GET(construirGetRequest(), construirContexto("no-existe"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_ENCONTRADA" });
  });

  it("cita encontrada -- 200, shape cerrado exactamente 7 claves, nunca datasetVersionId ni curadorId", async () => {
    const { GET } = await import("../route");

    const respuesta = await GET(construirGetRequest(), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.ok).toBe(true);
    expect(Object.keys(cuerpo.cita).sort()).toEqual(
      ["id", "textoRedactado", "dimensionSegmento", "valorSegmento", "estado", "createdAt", "revisadaEn"].sort(),
    );
    expect(cuerpo.cita).not.toHaveProperty("datasetVersionId");
    expect(cuerpo.cita).not.toHaveProperty("curadorId");
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    obtenerMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { GET } = await import("../route");

    const respuesta = await GET(construirGetRequest(), construirContexto());
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});

describe("PATCH /api/plataforma/citas-cualitativas/[id]", () => {
  it("origen/CSRF invalido -- respuesta de validarSolicitudEscrituraPlataforma propagada tal cual, nunca llama a la sesion", async () => {
    validarOrigenMock.mockReturnValue(new Response(JSON.stringify({ ok: false, error: "ORIGEN_INVALIDO" }), { status: 403 }));
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }), construirContexto());

    expect(respuesta.status).toBe(403);
    expect(requireCuradorMock).not.toHaveBeenCalled();
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("sin sesion -- 401", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }), construirContexto());

    expect(respuesta.status).toBe(401);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireCuradorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }), construirContexto());

    expect(respuesta.status).toBe(403);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("cuerpo mayor al limite -- 413, nunca intenta parsear JSON", async () => {
    const textoEnorme = "x".repeat(5_000);
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: textoEnorme, dimensionSegmento: null, valorSegmento: null }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(413);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const request = new Request("https://plataforma.example.com/api/plataforma/citas-cualitativas/cita-1", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: "https://plataforma.example.com" },
      body: "{ no es json valido",
    });
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(request, construirContexto());

    expect(respuesta.status).toBe(400);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (curadorId) -- 400, nunca llega a la capa de infra", async () => {
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null, curadorId: "otro" }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(400);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it(".strict() rechaza campo adicional (estado) -- 400", async () => {
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null, estado: "PUBLICADA" }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(400);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("dimensionSegmento fuera del enum -- 400", async () => {
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: "NO_EXISTE", valorSegmento: "algo" }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(400);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("par dimensionSegmento/valorSegmento incompleto -- 400 (refine)", async () => {
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: "SECTOR", valorSegmento: null }),
      construirContexto(),
    );

    expect(respuesta.status).toBe(400);
    expect(editarMock).not.toHaveBeenCalled();
  });

  it("edicion exitosa -- 200, propaga el resultado de la capa de infra", async () => {
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "texto editado", dimensionSegmento: null, valorSegmento: null }),
      construirContexto(),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    // Tras el round-trip JSON, createdAt/revisadaEn llegan como string ISO.
    expect(cuerpo).toEqual({ ok: true, cita: { ...CITA_BASE, createdAt: CITA_BASE.createdAt.toISOString() } });
    expect(editarMock).toHaveBeenCalledWith(expect.anything(), {
      citaId: "cita-1",
      textoRedactado: "texto editado",
      dimensionSegmento: null,
      valorSegmento: null,
    });
  });

  it("cita inexistente -- 404 propagado desde la capa de infra", async () => {
    editarMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_ENCONTRADA" });
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }),
      construirContexto(),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_ENCONTRADA" });
  });

  it("cita ya no editable (PUBLICADA/RECHAZADA, o carrera) -- 409 propagado", async () => {
    editarMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "CITA_NO_EDITABLE" });
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }),
      construirContexto(),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(409);
    expect(cuerpo).toEqual({ ok: false, error: "CITA_NO_EDITABLE" });
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    editarMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { PATCH } = await import("../route");

    const respuesta = await PATCH(
      construirPatchRequest({ textoRedactado: "x", dimensionSegmento: null, valorSegmento: null }),
      construirContexto(),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
