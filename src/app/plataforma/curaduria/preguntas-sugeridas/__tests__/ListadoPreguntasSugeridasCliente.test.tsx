// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que SolicitudCard.test.tsx:
// fetch global mockeado con vi.stubGlobal. Cubre requisito #11 (estados
// de UI -- carga/vacio/error/exito -- y accesibilidad) para el listado
// paginado del curador.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ListadoPreguntasSugeridasCliente from "../ListadoPreguntasSugeridasCliente";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const FILA = {
  id: "preg-1",
  texto: "¿Debería agregarse un rol de analista de riesgos?",
  razon: "OTRA",
  estado: "RECIBIDA",
  createdAt: "2026-12-13T00:00:00.000Z",
  estadoCambiadoEn: null,
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ListadoPreguntasSugeridasCliente -- estados de carga/vacio/error/exito", () => {
  it("estado de carga inicial -- region role=status visible antes de que resuelva el fetch", async () => {
    // Promesa deliberadamente sin resolver -- el componente debe mostrar
    // "Cargando..." de inmediato, sin esperar a que el fetch mockeado
    // termine.
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));
    render(<ListadoPreguntasSugeridasCliente />);

    expect(screen.getByRole("status").textContent).toMatch(/Cargando/);
  });

  it("listado vacio -- mensaje accesible, sin paginacion", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, preguntas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    render(<ListadoPreguntasSugeridasCliente />);

    // findByRole("status") a secas puede resolver con el "Cargando..."
    // transitorio (tambien role="status", renderizado sincronicamente
    // antes de que la promesa del fetch mockeado resuelva) -- se espera
    // por el TEXTO final especifico en vez de por el primer role=status
    // que aparezca.
    const estado = await screen.findByText(/No hay preguntas sugeridas/);
    expect(estado.getAttribute("role")).toBe("status");
    expect(screen.queryByRole("navigation", { name: /Paginación/ })).toBeNull();
  });

  it("error de API -- region role=alert con el mensaje, nunca revienta el render", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    render(<ListadoPreguntasSugeridasCliente />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ERROR_INTERNO/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    render(<ListadoPreguntasSugeridasCliente />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });

  it("exito con filas -- cada fila enlaza al detalle, paginacion visible cuando hay mas de una pagina", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, preguntas: [FILA], paginacion: { page: 1, limit: 20, total: 45 } }));
    render(<ListadoPreguntasSugeridasCliente />);

    await screen.findByText(/Debería agregarse un rol de analista/);
    const enlace = screen.getByRole("link", { name: "Ver detalle y transicionar" });
    expect(enlace.getAttribute("href")).toBe("/plataforma/curaduria/preguntas-sugeridas/preg-1");
    expect(screen.getByText("Página 1 de 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Anterior" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Siguiente" }).hasAttribute("disabled")).toBe(false);
  });
});

describe("ListadoPreguntasSugeridasCliente -- filtro e interaccion", () => {
  it("cambiar el filtro de estado dispara un nuevo fetch con ?estado=... y vuelve a pagina 1", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, preguntas: [], paginacion: { page: 1, limit: 20, total: 0 } }));
    const usuario = userEvent.setup();
    render(<ListadoPreguntasSugeridasCliente />);
    await screen.findByRole("status");
    fetchMock.mockClear();

    await usuario.selectOptions(screen.getByLabelText("Filtrar por estado"), "CANDIDATA");

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("estado=CANDIDATA");
    expect(String(url)).toContain("page=1");
  });

  it("boton Siguiente avanza de pagina y refetch con page=2", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true, preguntas: [FILA], paginacion: { page: 1, limit: 20, total: 45 } }));
    const usuario = userEvent.setup();
    render(<ListadoPreguntasSugeridasCliente />);
    await screen.findByText("Página 1 de 3");
    fetchMock.mockClear();

    await usuario.click(screen.getByRole("button", { name: "Siguiente" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("page=2");
  });
});
