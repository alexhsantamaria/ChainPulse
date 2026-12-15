// Pruebas -- despachoSolicitudDerechos.ts (RF24 PR-B), con Prisma/Resend
// mockeados (prueba unitaria -- el equivalente contra Postgres/Resend
// reales es integracion, PREPARADA-NO-EJECUTADA como el resto de RF24).
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const derivarTokenMock = vi.fn();
const hashearTokenMock = vi.fn();
class Rf24ClaveDerivacionErrorFalsa extends Error {}
vi.mock("../tokenDerivacion", () => ({
  derivarToken: (...args: unknown[]) => derivarTokenMock(...args),
  hashearToken: (...args: unknown[]) => hashearTokenMock(...args),
  Rf24ClaveDerivacionError: Rf24ClaveDerivacionErrorFalsa,
}));

const obtenerVersionClaveActivaMock = vi.fn();
vi.mock("@/config/rf24", () => ({
  obtenerVersionClaveActivaRf24: () => obtenerVersionClaveActivaMock(),
}));

const sendMock = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: (...args: unknown[]) => sendMock(...args) };
  },
}));

function filaBase(sobrescribir: Partial<Record<string, unknown>> = {}) {
  return {
    id: "solicitud-1",
    evaluacionExpresV2Id: "eval-1",
    reclamoId: "reclamo-1",
    tokenHash: null,
    tokenKeyVersion: null,
    intentosEnvio: 1,
    ...sobrescribir,
  };
}

function prismaFalso(opciones: {
  reclamadas?: unknown[];
  asignado?: boolean;
  correo?: string | null;
}) {
  const queryRaw = vi.fn();
  queryRaw
    .mockResolvedValueOnce(opciones.reclamadas ?? [filaBase()]) // reclamar_solicitudes_derechos_para_envio
    .mockResolvedValueOnce([{ asignado: opciones.asignado ?? true }]) // asignar_token_pendiente
    .mockResolvedValue([{ confirmado: true }]); // confirmar_envio_token (y cualquier otra llamada posterior)
  return {
    $queryRaw: queryRaw,
    evaluacionExpresV2: {
      findUnique: vi.fn().mockResolvedValue(opciones.correo === undefined ? { correo: "persona@correo.com" } : { correo: opciones.correo }),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_URL = "https://chainpulse.example";
  process.env.RESEND_API_KEY = "re_prueba";
  derivarTokenMock.mockReturnValue("token-en-claro");
  hashearTokenMock.mockReturnValue("a".repeat(64));
  obtenerVersionClaveActivaMock.mockReturnValue(1);
  sendMock.mockResolvedValue({ data: { id: "correo-1" }, error: null });
});

describe("despacharSolicitudesDerechos", () => {
  it("fila nunca preparada (tokenHash null) -- deriva con la version ACTIVA, envia, confirma", async () => {
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({});

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(obtenerVersionClaveActivaMock).toHaveBeenCalled();
    expect(derivarTokenMock).toHaveBeenCalledWith("solicitud-1", 1);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0]![1]).toEqual({ idempotencyKey: "rf24-envio/solicitud-1-v1" });
    expect(resultado).toEqual({ procesados: 1, enviados: 1, fallidos: 0 });
  });

  it("fila ya preparada (tokenKeyVersion=2) -- deriva con la version ALMACENADA, nunca la activa", async () => {
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({ reclamadas: [filaBase({ tokenHash: "b".repeat(64), tokenKeyVersion: 2 })] });

    await despacharSolicitudesDerechos(prisma as never);

    expect(derivarTokenMock).toHaveBeenCalledWith("solicitud-1", 2);
    expect(obtenerVersionClaveActivaMock).not.toHaveBeenCalled();
  });

  it("asignar_token_pendiente devuelve asignado=false (arriendo perdido) -- no envia correo, no es un fallo de envio", async () => {
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({ asignado: false });

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(sendMock).not.toHaveBeenCalled();
    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
  });

  it("evaluacion sin correo (ya nulificado por ELIMINACION_CONTACTO concurrente) -- registra fallo, no llama a Resend", async () => {
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({ correo: null });

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(sendMock).not.toHaveBeenCalled();
    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
    // registrar_fallo_envio_solicitud_derechos es la 3ra llamada a $queryRaw.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
  });

  it("Resend devuelve { error } -- NUNCA se traga en silencio, registra fallo (mismo bug ya documentado en resend.ts)", async () => {
    sendMock.mockResolvedValue({ data: null, error: { name: "validation_error", message: "dominio no verificado" } });
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({});

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3); // reclamo + asignar + registrar_fallo (nunca confirmar_envio_token)
  });

  it("Resend devuelve 409 concurrent_idempotent_requests -- se trata como 'todavia no confirmado', nunca como fallo", async () => {
    sendMock.mockResolvedValue({ data: null, error: { name: "concurrent_idempotent_requests", message: "..." } });
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({});

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
    // Solo reclamo + asignar -- nunca llama a registrar_fallo_envio (no es un fallo) ni a confirmar_envio_token.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("clave de derivacion invalida (Rf24ClaveDerivacionError) -- error operativo, registra fallo, nunca llama a Resend", async () => {
    derivarTokenMock.mockImplementation(() => {
      throw new Rf24ClaveDerivacionErrorFalsa("clave ausente");
    });
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({});

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(sendMock).not.toHaveBeenCalled();
    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
  });

  it("sin filas reclamadas -- no-op", async () => {
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({ reclamadas: [] });

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(resultado).toEqual({ procesados: 0, enviados: 0, fallidos: 0 });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("falta AUTH_URL/NEXTAUTH_URL -- se cuenta como fallido para esta fila, nunca tumba el lote completo", async () => {
    delete process.env.AUTH_URL;
    delete process.env.NEXTAUTH_URL;
    const { despacharSolicitudesDerechos } = await import("../despachoSolicitudDerechos");
    const prisma = prismaFalso({});

    const resultado = await despacharSolicitudesDerechos(prisma as never);

    expect(sendMock).not.toHaveBeenCalled();
    expect(resultado).toEqual({ procesados: 1, enviados: 0, fallidos: 1 });
  });
});

