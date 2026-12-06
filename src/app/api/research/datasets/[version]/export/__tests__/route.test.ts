// Pruebas -- POST /api/research/datasets/[version]/export (Incremento 6,
// PR6: reescritura sobre SolicitudExportacionInvestigador persistente).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const requireInvestigadorMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorRuta: (...args: unknown[]) => requireInvestigadorMock(...args),
}));

const solicitarExportacionMock = vi.fn();
vi.mock("@/infra/investigacion/solicitudExportacion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infra/investigacion/solicitudExportacion")>();
  return { ...actual, solicitarExportacionInvestigador: (...args: unknown[]) => solicitarExportacionMock(...args) };
});

import { FalloRegistroAuditoriaError } from "@/infra/investigacion/accesoInvestigador";
import { ReintentarSolicitudExportacionError } from "@/infra/investigacion/solicitudExportacion";

const transactionMock = vi.fn((fn: (tx: unknown) => unknown) => fn({}));
vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => transactionMock(fn) } }));

// PR7 (Objetivo 4) -- la ruta ahora encola atomicamente el job de
// generacion de exportacion DENTRO de la misma transaccion. Se mockea el
// boss (nunca una conexion real a pg-boss/Postgres) y la funcion de
// encolado -- estas pruebas verifican SOLO que la ruta llama a lo
// correcto con los argumentos correctos, nunca el comportamiento real de
// pg-boss (ver exportacionDatasetJob.test.ts para eso).
const obtenerBossMock = vi.fn();
vi.mock("@/infra/jobs/pgBoss", () => ({ obtenerBoss: (...args: unknown[]) => obtenerBossMock(...args) }));

const encolarGeneracionExportacionMock = vi.fn();
vi.mock("@/infra/investigacion/exportacionDatasetJob", () => ({
  encolarGeneracionExportacion: (...args: unknown[]) => encolarGeneracionExportacionMock(...args),
}));

// fromPrisma(tx) es una funcion pura de pg-boss (envuelve `tx` en un
// adaptador Db) -- se deja SIN mockear (no toca red), pero se intercepta
// para poder verificar con que `tx` se la invoca.
const fromPrismaMock = vi.fn((tx: unknown) => ({ tx }));
vi.mock("pg-boss", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pg-boss")>();
  return { ...actual, fromPrisma: (tx: unknown) => fromPrismaMock(tx) };
});

function construirRequest(
  body: string,
  opciones: { conOrigen?: boolean; claveIdempotencia?: string | null } = {},
): Request {
  const { conOrigen = true, claveIdempotencia = "clave-abc-1" } = opciones;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(conOrigen ? { origin: "https://plataforma.example.com" } : {}),
  };
  if (claveIdempotencia !== null) headers["idempotency-key"] = claveIdempotencia;
  return new Request("https://plataforma.example.com/api/research/datasets/3/export", { method: "POST", body, headers });
}

function construirContext(version: string) {
  return { params: Promise.resolve({ version }) };
}

const SOLICITUD = { id: "exp-1", estado: "PENDIENTE", formato: "CSV", createdAt: new Date("2026-12-06T00:00:00.000Z") };

const BOSS_FALSO = { nombre: "boss-falso" };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PLATAFORMA_ORIGENES_PERMITIDOS = "https://plataforma.example.com";
  transactionMock.mockImplementation((fn: (tx: unknown) => unknown) => fn({}));
  requireInvestigadorMock.mockResolvedValue({ sesion: { usuarioId: "investigador-1", rol: "INVESTIGADOR", sessionVersion: 1 } });
  solicitarExportacionMock.mockResolvedValue({ ok: true, creada: true, solicitud: SOLICITUD });
  obtenerBossMock.mockResolvedValue(BOSS_FALSO);
  encolarGeneracionExportacionMock.mockResolvedValue("job-id");
  fromPrismaMock.mockImplementation((tx: unknown) => ({ tx }));
});

