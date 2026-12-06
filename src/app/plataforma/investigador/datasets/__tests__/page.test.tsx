// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/listadosInvestigador", () => ({
  listarDatasetVersionesPublicadas: (...args: unknown[]) => listarMock(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DatasetsInvestigadorPage", () => {
  it("sin datasets publicados -- muestra el estado vacio, sin enlaces", async () => {
    listarMock.mockResolvedValue([]);
    const { default: DatasetsInvestigadorPage } = await import("../page");

    render(await DatasetsInvestigadorPage());

    expect(screen.getByText(/Todavía no hay ningún dataset publicado/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("con datasets publicados -- un enlace por dataset, con numero/totales/fecha, nunca un id interno", async () => {
    listarMock.mockResolvedValue([
      { numero: 3, totalOrganizaciones: 25, totalContribuciones: 140, publicadoEn: new Date("2026-12-01") },
      { numero: 2, totalOrganizaciones: 22, totalContribuciones: 110, publicadoEn: null },
    ]);
    const { default: DatasetsInvestigadorPage } = await import("../page");

    render(await DatasetsInvestigadorPage());

    const enlaces = screen.getAllByRole("link");
    expect(enlaces).toHaveLength(2);
    expect(enlaces[0]!.getAttribute("href")).toBe("/plataforma/investigador/datasets/3");
    expect(enlaces[1]!.getAttribute("href")).toBe("/plataforma/investigador/datasets/2");
    expect(screen.getByText(/25 organizaciones/)).toBeTruthy();
    expect(screen.getByText(/sin fecha de publicación/)).toBeTruthy();
  });
});