describe("reconciliarSolicitudesDerechosAgotadas / expirarSolicitudesDerechosVencidas / purgarSolicitudesDerechosSegunRetencion", () => {
  it("traducen el resultado crudo de cada funcion SQL a su forma tipada", async () => {
    const {
      reconciliarSolicitudesDerechosAgotadas,
      expirarSolicitudesDerechosVencidas,
      purgarSolicitudesDerechosSegunRetencion,
    } = await import("../despachoSolicitudDerechos");

    const prismaReconciliar = { $queryRaw: vi.fn().mockResolvedValue([{ canceladas: 3 }]) };
    expect(await reconciliarSolicitudesDerechosAgotadas(prismaReconciliar as never)).toEqual({ canceladas: 3 });

    const prismaExpirar = {
      $queryRaw: vi.fn().mockResolvedValue([{ expiradas_con_token: 2, expiradas_sin_token: 5 }]),
    };
    expect(await expirarSolicitudesDerechosVencidas(prismaExpirar as never)).toEqual({
      expiradasConToken: 2,
      expiradasSinToken: 5,
    });

    const prismaPurgar = {
      $queryRaw: vi
        .fn()
        .mockResolvedValue([{ secretos_purgados: 1, filas_eliminadas: 4, intentos_descartados_purgados: 9 }]),
    };
    expect(await purgarSolicitudesDerechosSegunRetencion(prismaPurgar as never)).toEqual({
      secretosPurgados: 1,
      filasEliminadas: 4,
      intentosDescartadosPurgados: 9,
    });
  });

  it("fila vacia -- devuelve ceros en vez de lanzar", async () => {
    const { reconciliarSolicitudesDerechosAgotadas } = await import("../despachoSolicitudDerechos");
    const prisma = { $queryRaw: vi.fn().mockResolvedValue([]) };
    expect(await reconciliarSolicitudesDerechosAgotadas(prisma as never)).toEqual({ canceladas: 0 });
  });
});
