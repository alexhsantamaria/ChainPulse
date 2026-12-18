// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const listarMock = vi.fn();
vi.mock("@/infra/investigacion/listadosInvestigador", () => ({
  listarPreguntasSugeridasAprobadas: (...args: unknown[]) => listarMock(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PreguntasSugeridasInvestigadorPage", () => {
  it("sin preguntas aprobadas -- muestra el estado vacio, sin enlaces", async () => {
    listarMock.mockResolvedValue([]);
    const { default: PreguntasSugeridasInvestigadorPage } = await import("../page");

    render(await PreguntasSugeridasInvestigadorPage());

    expect(screen.getByText(/Todavía no hay ninguna pregunta sugerida aprobada/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("con preguntas aprobadas -- un enlace por pregunta, con texto/rol/fecha, nunca el id visible como texto", async () => {
    listarMock.mockResolvedValue([
      {
        id: "preg-1",
        texto: "¿Y el transporte interno?",
        razon: "GAP_COBERTURA",
        rolSugerido: "LOGISTICA",
        decisionAyuda: null,
        createdAt: new Date("2026-12-01"),
        estadoCambiadoEn: new Date("2026-12-02"),
      },
      {
        id: "preg-2",
        texto: "¿Hay trazabilidad de lote?",
        razon: "GAP_COBERTURA",
        rolSugerido: null,
        decisionAyuda: null,
        createdAt: new Date("2026-11-20"),
        estadoCambiadoEn: null,
      },
    ]);
    const { default: PreguntasSugeridasInvestigadorPage } = await import("../page");

    render(await PreguntasSugeridasInvestigadorPage());

    const enlaces = screen.getAllByRole("link");
    expect(enlaces).toHaveLength(2);
    expect(enlaces[0]!.getAttribute("href")).toBe("/plataforma/investigador/preguntas-sugeridas/preg-1");
    expect(enlaces[1]!.getAttribute("href")).toBe("/plataforma/investigador/preguntas-sugeridas/preg-2");
    expect(screen.getByText("¿Y el transporte interno?")).toBeTruthy();
    expect(screen.getByText(/Rol sugerido: LOGISTICA/)).toBeTruthy();
    expect(screen.getByText(/sin fecha/)).toBeTruthy();
  });
});
