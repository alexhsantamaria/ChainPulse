// Pruebas -- GET /api/research/exports/[id] (Incremento 6, PR6).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const consultarSolicitudMock = vi.fn();
vi.mock("@/infra/investigacion/solicitudExportacion", () => ({
  consultarSolicitudExportacionInvestigador: (...args: unknown[]) => consultarSolicitudMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function construirContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
});

describe("GET /api/research/exports/[id]", () => {
  it("sin sesion -- 401", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("https://plataforma.example.com/api/research/exports/exp-1"), construirContext("exp-1"));

    expect(respuesta.status).toBe(401);
    expect(consultarSolicitudMock).not.toHaveBeenCalled();
  });

  it("18. solo el dueño -- la ruta pasa su usuarioId exacto a la capa de infra", async () => {
    consultarSolicitudMock.mockResolvedValue({
      ok: true,
      solicitud: { id: "exp-1", estado: "PENDIENTE", formato: "CSV", createdAt: new Date("2026-12-06T00:00:00.000Z") },
    });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("https://plataforma.example.com/api/research/exports/exp-1"), construirContext("exp-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(consultarSolicitudMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ usuarioPlataformaId: "investigador-1", solicitudId: "exp-1" }),
    );
    expect(Object.keys(cuerpo.solicitud).sort()).toEqual(["createdAt", "estado", "formato", "id"]);
  });

  it("21. solicitud de otro investigador o inexistente -- mismo 404 generico, nunca expone storageKey ni error tecnico", async () => {
    consultarSolicitudMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" });
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("https://plataforma.example.com/api/research/exports/no-existe"), construirContext("no-existe"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "SOLICITUD_NO_DISPONIBLE" });
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    consultarSolicitudMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { GET } = await import("../route");

    const respuesta = await GET(new Request("https://plataforma.example.com/api/research/exports/exp-1"), construirContext("exp-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
