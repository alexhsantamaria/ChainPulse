// Pruebas -- POST /api/research/exports/[id]/cancel (Incremento 6, PR6).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const cancelarSolicitudMock = vi.fn();
vi.mock("@/infra/investigacion/solicitudExportacion", () => ({
  cancelarSolicitudExportacionInvestigador: (...args: unknown[]) => cancelarSolicitudMock(...args),
}));

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function construirRequest(conOrigen = true): Request {
  return new Request("https://plataforma.example.com/api/research/exports/exp-1/cancel", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
    },
  });
}

function construirContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
});

describe("POST /api/research/exports/[id]/cancel", () => {
  it("sin sesion -- 401", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(), construirContext("exp-1"));

    expect(respuesta.status).toBe(401);
    expect(cancelarSolicitudMock).not.toHaveBeenCalled();
  });

  it("19. cancelacion atomica de PENDIENTE/PROCESANDO -- 200, estado CANCELADA", async () => {
    cancelarSolicitudMock.mockResolvedValue({
      ok: true,
      solicitud: { id: "exp-1", estado: "CANCELADA", formato: "CSV", createdAt: new Date("2026-12-06T00:00:00.000Z") },
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(), construirContext("exp-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(200);
    expect(cuerpo.solicitud.estado).toBe("CANCELADA");
  });

  it("20. estado terminal o cancelacion repetida -- 409, nunca muta", async () => {
    cancelarSolicitudMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_ESTADO_TERMINAL" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(), construirContext("exp-1"));

    expect(respuesta.status).toBe(409);
  });

  it("21. solicitud de otro investigador o inexistente -- mismo 404 generico", async () => {
    cancelarSolicitudMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "SOLICITUD_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(), construirContext("no-existe"));

    expect(respuesta.status).toBe(404);
  });

  it("origen no permitido -- 403 antes de tocar sesion", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(false), construirContext("exp-1"));

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    cancelarSolicitudMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(), construirContext("exp-1"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
