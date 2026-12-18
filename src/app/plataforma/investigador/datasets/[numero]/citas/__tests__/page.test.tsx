// @vitest-environment jsdom
// Mismo patron EXACTO que datasets/[numero]/__tests__/page.test.tsx.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const requireInvestigadorOrRedirectMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorOrRedirect: (...args: unknown[]) => requireInvestigadorOrRedirectMock(...args),
}));

vi.mock("@/infra/prisma/client", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn({}) } }));

const autorizarMock = vi.fn();
class FalloRegistroAuditoriaErrorFake extends Error {}
vi.mock("@/infra/investigacion/accesoInvestigador", () => ({
  autorizarAccesoDatasetInvestigador: (...args: unknown[]) => autorizarMock(...args),
  ACCION_CONSULTAR_DATASET: "CONSULTAR_DATASET_INVESTIGADOR",
  FalloRegistroAuditoriaError: FalloRegistroAuditoriaErrorFake,
}));

vi.mock("../ListadoCitasPublicadasCliente", () => ({
  default: ({ numeroDataset }: { numeroDataset: number }) => <div data-testid="listado-citas">listado para v{numeroDataset}</div>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CitasDatasetInvestigadorPage", () => {
  it("numero con formato invalido -- estado 'no disponible', nunca llega a autorizar", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    const { default: Page } = await import("../page");

    render(await Page({ params: Promise.resolve({ numero: "no-es-numero" }) }));

    expect(screen.getByText("Dataset no disponible")).toBeTruthy();
    expect(autorizarMock).not.toHaveBeenCalled();
  });

  it("dataset no autorizado -- estado 'no disponible'", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { default: Page } = await import("../page");

    render(await Page({ params: Promise.resolve({ numero: "5" }) }));

    expect(screen.getByText("Dataset no disponible")).toBeTruthy();
  });

  it("dataset autorizado -- renderiza el listado con el numero correcto, nunca un id interno", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockResolvedValue({
      autorizado: true,
      datasetVersion: { id: "cuid-interno-no-deberia-verse", numero: 3 },
    });
    const { default: Page } = await import("../page");

    render(await Page({ params: Promise.resolve({ numero: "3" }) }));

    expect(screen.getByTestId("listado-citas").textContent).toBe("listado para v3");
    expect(screen.queryByText(/cuid-interno/)).toBeNull();
  });

  it("fallo de registro de auditoria -- estado 'servicio no disponible'", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockRejectedValue(new FalloRegistroAuditoriaErrorFake("fallo"));
    const { default: Page } = await import("../page");

    render(await Page({ params: Promise.resolve({ numero: "3" }) }));

    expect(screen.getByText("Servicio no disponible")).toBeTruthy();
  });
});
