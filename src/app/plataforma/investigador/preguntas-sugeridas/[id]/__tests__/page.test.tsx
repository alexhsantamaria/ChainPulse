// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const obtenerMock = vi.fn();
const notFoundMock = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("@/infra/investigacion/listadosInvestigador", () => ({
  obtenerPreguntaSugeridaAprobadaPorId: (...args: unknown[]) => obtenerMock(...args),
}));
vi.mock("next/navigation", () => ({ notFound: () => notFoundMock() }));
vi.mock("../RegistrarSeguimientoForm", () => ({
  default: ({ preguntaSugeridaId }: { preguntaSugeridaId: string }) => (
    <div data-testid="form-seguimiento">form para {preguntaSugeridaId}</div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DetallePreguntaSugeridaInvestigadorPage", () => {
  it("pregunta APROBADA existente -- muestra el detalle y el formulario de seguimiento", async () => {
    obtenerMock.mockResolvedValue({
      id: "preg-1",
      texto: "¿Y el transporte interno?",
      razon: "GAP_COBERTURA",
      rolSugerido: "LOGISTICA",
      decisionAyuda: null,
      createdAt: new Date("2026-12-01"),
      estadoCambiadoEn: new Date("2026-12-02T10:00:00Z"),
    });
    const { default: DetallePreguntaSugeridaInvestigadorPage } = await import("../page");

    const elemento = await DetallePreguntaSugeridaInvestigadorPage({ params: Promise.resolve({ id: "preg-1" }) });
    render(elemento);

    expect(obtenerMock).toHaveBeenCalledWith("preg-1");
    expect(screen.getByText("¿Y el transporte interno?")).toBeTruthy();
    expect(screen.getByText("LOGISTICA")).toBeTruthy();
    expect(screen.getByTestId("form-seguimiento").textContent).toContain("preg-1");
  });

  it("pregunta inexistente (o no APROBADA, ya filtrada en la capa de infra) -- notFound(), nunca renderiza el formulario", async () => {
    obtenerMock.mockResolvedValue(null);
    const { default: DetallePreguntaSugeridaInvestigadorPage } = await import("../page");

    await expect(
      DetallePreguntaSugeridaInvestigadorPage({ params: Promise.resolve({ id: "preg-inexistente" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
