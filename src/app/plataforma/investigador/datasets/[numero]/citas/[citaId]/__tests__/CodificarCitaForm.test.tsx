// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));

import CodificarCitaForm from "../CodificarCitaForm";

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

describe("CodificarCitaForm", () => {
  it("sin sugerencia -- el campo etiqueta arranca vacio, sin nota de sugerencia", () => {
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    const input = screen.getByLabelText("Etiqueta del código") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(screen.queryByText(/Sugerencia del sistema/)).toBeNull();
  });

  it("con sugerencia -- precarga la etiqueta sugerida y muestra la nota con el % de similitud", () => {
    render(
      <CodificarCitaForm
        numeroDataset={3}
        citaId="cita-1"
        yaCodificada={false}
        sugerencia={{ codigoId: "cod-1", etiqueta: "retraso aduanero", citaIdMasParecida: "cita-2", similitud: 0.42 }}
      />,
    );

    const input = screen.getByLabelText("Etiqueta del código") as HTMLInputElement;
    expect(input.value).toBe("retraso aduanero");
    expect(screen.getByText(/Sugerencia del sistema/).textContent).toMatch(/42%/);
  });

  it("yaCodificada=true -- muestra la nota informativa, nunca bloquea el formulario", () => {
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={true} sugerencia={null} />);

    expect(screen.getByText(/ya tiene al menos un código asignado/)).toBeTruthy();
    expect(screen.getByLabelText("Etiqueta del código").hasAttribute("disabled")).toBe(false);
  });

  it("etiqueta vacia -- error de validacion en el cliente, nunca llama al fetch", async () => {
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no puede quedar vacía/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guardado exitoso -- POST con la etiqueta, mensaje con la etiqueta y el origen devueltos, router.refresh()", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, { ok: true, asignacion: { id: "asig-1", citaId: "cita-1", codigoId: "cod-1", etiqueta: "retraso aduanero", origen: "MANUAL", createdAt: "2026-12-16T00:00:00.000Z" } }),
    );
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.type(screen.getByLabelText("Etiqueta del código"), "retraso aduanero");
    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    await screen.findByText(/Código "retraso aduanero" asignado/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/research/datasets/3/citas/cita-1/codigos",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ etiqueta: "retraso aduanero" }) }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("codigo ya asignado (409) -- mensaje especifico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "CODIGO_YA_ASIGNADO" }));
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.type(screen.getByLabelText("Etiqueta del código"), "retraso aduanero");
    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya está asignado/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.type(screen.getByLabelText("Etiqueta del código"), "x");
    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });

  // I6-25 ("notas", matriz v12 S14.2).
  it("con notas escritas -- se incluyen en el body, y el campo se limpia tras un envio exitoso", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        ok: true,
        asignacion: {
          id: "asig-1",
          citaId: "cita-1",
          codigoId: "cod-1",
          etiqueta: "retraso aduanero",
          origen: "MANUAL",
          notas: "contexto adicional",
          createdAt: "2026-12-16T00:00:00.000Z",
        },
      }),
    );
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.type(screen.getByLabelText("Etiqueta del código"), "retraso aduanero");
    await usuario.type(screen.getByLabelText("Notas (opcional)"), "contexto adicional");
    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    await screen.findByText(/Código "retraso aduanero" asignado/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/research/datasets/3/citas/cita-1/codigos",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ etiqueta: "retraso aduanero", notas: "contexto adicional" }),
      }),
    );
    expect((screen.getByLabelText("Notas (opcional)") as HTMLTextAreaElement).value).toBe("");
  });

  it("notas en blanco (solo espacios) -- nunca se envia la clave notas en el body", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        ok: true,
        asignacion: { id: "asig-1", citaId: "cita-1", codigoId: "cod-1", etiqueta: "x", origen: "MANUAL", notas: null, createdAt: "2026-12-16T00:00:00.000Z" },
      }),
    );
    const usuario = userEvent.setup();
    render(<CodificarCitaForm numeroDataset={3} citaId="cita-1" yaCodificada={false} sugerencia={null} />);

    await usuario.type(screen.getByLabelText("Etiqueta del código"), "x");
    await usuario.type(screen.getByLabelText("Notas (opcional)"), "   ");
    await usuario.click(screen.getByRole("button", { name: "Guardar código" }));

    await screen.findByText(/Código "x" asignado/);
    const cuerpoEnviado = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect("notas" in cuerpoEnviado).toBe(false);
  });
});
