// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));

import TransicionarCitaPanel from "../TransicionarCitaPanel";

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

describe("TransicionarCitaPanel", () => {
  it("renderiza ambos botones (aprobar/rechazar), ninguno deshabilitado al inicio", () => {
    render(<TransicionarCitaPanel id="cita-1" />);
    expect(screen.getByRole("button", { name: "Aprobar y publicar" }).hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("button", { name: "Rechazar" }).hasAttribute("disabled")).toBe(false);
  });

  it("aprobar -- POST con estadoNuevo=PUBLICADA, mensaje de exito, router.refresh()", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, cita: { id: "cita-1", estadoAnterior: "PENDIENTE_REVISION", estadoNuevo: "PUBLICADA", revisadaEn: "2026-12-16T00:00:00.000Z" } }),
    );
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Aprobar y publicar" }));

    await screen.findByText(/PENDIENTE_REVISION → PUBLICADA/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/plataforma/citas-cualitativas/cita-1/transicion",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ estadoNuevo: "PUBLICADA" }) }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("rechazar -- POST con estadoNuevo=RECHAZADA", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, cita: { id: "cita-1", estadoAnterior: "PENDIENTE_REVISION", estadoNuevo: "RECHAZADA", revisadaEn: "2026-12-16T00:00:00.000Z" } }),
    );
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Rechazar" }));

    await screen.findByText(/PENDIENTE_REVISION → RECHAZADA/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/plataforma/citas-cualitativas/cita-1/transicion",
      expect.objectContaining({ body: JSON.stringify({ estadoNuevo: "RECHAZADA" }) }),
    );
  });

  it("mientras envia una decision, AMBOS botones quedan deshabilitados (nunca se puede disparar la otra decision en simultaneo)", async () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Aprobar y publicar" }));

    expect(screen.getByRole("button", { name: "Publicando..." }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Rechazar" }).hasAttribute("disabled")).toBe(true);
  });

  it("transicion invalida (409, cita ya terminal) -- mensaje especifico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "TRANSICION_INVALIDA" }));
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Aprobar y publicar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya fue revisada/);
  });

  it("conflicto de concurrencia (409) -- mensaje especifico que pide recargar", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "CONFLICTO_CONCURRENCIA" }));
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Rechazar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Recargá/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<TransicionarCitaPanel id="cita-1" />);

    await usuario.click(screen.getByRole("button", { name: "Aprobar y publicar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });
});
