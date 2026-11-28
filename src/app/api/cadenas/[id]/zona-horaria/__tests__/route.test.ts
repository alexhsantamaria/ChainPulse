// Pruebas -- PATCH /api/cadenas/[id]/zona-horaria. Mismo patron de mocks
// que el resto de api/cadenas/[id]/*/route.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const requireAdminMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({ requireAdmin: (...args: unknown[]) => requireAdminMock(...args) }));

const cadenaFindUniqueMock = vi.fn();
const cadenaUpdateMock = vi.fn();
const tenantClientMock = vi.fn(() => ({
  cadena: {
    findUnique: (...args: unknown[]) => cadenaFindUniqueMock(...args),
    update: (...args: unknown[]) => cadenaUpdateMock(...args),
  },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: tenantClientMock }));

const SESION_ADMIN = { usuarioId: "u1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" };

function construirRequest(body: unknown): Request {
  return new Request("http://localhost/api/cadenas/cadena-1/zona-horaria", { method: "PATCH", body: JSON.stringify(body) });
}

function contexto(id = "cadena-1") {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue({ sesion: SESION_ADMIN });
  cadenaFindUniqueMock.mockResolvedValue({ id: "cadena-1" });
  cadenaUpdateMock.mockResolvedValue({ id: "cadena-1", zonaHoraria: null });
});

describe("PATCH /zona-horaria -- solo ADMINISTRADOR puede modificar", () => {
  it("un RESPONSABLE_ESLABON recibe 403 (requireAdmin ya lo rechaza) -- nunca llega a tocar Prisma", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 }) });
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "America/Lima" }), contexto());
    expect(respuesta.status).toBe(403);
    expect(cadenaUpdateMock).not.toHaveBeenCalled();
  });

  it("sin sesion -> 401, nunca toca Prisma", async () => {
    const { NextResponse } = await import("next/server");
    requireAdminMock.mockResolvedValue({ respuesta: NextResponse.json({ ok: false, error: "NO_SESION" }, { status: 401 }) });
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "America/Lima" }), contexto());
    expect(respuesta.status).toBe(401);
    expect(cadenaUpdateMock).not.toHaveBeenCalled();
  });

  it("ADMINISTRADOR -> 200, actualiza la cadena", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "America/Lima" }), contexto());
    expect(respuesta.status).toBe(200);
    expect(cadenaUpdateMock).toHaveBeenCalledWith({ where: { id: "cadena-1" }, data: { zonaHoraria: "America/Lima" } });
  });
});

describe("PATCH /zona-horaria -- validacion IANA (reutiliza esZonaHorariaIanaValida)", () => {
  it("offset manual (-05:00) -> ZONA_HORARIA_INVALIDA 400, nunca actualiza", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "-05:00" }), contexto());
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("ZONA_HORARIA_INVALIDA");
    expect(cadenaUpdateMock).not.toHaveBeenCalled();
  });

  it("abreviatura ambigua (EST) -> ZONA_HORARIA_INVALIDA 400", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "EST" }), contexto());
    expect(respuesta.status).toBe(400);
  });

  it("cadena vacia -> ZONA_HORARIA_INVALIDA 400 (vacio NO es equivalente a null)", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "" }), contexto());
    expect(respuesta.status).toBe(400);
  });

  it("null explicito -> 200, limpia la configuracion (cae al fallback en la proxima resolucion)", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: null }), contexto());
    expect(respuesta.status).toBe(200);
    expect(cadenaUpdateMock).toHaveBeenCalledWith({ where: { id: "cadena-1" }, data: { zonaHoraria: null } });
  });

  it("zona IANA real valida (America/Bogota) -> 200", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "America/Bogota" }), contexto());
    expect(respuesta.status).toBe(200);
  });

  it("campo ausente del body -> DATOS_INVALIDOS 400 (zod rechaza antes de llegar a la validacion IANA)", async () => {
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({}), contexto());
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).error).toBe("DATOS_INVALIDOS");
  });
});

describe("PATCH /zona-horaria -- cadena inexistente / aislamiento de tenant", () => {
  it("cadena no encontrada para el tenant -> CADENA_INEXISTENTE 404, nunca llama a update", async () => {
    cadenaFindUniqueMock.mockResolvedValue(null);
    const { PATCH } = await import("../route");
    const respuesta = await PATCH(construirRequest({ zonaHoraria: "America/Lima" }), contexto("cadena-de-otro-tenant"));
    expect(respuesta.status).toBe(404);
    expect(cadenaUpdateMock).not.toHaveBeenCalled();
  });

  it("usa tenantClient(empresaId DE LA SESION) -- aislamiento de tenant (RNF1 capa 1)", async () => {
    const { PATCH } = await import("../route");
    await PATCH(construirRequest({ zonaHoraria: "America/Lima" }), contexto());
    expect(tenantClientMock).toHaveBeenCalledWith("empresa-1");
  });
});
