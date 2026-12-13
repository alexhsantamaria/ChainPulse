// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- foco y anuncios accesibles agregados a
// DeclaracionStockoutWizard.tsx (incremento de accesibilidad,
// 2026-12-13). Mismo patron y mismo alcance que
// otif/__tests__/DeclaracionOtifWizard.a11y.test.tsx (ver su comentario
// de cabecera).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeclaracionStockoutWizard from "../DeclaracionStockoutWizard";

const fetchJsonSeguroMock = vi.fn();
vi.mock("@/infra/http/fetchJsonSeguro", () => ({
  fetchJsonSeguro: (...args: unknown[]) => fetchJsonSeguroMock(...args),
}));

const routerRefreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const CADENAS = [{ id: "cadena-1", nombre: "Cadena Uno" }];

const RESULTADO_OK = {
  valor: 0.1,
  numerador: 1,
  denominador: 10,
  filasEvaluadas: 1,
  filasExcluidas: 0,
  cobertura: 1,
  advertencias: [] as string[],
  ruleVersion: "stockout-v1",
};

function payloadDeLaLlamada(indice: number): unknown {
  const init = fetchJsonSeguroMock.mock.calls[indice]?.[1] as RequestInit | undefined;
  if (!init?.body) throw new Error(`La llamada ${indice} no tiene body -- revisar el mock`);
  return JSON.parse(init.body as string);
}

async function completarFormularioManual() {
  render(<DeclaracionStockoutWizard cadenas={CADENAS} />);
  const usuario = userEvent.setup();
  fireEvent.change(screen.getByLabelText(/Período -- inicio/), { target: { value: "2026-09-01" } });
  fireEvent.change(screen.getByLabelText(/Período -- fin/), { target: { value: "2026-09-30" } });
  await usuario.type(screen.getByLabelText(/SKU/), "SKU-001");
  await usuario.type(screen.getByLabelText(/Ubicación/), "LIMA");
  fireEvent.change(screen.getByLabelText(/Fecha de corte/), { target: { value: "2026-09-15" } });
  await usuario.type(screen.getByLabelText(/Stock disponible/), "0");
  return usuario;
}

describe("DeclaracionStockoutWizard -- accesibilidad (foco + anuncios)", () => {
  it("error de previsualizacion -- aparece en la region viva, sin cambiar de paso", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: false, error: "CADENA_INEXISTENTE" });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const region = await screen.findByRole("status");
    expect(region.textContent).toBe("No se encontró la cadena seleccionada.");
    expect(screen.getByRole("button", { name: "Previsualizar" })).toBeTruthy();
  });

  it("previsualizar con éxito -- el foco llega al encabezado 'Previsualización' y el anuncio aparece en la region viva", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({
      ok: true,
      resultado: RESULTADO_OK,
      filasInterpretadas: [],
      zonaHorariaEfectiva: "America/Lima",
    });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const encabezado = await screen.findByRole("heading", { name: "Previsualización" });
    expect(document.activeElement).toBe(encabezado);
    expect(screen.getByRole("status").textContent).toBe("Previsualización calculada.");
  });

  it(
    "confirmar con éxito -- el foco llega al encabezado de confirmación, el anuncio aparece en la region viva, " +
      "y el payload de confirmar es IDÉNTICO al de previsualizar",
    async () => {
      fetchJsonSeguroMock.mockResolvedValueOnce({
        ok: true,
        resultado: RESULTADO_OK,
        filasInterpretadas: [],
        zonaHorariaEfectiva: "America/Lima",
      });
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultado: RESULTADO_OK, zonaHorariaEfectiva: "America/Lima" });
      const usuario = await completarFormularioManual();

      await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
      await screen.findByRole("heading", { name: "Previsualización" });

      await usuario.click(screen.getByRole("button", { name: "Confirmar y guardar" }));

      const encabezado = await screen.findByRole("heading", { name: "Observación de Stockout confirmada." });
      expect(document.activeElement).toBe(encabezado);
      expect(screen.getByRole("status").textContent).toBe("Observación de Stockout confirmada.");
      expect(routerRefreshMock).toHaveBeenCalledTimes(1);

      expect(payloadDeLaLlamada(1)).toEqual(payloadDeLaLlamada(0));
      expect(payloadDeLaLlamada(0)).toEqual({
        modo: "manual",
        cadenaId: "cadena-1",
        periodoInicio: "2026-09-01",
        periodoFin: "2026-09-30",
        fila: { sku: "SKU-001", ubicacion: "LIMA", fechaCorte: "2026-09-15", stockDisponible: 0, activo: true },
      });
    },
  );

  it("la región viva (role=status) es el MISMO nodo DOM antes y después de pasar de 'formulario' a 'previsualización'", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({
      ok: true,
      resultado: RESULTADO_OK,
      filasInterpretadas: [],
      zonaHorariaEfectiva: "America/Lima",
    });
    const usuario = await completarFormularioManual();
    const regionAntes = screen.getByRole("status");

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
    await screen.findByRole("heading", { name: "Previsualización" });

    expect(screen.getByRole("status")).toBe(regionAntes);
  });
});