describe("POST /api/research/datasets/[version]/export", () => {
  it("sesion ausente -- 401, nunca llama a solicitarExportacionInvestigador", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "SESION_PLATAFORMA_INVALIDA" }), { status: 401 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(401);
    expect(solicitarExportacionMock).not.toHaveBeenCalled();
  });

  it("rol incorrecto -- 403", async () => {
    requireInvestigadorMock.mockResolvedValue({
      respuesta: new Response(JSON.stringify({ ok: false, error: "NO_AUTORIZADO" }), { status: 403 }),
    });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(respuesta.status).toBe(403);
  });

  it("Idempotency-Key ausente -- 400, nunca llama a solicitarExportacionInvestigador", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" }), { claveIdempotencia: null }),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(400);
    expect(cuerpo.error).toBe("IDEMPOTENCY_KEY_INVALIDA");
    expect(solicitarExportacionMock).not.toHaveBeenCalled();
  });

  it.each(["", "   ", "a".repeat(129), "clave con espacios"])(
    "Idempotency-Key invalida (%j) -- 400",
    async (claveInvalida) => {
      const { POST } = await import("../route");

      const respuesta = await POST(
        construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" }), { claveIdempotencia: claveInvalida }),
        construirContext("3"),
      );

      expect(respuesta.status).toBe(400);
      expect(solicitarExportacionMock).not.toHaveBeenCalled();
    },
  );

  it("Idempotency-Key con caracter de control -- 400 (la propia API Headers del runtime ya rechaza un salto de linea literal, asi que se simula con un header.get() que devuelve el valor crudo)", async () => {
    const { POST } = await import("../route");
    const base = construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" }), { claveIdempotencia: "clave-valida" });
    const requestConCaracterControl = {
      ...base,
      headers: { get: (nombre: string) => (nombre === "idempotency-key" ? "clave\ncon-salto" : base.headers.get(nombre)) },
      text: () => base.text(),
    } as unknown as Request;

    const respuesta = await POST(requestConCaracterControl, construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(solicitarExportacionMock).not.toHaveBeenCalled();
  });

  it("body invalido (formato fuera de catalogo) -- 400, no llega a la capa de infra", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "PDF", proposito: "x" })), construirContext("3"));

    expect(respuesta.status).toBe(400);
    expect(solicitarExportacionMock).not.toHaveBeenCalled();
  });

  it("payload excesivo -- 413", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest("a".repeat(10_001)), construirContext("3"));

    expect(respuesta.status).toBe(413);
  });

  it("10. solicitud nueva correctamente persistida -- 202, estado PENDIENTE, nunca afirma que el archivo existe", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(202);
    expect(cuerpo).toEqual({ ok: true, solicitud: { id: "exp-1", estado: "PENDIENTE", formato: "CSV", createdAt: SOLICITUD.createdAt.toISOString() } });
    const json = JSON.stringify(cuerpo);
    expect(json.toLowerCase()).not.toContain("signedurl");
    expect(json.toLowerCase()).not.toContain("r2.");
    expect(json).not.toContain("https://");
  });

  it("11. repeticion idempotente exacta -- 200, no 202", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: true, creada: false, solicitud: SOLICITUD });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(200);
  });

  it("12. conflicto de idempotencia -- 409 IDEMPOTENCY_KEY_REUSED", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "IDEMPOTENCY_KEY_REUSED" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(respuesta.status).toBe(409);
  });

  it("13. solicitud activa con otra clave -- 409 SOLICITUD_EXPORTACION_ACTIVA", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_EXPORTACION_ACTIVA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(respuesta.status).toBe(409);
  });

  it("14. dataset no publicado/inexistente -- mismo 404 generico", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("999"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(404);
    expect(cuerpo).toEqual({ ok: false, error: "DATASET_NO_DISPONIBLE" });
  });

  it("15. fallo de bitacora -- 503", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: false, codigoHttp: 503, motivo: "FALLO_REGISTRO_AUDITORIA" });
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(respuesta.status).toBe(503);
  });

  it("16/24. la ruta nunca invoca un cliente R2 ni genera/importa una URL firmada -- el unico efecto de infraestructura es encolar el job (PR7 Objetivo 4)", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const fuente = readFileSync(resolve(__dirname, "../route.ts"), "utf-8");

    expect(fuente).not.toMatch(/r2Client|@aws-sdk|PutObjectCommand|GetObjectCommand|signedUrl|getSignedUrl/i);
  });

  it("#21 encola atomicamente con fromPrisma(tx) DENTRO de la misma transaccion cuando la solicitud queda PENDIENTE", async () => {
    const { POST } = await import("../route");

    await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );

    expect(obtenerBossMock).toHaveBeenCalledTimes(1);
    expect(fromPrismaMock).toHaveBeenCalledWith({}); // mismo `tx` que recibio solicitarExportacionInvestigador
    expect(encolarGeneracionExportacionMock).toHaveBeenCalledWith(
      BOSS_FALSO,
      { solicitudId: "exp-1" },
      { db: { tx: {} } },
    );
  });

  it("#27 repeticion idempotente (creada=false) PENDIENTE -- SI vuelve a asegurar el job (singletonKey evita duplicarlo), no crea una segunda solicitud", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: true, creada: false, solicitud: SOLICITUD });
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(200);
    expect(encolarGeneracionExportacionMock).toHaveBeenCalledTimes(1);
    expect(encolarGeneracionExportacionMock).toHaveBeenCalledWith(BOSS_FALSO, { solicitudId: "exp-1" }, expect.anything());
  });

  it("una repeticion que devuelve una solicitud en un estado QUE YA NO es PENDIENTE (reclamada/terminal) nunca vuelve a encolar", async () => {
    solicitarExportacionMock.mockResolvedValue({
      ok: true,
      creada: false,
      solicitud: { ...SOLICITUD, estado: "PROCESANDO" },
    });
    const { POST } = await import("../route");

    await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(encolarGeneracionExportacionMock).not.toHaveBeenCalled();
  });

  it("respuesta ok:false (409/404/503) nunca encola nada", async () => {
    solicitarExportacionMock.mockResolvedValue({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_EXPORTACION_ACTIVA" });
    const { POST } = await import("../route");

    await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

    expect(encolarGeneracionExportacionMock).not.toHaveBeenCalled();
  });

  it("#28 ninguna respuesta HTTP de esta ruta afirma que la descarga esta disponible -- nunca objetoStorageKey, URL ni estado distinto de PENDIENTE en la primera respuesta", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
      construirContext("3"),
    );
    const cuerpo = await respuesta.json();

    expect(cuerpo.solicitud.estado).toBe("PENDIENTE");
    expect(cuerpo.solicitud).not.toHaveProperty("objetoStorageKey");
    const json = JSON.stringify(cuerpo);
    expect(json.toLowerCase()).not.toContain("objetostoragekey");
    expect(json.toLowerCase()).not.toContain("signedurl");
    expect(json).not.toContain("https://");
  });

  it("origen no permitido -- 403 antes de tocar sesion/autorizacion", async () => {
    const { POST } = await import("../route");

    const respuesta = await POST(
      new Request("https://plataforma.example.com/api/research/datasets/3/export", {
        method: "POST",
        body: JSON.stringify({ formato: "CSV", proposito: "x" }),
        headers: { "content-type": "application/json", origin: "https://sitio-ajeno.example.com", "idempotency-key": "clave-1" },
      }),
      construirContext("3"),
    );

    expect(respuesta.status).toBe(403);
    expect(requireInvestigadorMock).not.toHaveBeenCalled();
  });

  it("error inesperado -- 500 generico, sin filtrar detalle tecnico", async () => {
    solicitarExportacionMock.mockRejectedValue(new Error("detalle tecnico interno sensible"));
    const { POST } = await import("../route");

    const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));
    const cuerpo = await respuesta.json();

    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toContain("detalle tecnico interno sensible");
  });

  describe("reintento tras carrera P2002 (PR6, correccion de limite real de transaccion)", () => {
    it("primera transaccion rechaza con ReintentarSolicitudExportacionError -- la ruta abre una SEGUNDA transaccion y devuelve la repeticion idempotente de esa segunda pasada", async () => {
      solicitarExportacionMock
        .mockRejectedValueOnce(new ReintentarSolicitudExportacionError())
        .mockResolvedValueOnce({ ok: true, creada: false, solicitud: SOLICITUD });
      const { POST } = await import("../route");

      const respuesta = await POST(
        construirRequest(JSON.stringify({ formato: "CSV", proposito: "Tesis de maestria" })),
        construirContext("3"),
      );

      expect(respuesta.status).toBe(200);
      expect(solicitarExportacionMock).toHaveBeenCalledTimes(2);
      expect(transactionMock).toHaveBeenCalledTimes(2);
    });

    it("primera transaccion rechaza con P2002 -- la segunda pasada encuentra el indice parcial de 'activa' y responde 409 SOLICITUD_EXPORTACION_ACTIVA", async () => {
      solicitarExportacionMock
        .mockRejectedValueOnce(new ReintentarSolicitudExportacionError())
        .mockResolvedValueOnce({ ok: false, codigoHttp: 409, motivo: "SOLICITUD_EXPORTACION_ACTIVA" });
      const { POST } = await import("../route");

      const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));
      const cuerpo = await respuesta.json();

      expect(respuesta.status).toBe(409);
      expect(cuerpo).toEqual({ ok: false, error: "SOLICITUD_EXPORTACION_ACTIVA" });
      expect(solicitarExportacionMock).toHaveBeenCalledTimes(2);
    });

    it("maximo DOS transacciones -- si el SEGUNDO intento TAMBIEN rechaza con P2002, nunca hay un tercer intento: se trata como error inesperado (500)", async () => {
      solicitarExportacionMock.mockRejectedValue(new ReintentarSolicitudExportacionError());
      const { POST } = await import("../route");

      const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));

      expect(respuesta.status).toBe(500);
      expect(solicitarExportacionMock).toHaveBeenCalledTimes(2);
    });

    it("fallo de bitacora en el PRIMER intento -- 503 inmediato, SIN reintento (el fallo de auditoria no es una carrera de idempotencia)", async () => {
      solicitarExportacionMock.mockRejectedValue(new FalloRegistroAuditoriaError());
      const { POST } = await import("../route");

      const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));
      const cuerpo = await respuesta.json();

      expect(respuesta.status).toBe(503);
      expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
      expect(solicitarExportacionMock).toHaveBeenCalledTimes(1);
    });

    it("fallo de bitacora en el SEGUNDO intento (tras un primer P2002) -- tambien 503, sin un tercer intento", async () => {
      solicitarExportacionMock
        .mockRejectedValueOnce(new ReintentarSolicitudExportacionError())
        .mockRejectedValueOnce(new FalloRegistroAuditoriaError());
      const { POST } = await import("../route");

      const respuesta = await POST(construirRequest(JSON.stringify({ formato: "CSV", proposito: "x" })), construirContext("3"));
      const cuerpo = await respuesta.json();

      expect(respuesta.status).toBe(503);
      expect(cuerpo).toEqual({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" });
      expect(solicitarExportacionMock).toHaveBeenCalledTimes(2);
    });
  });
});
