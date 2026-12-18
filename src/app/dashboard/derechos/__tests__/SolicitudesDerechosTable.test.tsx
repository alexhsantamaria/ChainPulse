// @vitest-environment jsdom
//
// Pruebas de render real -- mismo patron que TransicionarPreguntaPanel.
// test.tsx: fetch global mockeado con vi.stubGlobal, useRouter mockeado
// (next/navigation). Cubre: payload enviado a procesar-manual, los 3
// desenlaces (procesada=true, procesada=false, error), router.refresh()
// solo tras una resolucion exitosa, y el boton deshabilitado cuando el
// canal de soporte esta deshabilitado.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SolicitudesDerechosTable, { type SolicitudPendiente } from "../SolicitudesDerechosTable";

const fetchMock = vi.fn();
const routerRefreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const SOLICITUD: SolicitudPendiente = {
  id: "sol-1",
  evaluacionExpresV2Id: "eval-1",
  tipo: "RETIRO_CONSENTIMIENTO",
  alcanceRetiro: "DIAGNOSTICO",
  createdAt: "2026-12-10T10:00:00.000Z",
  expiraEn: "2026-12-17T10:00:00.000Z",
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("SolicitudesDerechosTable", () => {
  it("lista vacia -- mensaje, sin tabla", () => {
    render(<SolicitudesDerechosTable solicitudes={[]} canalHabilitado={true} />);
    expect(screen.getByText("No hay solicitudes pendientes.")).toBeTruthy();
  });

  it("resolver -- envia solicitudId por POST a procesar-manual, procesada=true muestra 'Resuelta.' y llama router.refresh()", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, procesada: true }));

    render(<SolicitudesDerechosTable solicitudes={[SOLICITUD]} canalHabilitado={true} />);
    await usuario.click(screen.getByRole("button", { name: "Resolver" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/derechos/procesar-manual");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ solicitudId: "sol-1" });

    const mensaje = await screen.findByRole("status");
    expect(mensaje.textContent).toBe("Resuelta.");
    await waitFor(() => expect(routerRefreshMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Resuelta" })).toHaveProperty("disabled", true);
  });

  it("resolver -- procesada=false muestra el mensaje de 'nada que aplicar', igual llama router.refresh()", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, procesada: false }));

    render(<SolicitudesDerechosTable solicitudes={[SOLICITUD]} canalHabilitado={true} />);
    await usuario.click(screen.getByRole("button", { name: "Resolver" }));

    const mensaje = await screen.findByRole("status");
    expect(mensaje.textContent).toMatch(/no encontró nada que aplicar/);
    await waitFor(() => expect(routerRefreshMock).toHaveBeenCalledTimes(1));
  });

  it("resolver -- error (403 canal deshabilitado) muestra el error real, nunca llama router.refresh()", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(403, { ok: false, error: "CANAL_SOPORTE_DESHABILITADO" }));

    render(<SolicitudesDerechosTable solicitudes={[SOLICITUD]} canalHabilitado={true} />);
    await usuario.click(screen.getByRole("button", { name: "Resolver" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("Error: CANAL_SOPORTE_DESHABILITADO");
    expect(routerRefreshMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Resolver" })).toHaveProperty("disabled", false);
  });

  it("canalHabilitado=false -- el boton de resolver esta deshabilitado de entrada, sin llamar fetch", async () => {
    const usuario = userEvent.setup();
    render(<SolicitudesDerechosTable solicitudes={[SOLICITUD]} canalHabilitado={false} />);

    const boton = screen.getByRole("button", { name: "Resolver" });
    expect(boton).toHaveProperty("disabled", true);
    await usuario.click(boton).catch(() => {});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
