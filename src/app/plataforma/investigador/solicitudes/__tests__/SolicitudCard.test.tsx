// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SolicitudCard from "../SolicitudCard";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { status, json: async () => body } as Response;
}

const SOLICITUD_BASE = { id: "sol-1", estado: "PENDIENTE", formato: "CSV", createdAt: new Date("2026-12-01"), datasetVersionNumero: 3 };

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("SolicitudCard -- visibilidad de acciones segun contrato", () => {
  it("PENDIENTE -- muestra Cancelar, nunca Descargar", () => {
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "PENDIENTE" }} />);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Descargar" })).toBeNull();
  });

  it("PROCESANDO -- muestra Cancelar, nunca Descargar", () => {
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "PROCESANDO" }} />);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Descargar" })).toBeNull();
  });

  it("COMPLETADA -- muestra Descargar, nunca Cancelar", () => {
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "COMPLETADA" }} />);
    expect(screen.getByRole("button", { name: "Descargar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  });

  it("FALLIDA/CANCELADA/EXPIRADA -- ni Cancelar ni Descargar, solo Actualizar estado", () => {
    for (const estado of ["FALLIDA", "CANCELADA", "EXPIRADA"]) {
      cleanup();
      render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado }} />);
      expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Descargar" })).toBeNull();
      expect(screen.getByRole("button", { name: "Actualizar estado" })).toBeTruthy();
    }
  });
});

describe("SolicitudCard -- Actualizar estado", () => {
  it("refleja el nuevo estado devuelto por GET /api/research/exports/:id", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, solicitud: { id: "sol-1", estado: "COMPLETADA", formato: "CSV" } }));
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "PROCESANDO" }} />);

    await usuario.click(screen.getByRole("button", { name: "Actualizar estado" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Descargar" })).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/research/exports/sol-1");
  });
});

describe("SolicitudCard -- Cancelar", () => {
  it("cancela y refleja CANCELADA; el boton Cancelar desaparece", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, solicitud: { id: "sol-1", estado: "CANCELADA", formato: "CSV" } }));
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "PENDIENTE" }} />);

    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/research/exports/sol-1/cancel");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
  });

  it("409 SOLICITUD_ESTADO_TERMINAL -- muestra alerta, nunca cambia el estado mostrado", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "SOLICITUD_ESTADO_TERMINAL" }));
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "PENDIENTE" }} />);

    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya no se puede cancelar/);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  });
});

describe("SolicitudCard -- Descargar", () => {
  it("exito -- navega a la URL firmada de inmediato, sin guardarla en ningun otro lugar visible", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, descarga: { url: "https://r2.example/firmada-xyz" } }));
    const assignMock = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: assignMock });
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "COMPLETADA" }} />);

    await usuario.click(screen.getByRole("button", { name: "Descargar" }));

    await waitFor(() => expect(assignMock).toHaveBeenCalledWith("https://r2.example/firmada-xyz"));
    expect(screen.queryByText(/r2\.example/)).toBeNull();
  });

  it("404 -- 'no disponible o expirado'", async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { ok: false }));
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "COMPLETADA" }} />);

    await usuario.click(screen.getByRole("button", { name: "Descargar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/no está disponible o ya expiró/);
  });

  it("503 -- 'indisponibilidad temporal'", async () => {
    fetchMock.mockResolvedValue(jsonResponse(503, { ok: false }));
    const usuario = userEvent.setup();
    render(<SolicitudCard solicitud={{ ...SOLICITUD_BASE, estado: "COMPLETADA" }} />);

    await usuario.click(screen.getByRole("button", { name: "Descargar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/temporalmente/);
  });
});
