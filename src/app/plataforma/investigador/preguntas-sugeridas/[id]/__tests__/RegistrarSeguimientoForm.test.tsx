// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import RegistrarSeguimientoForm from "../RegistrarSeguimientoForm";

const fetchJsonSeguroMock = vi.fn();
vi.mock("@/infra/http/fetchJsonSeguro", () => ({
  fetchJsonSeguro: (...args: unknown[]) => fetchJsonSeguroMock(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RegistrarSeguimientoForm", () => {
  it("envia nota + veredicto a POST /api/follow-ups con el preguntaSugeridaId recibido, nunca estadoNuevo", async () => {
    fetchJsonSeguroMock.mockResolvedValue({ ok: true, seguimiento: { id: "seg-1", veredicto: "CONFIRMA" } });
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-1" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "La evaluación posterior lo confirmó." } });
    fireEvent.change(screen.getByLabelText("Veredicto (opcional)"), { target: { value: "CONFIRMA" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar seguimiento" }));

    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());

    expect(fetchJsonSeguroMock).toHaveBeenCalledWith("/api/follow-ups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preguntaSugeridaId: "preg-1",
        nota: "La evaluación posterior lo confirmó.",
        veredicto: "CONFIRMA",
      }),
    });
    expect(screen.getByText("Seguimiento registrado.")).toBeTruthy();
    // El formulario se limpia -- permite enviar otro seguimiento despues.
    expect((screen.getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("");
  });

  it("sin veredicto elegido -- el body nunca incluye la clave veredicto (ni siquiera como string vacio)", async () => {
    fetchJsonSeguroMock.mockResolvedValue({ ok: true, seguimiento: { id: "seg-2", veredicto: null } });
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-2" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Nota sin veredicto." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar seguimiento" }));

    await waitFor(() => expect(fetchJsonSeguroMock).toHaveBeenCalled());

    const cuerpo = JSON.parse(fetchJsonSeguroMock.mock.calls[0]![1].body as string);
    expect(cuerpo).toEqual({ preguntaSugeridaId: "preg-2", nota: "Nota sin veredicto." });
    expect("veredicto" in cuerpo).toBe(false);
  });

  it("nota vacia (solo espacios) -- el boton queda deshabilitado, nunca llega a fetch", async () => {
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-3" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "   " } });

    expect(screen.getByRole("button", { name: "Registrar seguimiento" })).toHaveProperty("disabled", true);
    expect(fetchJsonSeguroMock).not.toHaveBeenCalled();
  });

  it("PREGUNTA_NO_ENCONTRADA -- muestra el mensaje de error especifico, no limpia la nota", async () => {
    fetchJsonSeguroMock.mockResolvedValue({ ok: false, error: "PREGUNTA_NO_ENCONTRADA" });
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-4" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Una nota cualquiera." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar seguimiento" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());

    expect(screen.getByText(/Esta pregunta sugerida ya no existe/)).toBeTruthy();
    expect((screen.getByLabelText("Nota") as HTMLTextAreaElement).value).toBe("Una nota cualquiera.");
  });

  it("ERROR_RED -- muestra el mensaje de conexion generico", async () => {
    fetchJsonSeguroMock.mockResolvedValue({ ok: false, error: "ERROR_RED" });
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-5" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Otra nota." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar seguimiento" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());

    expect(screen.getByText(/No se pudo conectar/)).toBeTruthy();
  });

  it("motivo desconocido -- muestra el mensaje de error generico de reintento", async () => {
    fetchJsonSeguroMock.mockResolvedValue({ ok: false, error: "ERROR_INTERNO" });
    render(<RegistrarSeguimientoForm preguntaSugeridaId="preg-6" />);

    fireEvent.change(screen.getByLabelText("Nota"), { target: { value: "Otra nota mas." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar seguimiento" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());

    expect(screen.getByText(/No se pudo registrar el seguimiento/)).toBeTruthy();
  });
});
