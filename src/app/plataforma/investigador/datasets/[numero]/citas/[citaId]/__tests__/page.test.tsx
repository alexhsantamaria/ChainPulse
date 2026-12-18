// @vitest-environment jsdom
// Mismo patron que datasets/[numero]/__tests__/page.test.tsx, mas una
// capa adicional (obtenerCitaPublicadaConSugerencia) para el id de cita.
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

const obtenerCitaMock = vi.fn();
vi.mock("@/infra/investigacion/codificacionCitaCualitativa", () => ({
  obtenerCitaPublicadaConSugerencia: (...args: unknown[]) => obtenerCitaMock(...args),
}));

vi.mock("../CodificarCitaForm", () => ({
  default: ({ citaId, yaCodificada }: { citaId: string; yaCodificada: boolean }) => (
    <div data-testid="form-codificar">
      form para {citaId} (codificada: {String(yaCodificada)})
    </div>
  ),
}));

vi.mock("../MarcarAusenciaCodigoForm", () => ({
  default: ({ citaId, yaMarcadaSinCodigo }: { citaId: string; yaMarcadaSinCodigo: boolean }) => (
    <div data-testid="form-sin-codigo">
      form sin-codigo para {citaId} (yaMarcadaSinCodigo: {String(yaMarcadaSinCodigo)})
    </div>
  ),
}));

function construirParams(numero: string, citaId: string) {
  return { params: Promise.resolve({ numero, citaId }) };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DetalleCitaInvestigadorPage", () => {
  it("numero con formato invalido -- 'Cita no disponible', nunca autoriza ni consulta la cita", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    const { default: Page } = await import("../page");

    render(await Page(construirParams("no-es-numero", "cita-1")));

    expect(screen.getByText("Cita no disponible")).toBeTruthy();
    expect(autorizarMock).not.toHaveBeenCalled();
    expect(obtenerCitaMock).not.toHaveBeenCalled();
  });

  it("dataset no autorizado -- 'Cita no disponible', nunca consulta la cita", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockResolvedValue({ autorizado: false, codigoHttp: 404, motivo: "DATASET_NO_DISPONIBLE" });
    const { default: Page } = await import("../page");

    render(await Page(construirParams("999", "cita-1")));

    expect(screen.getByText("Cita no disponible")).toBeTruthy();
    expect(obtenerCitaMock).not.toHaveBeenCalled();
  });

  it("cita no disponible (inexistente / otro dataset / no PUBLICADA) -- 'Cita no disponible'", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockResolvedValue({ autorizado: true, datasetVersion: { id: "cuid-1", numero: 3 } });
    obtenerCitaMock.mockResolvedValue({ ok: false, codigoHttp: 404, motivo: "CITA_NO_DISPONIBLE" });
    const { default: Page } = await import("../page");

    render(await Page(construirParams("3", "cita-inexistente")));

    expect(screen.getByText("Cita no disponible")).toBeTruthy();
  });

  it("cita disponible -- muestra el texto, el formulario de codificacion, nunca un id interno", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockResolvedValue({ autorizado: true, datasetVersion: { id: "cuid-interno-no-deberia-verse", numero: 3 } });
    obtenerCitaMock.mockResolvedValue({
      ok: true,
      detalle: {
        cita: {
          id: "cita-1",
          textoRedactado: "el proveedor no avisó el retraso",
          dimensionSegmento: null,
          valorSegmento: null,
          createdAt: new Date("2026-12-16T00:00:00.000Z"),
          codificada: false,
          marcadaSinCodigo: true,
        },
        sugerencia: null,
      },
    });
    const { default: Page } = await import("../page");

    render(await Page(construirParams("3", "cita-1")));

    expect(screen.getByText("el proveedor no avisó el retraso")).toBeTruthy();
    expect(screen.getByTestId("form-codificar").textContent).toBe("form para cita-1 (codificada: false)");
    expect(screen.getByTestId("form-sin-codigo").textContent).toBe(
      "form sin-codigo para cita-1 (yaMarcadaSinCodigo: true)",
    );
    expect(screen.queryByText(/cuid-interno/)).toBeNull();
    expect(obtenerCitaMock).toHaveBeenCalledWith("cuid-interno-no-deberia-verse", "cita-1");
  });

  it("fallo de registro de auditoria -- 'Cita no disponible' (mensaje de servicio)", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({ usuarioId: "inv-1", rol: "INVESTIGADOR" });
    autorizarMock.mockRejectedValue(new FalloRegistroAuditoriaErrorFake("fallo"));
    const { default: Page } = await import("../page");

    render(await Page(construirParams("3", "cita-1")));

    expect(screen.getByText("Cita no disponible")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/Intentá de nuevo/);
  });
});
