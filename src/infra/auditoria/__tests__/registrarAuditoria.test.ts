// Pruebas -- registrarAuditoria() (S8-05) con tenantClient() mockeado --
// mismo motivo que el resto de las pruebas de infra de esta sesion:
// nunca depende de "prisma generate" real.
import { describe, expect, it, vi, beforeEach } from "vitest";

const tenantClientMock = vi.fn();
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: (...args: unknown[]) => tenantClientMock(...args) }));

function clienteFalso(overrides?: { createImpl?: () => Promise<unknown> }) {
  return {
    registroAuditoria: {
      create: vi.fn(overrides?.createImpl ?? (() => Promise.resolve({ id: "reg-1" }))),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- solo el modelo de arriba hace falta.
  } as any;
}

beforeEach(() => {
  tenantClientMock.mockReset();
});

describe("registrarAuditoria", () => {
  it("crea la fila con un tenantClient scoped a la empresaId recibida", async () => {
    const cliente = clienteFalso();
    tenantClientMock.mockReturnValue(cliente);
    const { registrarAuditoria } = await import("../registrarAuditoria");

    await registrarAuditoria({
      empresaId: "empresa-1",
      usuarioId: "usuario-1",
      accion: "CADENA_CREADA",
      entidadTipo: "Cadena",
      entidadId: "cadena-1",
      detalle: { nombre: "Cadena de prueba" },
    });

    expect(tenantClientMock).toHaveBeenCalledWith("empresa-1");
    expect(cliente.registroAuditoria.create).toHaveBeenCalledWith({
      data: {
        empresaId: "empresa-1",
        usuarioId: "usuario-1",
        accion: "CADENA_CREADA",
        entidadTipo: "Cadena",
        entidadId: "cadena-1",
        detalle: { nombre: "Cadena de prueba" },
      },
    });
  });

  it("sin `detalle`, lo manda como undefined (nunca null)", async () => {
    const cliente = clienteFalso();
    tenantClientMock.mockReturnValue(cliente);
    const { registrarAuditoria } = await import("../registrarAuditoria");

    await registrarAuditoria({
      empresaId: "empresa-1",
      usuarioId: "usuario-1",
      accion: "CICLO_CERRADO",
      entidadTipo: "CicloPulso",
      entidadId: "ciclo-1",
    });

    expect(cliente.registroAuditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ detalle: undefined }) }),
    );
  });

  it("NUNCA lanza -- un fallo del cliente (Neon caido, etc.) se atrapa en silencio", async () => {
    const cliente = clienteFalso({ createImpl: () => Promise.reject(new Error("conexion caida")) });
    tenantClientMock.mockReturnValue(cliente);
    const { registrarAuditoria } = await import("../registrarAuditoria");

    await expect(
      registrarAuditoria({
        empresaId: "empresa-1",
        usuarioId: "usuario-1",
        accion: "OBSERVACION_KPI_CONFIRMADA",
        entidadTipo: "ObservacionKpi",
        entidadId: "obs-1",
      }),
    ).resolves.toBeUndefined();
  });

  it("un tenantClient() que lanza AL CONSTRUIRSE (nunca llega a .create) tambien se atrapa en silencio", async () => {
    tenantClientMock.mockImplementation(() => {
      throw new Error("empresaId vacio");
    });
    const { registrarAuditoria } = await import("../registrarAuditoria");

    await expect(
      registrarAuditoria({
        empresaId: "",
        usuarioId: "usuario-1",
        accion: "CADENA_CREADA",
        entidadTipo: "Cadena",
        entidadId: "cadena-1",
      }),
    ).resolves.toBeUndefined();
  });
});
