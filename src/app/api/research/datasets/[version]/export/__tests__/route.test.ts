// Pruebas -- POST /api/research/datasets/[version]/export (Incremento 6, PR5).
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// El primer import dinamico de una ruta (next/server + zod + @sentry/nextjs bajo esbuild) puede tardar mas que el timeout por defecto de un test (5s) en este sandbox -- mismo patron de flakiness ya documentado en .../evaluations/[id]/complete/__tests__/route.test.ts. Un testTimeout mas generoso para TODO el archivo (en vez de un beforeAll con su propio hookTimeout, que solo mueve el problema) cubre ese costo sin esconder un cuelgue real: las pruebas siguientes, con el modulo ya cargado, corren en milisegundos.
vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const autorizarAccesoMock = vi.fn();
vi.mock("@/infra/investigacion/accesoInvestigador", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/investigacion/accesoInvestigador")>();
  return { ...actual, autorizarAccesoDatasetInvestigador: (...args: unknown[]) => autorizarAccesoMock(...args) };
});

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

function construirRequest(body: string, conOrigen = true): Request {
  return new Request("https://plataforma.example.com/api/research/datasets/3/export", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
    },
  });
}

function construirContext(version: string) {
  return { params: Promise.resolve({ version }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
});

describe("POST /api/research/datasets/[version]/export", () => {
  it("sesion ausente -- 401, nunca llama a autorizarAccesoDatasetInvestigador", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTENTICADO" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(401);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(403);
  });

  it("body invalido (formato fuera de catalogo) -- 400, no llega a autorizar", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "PDF", proposito: "x" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(400);
    expect(autorizarAccesoMock).not.toHaveBeenCalled();
  });

  it("payload excesivo -- 413", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("a".repeat(10_001)), construirContext("3"));

    expect(respuesta.status).toBe(413);
  });

  it("dataset elegible para exportacion -- SIEMPRE 501, nunca 202/200, cuerpo cerrado y estable (correccion de Alex, PR5)", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 501, motivo: "EXPORTACION_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(501);
    expect(respuesta.status).not.toBe(202);
    expect(cuerpo).toEqual({ ok: false, error: "EXPORTACION_NO_DISPONIBLE" });
  });

  it("la respuesta nunca afirma que la solicitud fue aceptada, encolada o persistida -- sin `validado`/`persistido`/`dataset`/`formato`, y `persistido` nunca es true", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 501, motivo: "EXPORTACION_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(Object.keys(cuerpo).sort()).toEqual(["error", "ok"]);
    expect(cuerpo.persistido).not.toBe(true);
    expect(cuerpo.validado).toBeUndefined();
    const json = JSON.stringify(cuerpo);
    expect(json).not.toContain("https://");
    expect(json.toLowerCase()).not.toContain("signedurl");
    expect(json.toLowerCase()).not.toContain("r2.");
  });

  it("no encola ningun job ni invoca un cliente R2 -- la ruta no importa ningun modulo de colas o de R2", () => {
    const fuente = readFileSync(resolve(__dirname, "../route.ts"), "utf-8");

    expect(fuente).not.toMatch(/pg-boss|PgBoss|encolar|r2Client|@aws-sdk|PutObjectCommand|signedUrl|getSignedUrl/i);
  });

  it("el intento se registra via autorizarAccesoDatasetInvestigador SIN el `proposito` del body ni ningun otro contenido del body -- solo numero+usuario+accion", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 501, motivo: "EXPORTACION_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    await POST(
      construirRequest(
        JSON.stringify({ formato: "CSV", proposito: "Contenido sensible de la solicitud, nunca debe llegar a la bitacora" }),
      ),
      construirContext("3"),
    );

    expect(autorizarAccesoMock).toHaveBeenCalledTimes(1);
    const argumentos = autorizarAccesoMock.mock.calls[0]!;
    expect(argumentos).toHaveLength(4);
    expect(argumentos[1]).toBe("investigador-1");
    expect(argumentos[2]).toBe(3);
    expect(typeof argumentos[3]).toBe("string");
    // Ninguno de los argumentos pasados a la funcion de autorizacion (que
    // es la que escribe la bitacora, ver accesoInvestigador.test.ts) es ni
    // contiene el proposito del body.
    expect(JSON.stringify(argumentos)).not.toContain("Contenido sensible");
  });

  it("inexistente/borrador/fallido/retirado -- mismo 404 generico que el GET", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })),
      construirContext("999"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
  });

  it("fallo de bitacora cierra el acceso -- 503", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 503, motivo: "FALLO_REGISTRO_AUDITORIA" });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(503);
  });

  it("reintentar la MISMA solicitud (mismo body/numero) sigue respondiendo 501 cada vez -- ninguna llamada queda \"aceptada\" ni cambia de estado entre intentos", async () => {
    autorizarAccesoMock.mockResolvedValue({ autorizado: false, codigoHttp: 501, motivo: "EXPORTACION_NO_DISPONIBLE" });
    const { POST } = await import("../route");
    const cuerpoSolicitud = JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" });

    const r1 = await POST(construirRequest(cuerpoSolicitud), construirContext("3"));
    const r2 = await POST(construirRequest(cuerpoSolicitud), construirContext("3"));

    expect(r1.status).toBe(501);
    expect(r2.status).toBe(501);
    expect(autorizarAccesoMock).toHaveBeenCalledTimes(2);
  });

  it("origen no permitido -- 403 antes de tocar sesion/autorizacion", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      new Request("https://plataforma.example.com/api/research/datasets/3/export", {
        method: "POST",
        body: JSON.stringify({ formato: "CSV", proposito: "x" }),
        headers: { "content-type": "application/json", origin: "https://sitio-ajeno.example.com" },
      }),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    autorizarAccesoMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });
});
