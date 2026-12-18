// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que
// ListadoPreguntasSugeridasCliente.test.tsx: fetch global mockeado con
// vi.stubGlobal.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ListadoCitasCualitativasCliente from "../ListadoCitasCualitativasCliente";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const FILA = {
  id: "cita-1",
  textoRedactado: "el proveedor [REDACTADO] no avisó el retraso a tiempo",
  dimensionSegmento: null,
  valorSegmento: null,
  estado: "PENDIENTE_REVISION",
  createdAt: "2026-12-16T00:00:00.000Z",
  revisadaEn: null,
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ListadoCitasCualitativasCliente -- estados de carga/vacio/error/exito", () => {
  it("estado de carga inicial -- region role=status visible antes de que resuelva el fetch", async () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));
    render(<ListadoCitasCualitativasCliente />);

    expect(screen.getByRole("status").textContent).toMatch(/Cargando/);
  });

  it("al montarse, pide por defecto el estado PENDIENTE_REVISION (la cola de trabajo del curador)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    render(<ListadoCitasCualitativasCliente />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("estado=PENDIENTE_REVISION");
  });

  it("listado vacio -- mensaje accesible, sin paginacion", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    render(<ListadoCitasCualitativasCliente />);

    const estado = await screen.findByText(/No hay citas cualitativas/);
    expect(estado.getAttribute("role")).toBe("status");
    expect(screen.queryByRole("navigation", { name: /Paginación/ })).toBeNull();
  });

  it("error de API -- region role=alert con el mensaje, nunca revienta el render", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    render(<ListadoCitasCualitativasCliente />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ERROR_INTERNO/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    render(<ListadoCitasCualitativasCliente />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });

  it("exito con filas -- cada fila enlaza al detalle, paginacion visible cuando hay mas de una pagina", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, citas: [FILA], paginacion: { page: 1, limit: 20, total: 45 } }),
    );
    render(<ListadoCitasCualitativasCliente />);

    await screen.findByText(/el proveedor \[REDACTADO\] no avisó/);
    const enlace = screen.getByRole("link", { name: "Ver detalle y revisar" });
    expect(enlace.getAttribute("href")).toBe("/plataforma/curaduria/citas-cualitativas/cita-1");
    expect(screen.getByText("Página 1 de 3")).toBeTruthy();
  });

  it("fila con segmento -- muestra dimension y valor", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        citas: [{ ...FILA, dimensionSegmento: "sector", valorSegmento: "logística" }],
        paginacion: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(<ListadoCitasCualitativasCliente />);

    await screen.findByText("Segmento: sector = logística");
  });
});

describe("ListadoCitasCualitativasCliente -- filtro e interaccion", () => {
  it("cambiar el filtro de estado dispara un nuevo fetch con ?estado=... y vuelve a pagina 1", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    const usuario = userEvent.setup();
    render(<ListadoCitasCualitativasCliente />);
    await screen.findByRole("status");
    fetchMock.mockClear();

    await usuario.selectOptions(screen.getByLabelText("Filtrar por estado"), "PUBLICADA");

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("estado=PUBLICADA");
    expect(String(url)).toContain("page=1");
  });

  it("filtro 'Todos los estados' -- fetch sin parametro estado", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    const usuario = userEvent.setup();
    render(<ListadoCitasCualitativasCliente />);
    await screen.findByRole("status");
    fetchMock.mockClear();

    await usuario.selectOptions(screen.getByLabelText("Filtrar por estado"), "");

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).not.toContain("estado=");
  });

  it("boton Siguiente avanza de pagina y refetch con page=2", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, citas: [FILA], paginacion: { page: 1, limit: 20, total: 45 } }),
    );
    const usuario = userEvent.setup();
    render(<ListadoCitasCualitativasCliente />);
    await screen.findByText("Página 1 de 3");
    fetchMock.mockClear();

    await usuario.click(screen.getByRole("button", { name: "Siguiente" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("page=2");
  });
});
