// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- foco y anuncios accesibles agregados a
// DeclaracionOtifProveedorWizard.tsx (incremento de accesibilidad,
// 2026-12-13). Mismo patron y mismo alcance que
// otif/__tests__/DeclaracionOtifWizard.a11y.test.tsx (ver su comentario
// de cabecera) -- este wizard comparte EXACTAMENTE la misma logica de
// foco/anuncio (mismo hook, mismo componente de region viva), solo
// difiere en la forma del resultado (arreglo `resultados`, no un unico
// `resultado`).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeclaracionOtifProveedorWizard from "../DeclaracionOtifProveedorWizard";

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

const RESULTADO_PROVEEDOR = {
  proveedorAlias: "Proveedor A",
  proveedorAliasClave: "proveedor a",
  resultado: {
    valor: 0.9,
    numerador: 90,
    denominador: 100,
    filasEvaluadas: 100,
    filasExcluidas: 0,
    cobertura: 1,
    advertencias: [] as string[],
    ruleVersion: "otif-proveedor-v1",
  },
};

async function completarFormularioManual() {
  render(<DeclaracionOtifProveedorWizard cadenas={CADENAS} />);
  const usuario = userEvent.setup();
  await usuario.type(screen.getByLabelText(/Proveedor/), "Proveedor A");
  fireEvent.change(screen.getByLabelText(/Período -- inicio/), { target: { value: "2026-09-01" } });
  fireEvent.change(screen.getByLabelText(/Período -- fin/), { target: { value: "2026-09-30" } });
  await usuario.type(screen.getByLabelText(/Numerador/), "90");
  await usuario.type(screen.getByLabelText(/Denominador/), "100");
  return usuario;
}

describe("DeclaracionOtifProveedorWizard -- accesibilidad (foco + anuncios)", () => {
  it("error de previsualizacion -- aparece en la region viva, sin cambiar de paso", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: false, error: "CADENA_INEXISTENTE" });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const region = await screen.findByRole("status");
    expect(region.textContent).toBe("No se encontró la cadena seleccionada.");
    expect(screen.getByRole("button", { name: "Previsualizar" })).toBeTruthy();
  });

  it("previsualizar con éxito -- el foco llega al encabezado 'Previsualización' y el anuncio aparece en la region viva", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultados: [RESULTADO_PROVEEDOR], filasInterpretadas: [] });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const encabezado = await screen.findByRole("heading", { name: "Previsualización" });
    expect(document.activeElement).toBe(encabezado);
    expect(screen.getByRole("status").textContent).toBe("Previsualización calculada.");
  });

  it("confirmar con éxito (un solo proveedor) -- el foco llega al encabezado de confirmación y el anuncio usa singular", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultados: [RESULTADO_PROVEEDOR], filasInterpretadas: [] });
    fetchJsonSeguroMock.mockResolvedValueOnce({
      ok: true,
      resultados: [{ ...RESULTADO_PROVEEDOR, observacionId: "obs-1" }],
    });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
    await screen.findByRole("heading", { name: "Previsualización" });

    await usuario.click(screen.getByRole("button", { name: "Confirmar y guardar" }));

    const encabezado = await screen.findByRole("heading", { name: "Observación OTIF Proveedor confirmada." });
    expect(document.activeElement).toBe(encabezado);
    expect(screen.getByRole("status").textContent).toBe("Observación OTIF Proveedor confirmada.");
    expect(routerRefreshMock).toHaveBeenCalledTimes(1);

    const payloadPrevisualizar = JSON.parse(
      (fetchJsonSeguroMock.mock.calls[0]?.[1] as RequestInit).body as string,
    );
    const payloadConfirmar = JSON.parse((fetchJsonSeguroMock.mock.calls[1]?.[1] as RequestInit).body as string);
    expect(payloadConfirmar).toEqual(payloadPrevisualizar);
    expect(payloadConfirmar).toEqual({
      modo: "manual",
      cadenaId: "cadena-1",
      periodoInicio: "2026-09-01",
      periodoFin: "2026-09-30",
      proveedorAlias: "Proveedor A",
      numerador: 90,
      denominador: 100,
    });
  });

  it("la región viva (role=status) es el MISMO nodo DOM antes y después de pasar de 'formulario' a 'previsualización'", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultados: [RESULTADO_PROVEEDOR], filasInterpretadas: [] });
    const usuario = await completarFormularioManual();
    const regionAntes = screen.getByRole("status");

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
    await screen.findByRole("heading", { name: "Previsualización" });

    expect(screen.getByRole("status")).toBe(regionAntes);
  });
});
