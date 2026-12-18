// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ListadoCitasPublicadasCliente from "../ListadoCitasPublicadasCliente";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const FILA_SIN_CODIFICAR = {
  id: "cita-1",
  textoRedactado: "el proveedor [REDACTADO] no avisó el retraso a tiempo",
  dimensionSegmento: null,
  valorSegmento: null,
  createdAt: "2026-12-16T00:00:00.000Z",
  codificada: false,
  marcadaSinCodigo: false,
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ListadoCitasPublicadasCliente", () => {
  it("pide el listado del dataset correcto al montarse", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("/api/research/datasets/3/citas?page=1&limit=20");
  });

  it("listado vacio -- mensaje accesible", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, citas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    const estado = await screen.findByText(/Todavía no hay citas publicadas/);
    expect(estado.getAttribute("role")).toBe("status");
  });

  it("error de API -- region role=alert", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ERROR_INTERNO/);
  });

  it("fila sin codificar -- badge 'Sin codificar', enlace a su detalle con el numero de dataset correcto", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, citas: [FILA_SIN_CODIFICAR], paginacion: { page: 1, limit: 20, total: 1 } }),
    );
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    await screen.findByText("Sin codificar");
    const enlace = screen.getByRole("link", { name: "Ver y codificar" });
    expect(enlace.getAttribute("href")).toBe("/plataforma/investigador/datasets/3/citas/cita-1");
  });

  it("fila ya codificada -- badge 'Ya codificada'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        citas: [{ ...FILA_SIN_CODIFICAR, codificada: true }],
        paginacion: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    await screen.findByText("Ya codificada");
  });

  it("fila marcada sin codigo aplicable -- badge adicional 'Sin código aplicable', no excluyente con 'Sin codificar'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        citas: [{ ...FILA_SIN_CODIFICAR, marcadaSinCodigo: true }],
        paginacion: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    await screen.findByText("Sin código aplicable");
    // sigue mostrando "Sin codificar" a la vez -- las dos etiquetas no son excluyentes.
    expect(screen.getByText("Sin codificar")).toBeTruthy();
  });

  it("fila ni marcada sin codigo aplicable -- nunca se muestra el badge 'Sin código aplicable'", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, citas: [FILA_SIN_CODIFICAR], paginacion: { page: 1, limit: 20, total: 1 } }),
    );
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);

    await screen.findByText("Sin codificar");
    expect(screen.queryByText("Sin código aplicable")).toBeNull();
  });

  it("boton Siguiente avanza de pagina y refetch con page=2", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, { ok: true, citas: [FILA_SIN_CODIFICAR], paginacion: { page: 1, limit: 20, total: 45 } }),
    );
    const usuario = userEvent.setup();
    render(<ListadoCitasPublicadasCliente numeroDataset={3} />);
    await screen.findByText("Página 1 de 3");
    fetchMock.mockClear();

    await usuario.click(screen.getByRole("button", { name: "Siguiente" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("page=2");
  });
});
