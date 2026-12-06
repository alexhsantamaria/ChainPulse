// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const requireInvestigadorOrRedirectMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorOrRedirect: (...args: unknown[]) => requireInvestigadorOrRedirectMock(...args),
}));

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/listadosInvestigador", () => ({
  listarSolicitudesExportacionInvestigador: (...args: unknown[]) => listarMock(...args),
}));

vi.mock("../SolicitudCard", () => ({
  default: ({ solicitud }: { solicitud: { id: string } }) => <li data-testid="solicitud-card">{solicitud.id}</li>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SolicitudesInvestigadorPage", () => {
  it("sin solicitudes -- estado vacio", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    listarMock.mockResolvedValue([]);
    const { default: Page } = await import("../page");

    render(await Page());

    expect(screen.getByText(/Todavía no enviaste ninguna solicitud/)).toBeTruthy();
    expect(screen.queryAllByTestId("solicitud-card")).toHaveLength(0);
  });

  it("filtra por el usuarioId de la sesion vigente, nunca uno fijo", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "investigador-xyz", rol: "INVESTIGADOR" });
    listarMock.mockResolvedValue([
      { id: "sol-1", estado: "PENDIENTE", formato: "CSV", createdAt: new Date(), datasetVersionNumero: 1 },
    ]);
    const { default: Page } = await import("../page");

    render(await Page());

    expect(listarMock).toHaveBeenCalledWith("investigador-xyz");
    expect(screen.getAllByTestId("solicitud-card")).toHaveLength(1);
  });
});
