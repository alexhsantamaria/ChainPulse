// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SolicitarExportacionForm from "../SolicitarExportacionForm";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown) {
  return { status, json: async () => body } as Response;
}

describe("SolicitarExportacionForm", () => {
  it("boton deshabilitado hasta que se escribe un proposito", () => {
    render(<SolicitarExportacionForm numeroDataset={3} />);
    expect((screen.getByRole("button", { name: "Solicitar exportación" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("envia POST con Content-Type, Idempotency-Key estable y el body correcto; 202 -- muestra 'creada'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "Estudio académico sobre resiliencia logística");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));

    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/research/datasets/3/export");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(typeof init.headers["Idempotency-Key"]).toBe("string");
    expect(init.headers["Idempotency-Key"].length).toBeGreaterThan(0);
    const body = JSON.parse(init.body);
    expect(body).toEqual({ formato: "CSV", proposito: "Estudio académico sobre resiliencia logística" });
    expect(screen.getByText("PENDIENTE")).toBeTruthy();
  });

  it("200 (repeticion idempotente) -- muestra 'reutilizada', nunca 'creada'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "mismo propósito de antes");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));

    await waitFor(() => expect(screen.getByText(/se reutilizó, no se creó una nueva/)).toBeTruthy());
  });

  it("409 SOLICITUD_EXPORTACION_ACTIVA -- muestra el mensaje especifico como alerta", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "SOLICITUD_EXPORTACION_ACTIVA" }));
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "otro intento");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/solicitud activa/);
  });

  it("fallo de red (fetch rechaza) -- muestra mensaje generico, nunca queda trabado en 'Enviando...'", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "intento con la red caída");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));

    await screen.findByRole("alert");
    expect((screen.getByRole("button", { name: "Solicitar exportación" }) as HTMLButtonElement).disabled).toBe(false);
  });

  // I6-21 -- filtros opcionales (colapsados por defecto).
  it("I6-21. muestra la seccion 'Filtros (opcional)' colapsada -- minimalismo de UX, no fuerza campos nuevos al investigador que no filtra", () => {
    render(<SolicitarExportacionForm numeroDataset={3} />);
    expect(screen.getByText("Filtros (opcional)")).toBeTruthy();
  });

  it("I6-21. sin tocar los filtros, el body nunca incluye la clave 'filtros'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "sin filtros");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body).not.toHaveProperty("filtros");
  });

  it("I6-21. llenando país (separado por coma) y período, el body incluye filtros normalizados en forma de arrays", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "con filtros");
    await usuario.type(screen.getByLabelText(/País/), "Perú, Colombia");
    const campoDesde = screen.getByLabelText("Desde") as HTMLInputElement;
    const campoHasta = screen.getByLabelText("Hasta") as HTMLInputElement;
    await usuario.type(campoDesde, "2026-01-01");
    await usuario.type(campoHasta, "2026-01-31");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.filtros).toEqual({ pais: ["Perú", "Colombia"], desde: "2026-01-01", hasta: "2026-01-31" });
  });

  it("I6-21. llenando tecnologia y periodo (agregadas en el follow-up del 2026-12-16), el body los incluye como arrays igual que las demas dimensiones", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "con tecnologia y periodo");
    await usuario.type(screen.getByLabelText(/Tecnología/), "sap_erp, excel");
    await usuario.type(screen.getByLabelText(/^Periodo/), "2026-T4");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.filtros).toEqual({ tecnologia: ["sap_erp", "excel"], periodo: ["2026-T4"] });
  });

  it("I6-21. un campo de filtro con solo espacios/comas vacias nunca agrega esa dimension al body", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, { ok: true, solicitud: { id: "sol-1", estado: "PENDIENTE", formato: "CSV" } }),
    );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "con filtro vacio");
    await usuario.type(screen.getByLabelText(/País/), " , , ");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body).not.toHaveProperty("filtros");
  });

  it("reintento tras error de red reusa la MISMA Idempotency-Key (estable por intento)", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(
        jsonResponse(202, { ok: true, solicitud: { id: "sol-2", estado: "PENDIENTE", formato: "CSV" } }),
      );
    const usuario = userEvent.setup();
    render(<SolicitarExportacionForm numeroDataset={3} />);

    await usuario.type(screen.getByLabelText(/Propósito/), "reintento estable");
    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await screen.findByRole("alert");

    await usuario.click(screen.getByRole("button", { name: "Solicitar exportación" }));
    await waitFor(() => expect(screen.getByText("Solicitud creada.")).toBeTruthy());

    const claveIntento1 = fetchMock.mock.calls[0]![1].headers["Idempotency-Key"];
    const claveIntento2 = fetchMock.mock.calls[1]![1].headers["Idempotency-Key"];
    expect(claveIntento2).toBe(claveIntento1);
  });
});
