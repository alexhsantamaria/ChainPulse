// Pruebas -- POST /api/public/derechos/solicitar (RF24 PR-B).
//
// La prueba mas importante de este archivo no es "funciona" sino "se ve
// igual" -- v5 Seccion 8/15: evaluacion inexistente, correo no
// coincidente, limite por origen alcanzado, limite por objetivo
// alcanzado y exito real son 5 casos con UNA sola forma de respuesta.
// Esta suite no puede ejercitar el limite "por objetivo" (eso vive
// DENTRO de la funcion SQL, fuera del alcance de una prueba unitaria con
// $queryRaw mockeado) ni medir timing (eso es la prueba de equivalencia
// TOST de addenda-2-cierre-v5 Seccion 4, manual/integracion, fuera de
// alcance aca) -- pero SI puede probar que, desde la perspectiva HTTP
// (status + body), "limite de origen alcanzado" y "llamada real
// completada" son exactamente la misma respuesta.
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
  return new Request("http://localhost/api/public/derechos/solicitar", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
  });
}

const BODY_VALIDO = JSON.stringify({
  evaluacionId: "eval-1",
  correo: "persona@correo.com",
  tipo: "ELIMINACION_CONTACTO",
});

beforeEach(() => {
  vi.clearAllMocks();
  process.env.HUELLA_ORIGEN_SALT = "salto-pruebas-no-real";
  registrarIntentoMock.mockResolvedValue({ contador: 1, permitido: true, buckets: [] });
  queryRawMock.mockResolvedValue([{ creada: true, id: "solicitud-1" }]);
});

describe("POST /api/public/derechos/solicitar", () => {
  it("llamada real completada -- 200 { ok: true }", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
  });

  it("creada=false (no coincide o limite por objetivo) -- MISMA respuesta 200 { ok: true }, nunca distingue el motivo", async () => {
    queryRawMock.mockResolvedValue([{ creada: false, id: null }]);
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
  });

  it("limite de tasa por ORIGEN alcanzado -- MISMA respuesta 200 { ok: true }, nunca 429", async () => {
    registrarIntentoMock.mockResolvedValue({ contador: 99, permitido: false, buckets: [] });
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toEqual({ ok: true });
    expect(queryRawMock).not.toHaveBeenCalled(); // nunca llega a la funcion SQL si el origen ya esta limitado.
  });

  it("nunca envia el correo en claro a la funcion SQL -- solo su hash", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest(BODY_VALIDO));
    const llamada = queryRawMock.mock.calls[0]!;
    const valoresPasados = llamada.slice(1) as string[];
    expect(valoresPasados).not.toContain("persona@correo.com");
    expect(valoresPasados.some((v) => /^[0-9a-f]{64}$/.test(v))).toBe(true);
  });

  it("alcanceRetiro ausente para ELIMINACION_CONTACTO -- se pasa null a la funcion SQL", async () => {
    const { POST } = await import("../route");
    await POST(construirRequest(BODY_VALIDO));
    const valoresPasados = queryRawMock.mock.calls[0]!.slice(1);
    expect(valoresPasados).toContain(null);
  });

  it("body invalido (tipo RETIRO_CONSENTIMIENTO sin alcanceRetiro) -- 400, nunca llega al limite de tasa ni a la funcion SQL", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(
      construirRequest(JSON.stringify({ evaluacionId: "eval-1", correo: "persona@correo.com", tipo: "RETIRO_CONSENTIMIENTO" })),
    );
    expect(respuesta.status).toBe(400);
    expect(registrarIntentoMock).not.toHaveBeenCalled();
    expect(queryRawMock).not.toHaveBeenCalled();
  });

  it("JSON malformado -- 400", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest("{ esto no es json"));
    expect(respuesta.status).toBe(400);
  });

  it("payload excesivo (> 10 KB) -- 413, ni siquiera intenta parsear JSON", async () => {
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest("a".repeat(10_001)));
    expect(respuesta.status).toBe(413);
    expect(registrarIntentoMock).not.toHaveBeenCalled();
  });

  it("error interno real (Postgres caido) -- 500 generico, se distingue de los 5 casos uniformes", async () => {
    queryRawMock.mockRejectedValue(new Error("conexion caida con detalle sensible interno"));
    const { POST } = await import("../route");
    const respuesta = await POST(construirRequest(BODY_VALIDO));
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("conexion caida con detalle sensible interno");
  });
});
