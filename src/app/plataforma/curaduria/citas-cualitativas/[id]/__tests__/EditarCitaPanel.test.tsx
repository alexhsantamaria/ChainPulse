// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));

import EditarCitaPanel from "../EditarCitaPanel";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderPanel() {
  return render(
    <EditarCitaPanel id="cita-1" textoInicial="texto original" dimensionInicial={null} valorInicial={null} />,
  );
}

describe("EditarCitaPanel", () => {
  it("precarga el texto inicial en el textarea", () => {
    renderPanel();
    const textarea = screen.getByLabelText("Texto redactado") as HTMLTextAreaElement;
    expect(textarea.value).toBe("texto original");
  });

  it("el campo de valor de segmento solo aparece cuando se elige una dimension", async () => {
    const usuario = userEvent.setup();
    renderPanel();

    expect(screen.queryByLabelText("Valor del segmento")).toBeNull();

    await usuario.selectOptions(screen.getByLabelText("Dimensión de segmento (opcional)"), "sector");
    expect(screen.getByLabelText("Valor del segmento")).toBeTruthy();

    await usuario.selectOptions(screen.getByLabelText("Dimensión de segmento (opcional)"), "");
    expect(screen.queryByLabelText("Valor del segmento")).toBeNull();
  });

  it("elegir una dimension sin completar el valor -- error de validacion en el cliente, nunca llama al fetch", async () => {
    const usuario = userEvent.setup();
    renderPanel();

    await usuario.selectOptions(screen.getByLabelText("Dimensión de segmento (opcional)"), "pais");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no puede quedar vacío/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guardado exitoso -- PATCH con el body completo (texto + segmento null), mensaje de exito, router.refresh()", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, cita: {} }));
    const usuario = userEvent.setup();
    renderPanel();

    await usuario.clear(screen.getByLabelText("Texto redactado"));
    await usuario.type(screen.getByLabelText("Texto redactado"), "texto editado");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await screen.findByText("Cambios guardados.");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/plataforma/citas-cualitativas/cita-1",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ textoRedactado: "texto editado", dimensionSegmento: null, valorSegmento: null }),
      }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("guardado exitoso con segmento -- envia dimensionSegmento/valorSegmento poblados", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, cita: {} }));
    const usuario = userEvent.setup();
    renderPanel();

    await usuario.selectOptions(screen.getByLabelText("Dimensión de segmento (opcional)"), "tecnologia");
    await usuario.type(screen.getByLabelText("Valor del segmento"), "IoT");
    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, opciones] = fetchMock.mock.calls[0]!;
    expect(JSON.parse((opciones as RequestInit).body as string)).toEqual({
      textoRedactado: "texto original",
      dimensionSegmento: "tecnologia",
      valorSegmento: "IoT",
    });
  });

  it("cita ya no editable (409) -- mensaje especifico, nunca generico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "CITA_NO_EDITABLE" }));
    const usuario = userEvent.setup();
    renderPanel();

    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya fue revisada/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    renderPanel();

    await usuario.click(screen.getByRole("button", { name: "Guardar cambios" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });
});
