// @vitest-environment jsdom
//
// Pruebas de render real -- mismo patron que FormularioPreguntaSugerida.
// test.tsx: fetch global mockeado con vi.stubGlobal, foco verificado
// contra document.activeElement. Cubre: lectura del token desde el
// FRAGMENTO de la URL (nunca query string), limpieza inmediata del
// fragmento visible, y los 3 desenlaces posibles.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import ConfirmarDerechosForm from "../ConfirmarDerechosForm";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function establecerHash(hash: string) {
  window.history.pushState(null, "", `/derechos/confirmar${hash}`);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.history.pushState(null, "", "/derechos/confirmar");
});

describe("ConfirmarDerechosForm -- token presente en el fragmento", () => {
  it("lee el token del fragmento, lo envia por POST, y limpia el fragmento de la URL visible de inmediato", async () => {
    establecerHash("#token=abc123");
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));

    render(<ConfirmarDerechosForm />);

    // El fragmento se limpia de inmediato (sincronico dentro del efecto),
    // sin esperar la respuesta del fetch.
    expect(window.location.hash).toBe("");

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/public/derechos/confirmar");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ token: "abc123" });

    const mensaje = await screen.findByRole("status");
    expect(mensaje.textContent).toMatch(/ya quedó procesada/);
  });

  it("fallo de infraestructura (500) -- mensaje de error distinto, foco movido a el", async () => {
    establecerHash("#token=abc123");
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));

    render(<ConfirmarDerechosForm />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Hubo un problema/);
    await waitFor(() => expect(document.activeElement).toBe(alerta.parentElement));
  });
});

describe("ConfirmarDerechosForm -- sin token en el fragmento", () => {
  it("fragmento vacio -- muestra el mensaje de 'sin token', nunca llama fetch", async () => {
    render(<ConfirmarDerechosForm />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No encontramos un token/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fragmento presente pero sin la clave 'token' -- tratado igual que sin token", async () => {
    establecerHash("#otraCosa=1");
    render(<ConfirmarDerechosForm />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No encontramos un token/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
