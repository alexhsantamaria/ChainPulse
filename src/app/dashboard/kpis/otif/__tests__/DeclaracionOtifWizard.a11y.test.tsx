// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- foco y anuncios accesibles agregados a
// DeclaracionOtifWizard.tsx (incremento de accesibilidad, 2026-12-13; ver
// docs/engineering/auditoria-accesibilidad-wizards-kpi-2026-12-13.md,
// H1). Mismo patron que ConsultasPanel.test.tsx (@testing-library/react +
// jsdom, sin jest-dom): fetchJsonSeguro mockeado. next/navigation
// tambien se mockea aca (useRouter) porque este componente SI lo usa
// (router.refresh() al confirmar) -- sin esto, montarlo bajo jsdom sin un
// AppRouterContext revienta (ver el comentario de
// otif/__tests__/page.test.ts, que documenta el mismo problema).
//
// Este archivo prueba SOLO el agregado de accesibilidad -- la
// construccion de payload/mensajes de error ya esta cubierta en
// __tests__/construirMensajeError.test.ts y no se repite aca (salvo UNA
// aserción de que el payload de confirmar sigue siendo identico al de
// previsualizar, para dejar constancia de que este cambio no tocó la
// logica de negocio).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeclaracionOtifWizard from "../DeclaracionOtifWizard";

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
  valor: 0.9,
  numerador: 90,
  denominador: 100,
  filasEvaluadas: 100,
  filasExcluidas: 0,
  cobertura: 1,
  advertencias: [] as string[],
  ruleVersion: "otif-v1",
};

function payloadDeLaLlamada(indice: number): unknown {
  const init = fetchJsonSeguroMock.mock.calls[indice]?.[1] as RequestInit | undefined;
  if (!init?.body) throw new Error(`La llamada ${indice} no tiene body -- revisar el mock`);
  return JSON.parse(init.body as string);
}

async function completarFormularioManual() {
  render(<DeclaracionOtifWizard cadenas={CADENAS} />);
  const usuario = userEvent.setup();
  fireEvent.change(screen.getByLabelText(/Período -- inicio/), { target: { value: "2026-09-01" } });
  fireEvent.change(screen.getByLabelText(/Período -- fin/), { target: { value: "2026-09-30" } });
  await usuario.type(screen.getByLabelText(/Numerador/), "90");
  await usuario.type(screen.getByLabelText(/Denominador/), "100");
  return usuario;
}

describe("DeclaracionOtifWizard -- accesibilidad (foco + anuncios)", () => {
  it("error de previsualizacion -- aparece en la region viva, sin cambiar de paso (el formulario sigue montado)", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: false, error: "CADENA_INEXISTENTE" });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const region = await screen.findByRole("status");
    expect(region.textContent).toBe("No se encontró la cadena seleccionada.");
    // Sigue en el paso "formulario" -- el boton "Previsualizar" sigue
    // presente (no se desmonto el formulario ni se monto ningun
    // encabezado de previsualizacion/confirmacion).
    expect(screen.getByRole("button", { name: "Previsualizar" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Previsualización" })).toBeNull();
  });

  it("previsualizar con éxito -- el foco llega al encabezado 'Previsualización' y el anuncio aparece en la region viva", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultado: RESULTADO_OK, filasInterpretadas: [] });
    const usuario = await completarFormularioManual();

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));

    const encabezado = await screen.findByRole("heading", { name: "Previsualización" });
    expect(document.activeElement).toBe(encabezado);
    expect(screen.getByRole("status").textContent).toBe("Previsualización calculada.");
  });

  it(
    "confirmar con éxito -- el foco llega al encabezado de confirmación, el anuncio aparece en la region viva, " +
      "router.refresh() se llama, y el payload de confirmar es IDÉNTICO al de previsualizar",
    async () => {
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultado: RESULTADO_OK, filasInterpretadas: [] });
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultado: RESULTADO_OK });
      const usuario = await completarFormularioManual();

      await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
      await screen.findByRole("heading", { name: "Previsualización" });

      await usuario.click(screen.getByRole("button", { name: "Confirmar y guardar" }));

      const encabezado = await screen.findByRole("heading", { name: "Observación OTIF confirmada." });
      expect(document.activeElement).toBe(encabezado);
      expect(screen.getByRole("status").textContent).toBe("Observación OTIF confirmada.");
      expect(routerRefreshMock).toHaveBeenCalledTimes(1);

      expect(payloadDeLaLlamada(1)).toEqual(payloadDeLaLlamada(0));
      expect(payloadDeLaLlamada(0)).toEqual({
        modo: "manual",
        cadenaId: "cadena-1",
        periodoInicio: "2026-09-01",
        periodoFin: "2026-09-30",
        numerador: 90,
        denominador: 100,
      });
    },
  );

  it("la región viva (role=status) es el MISMO nodo DOM antes y después de pasar de 'formulario' a 'previsualización'", async () => {
    // Requisito de la ronda de correccion: un wrapper compartido
    // persistente mantiene la region viva montada entre pasos -- antes,
    // cada paso montaba su propia RegionAnuncioKpi y la region se
    // desmontaba/remontaba en cada cambio de paso.
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, resultado: RESULTADO_OK, filasInterpretadas: [] });
    const usuario = await completarFormularioManual();
    const regionAntes = screen.getByRole("status");

    await usuario.click(screen.getByRole("button", { name: "Previsualizar" }));
    await screen.findByRole("heading", { name: "Previsualización" });

    expect(screen.getByRole("status")).toBe(regionAntes);
  });
});
