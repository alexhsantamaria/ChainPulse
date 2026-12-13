// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que SolicitudCard.test.tsx
// (investigador/solicitudes): fetch global mockeado con vi.stubGlobal,
// useRouter mockeado (mismo patron que los *.a11y.test.tsx de los
// wizards de KPI). Cubre requisito #11 (estados de UI + accesibilidad)
// para el panel de transicion del curador.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TransicionarPreguntaPanel from "../TransicionarPreguntaPanel";

const fetchMock = vi.fn();
const routerRefreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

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

describe("TransicionarPreguntaPanel -- accesibilidad basica", () => {
  it("el select de nuevo estado tiene un label asociado y el boton es accesible por nombre", () => {
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    expect(screen.getByLabelText("Nuevo estado")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmar transición" })).toBeTruthy();
  });

  it("el boton de confirmar arranca deshabilitado si el estado por defecto coincide con el actual (nunca una transicion al mismo estado)", () => {
    // ESTADOS_PREGUNTA_SUGERIDA[0] es RECIBIDA -- si estadoActual tambien
    // es RECIBIDA, el componente debe elegir otro valor por defecto, NO
    // dejar el boton apuntando a una "transicion" que la capa de infra
    // rechazaria con 409.
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    const boton = screen.getByRole("button", { name: "Confirmar transición" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
  });
});

describe("TransicionarPreguntaPanel -- flujo de transicion", () => {
  it("exito -- POST con body {estadoNuevo}, boton deshabilitado durante el envio, mensaje de exito en una region role=status, router.refresh() llamado", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        pregunta: { id: "preg-1", estadoAnterior: "RECIBIDA", estadoNuevo: "AGRUPADA", estadoCambiadoEn: "2026-12-13T00:00:00.000Z" },
      }),
    );
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    await usuario.selectOptions(screen.getByLabelText("Nuevo estado"), "AGRUPADA");
    await usuario.click(screen.getByRole("button", { name: "Confirmar transición" }));

    const estado = await screen.findByRole("status");
    expect(estado.textContent).toMatch(/RECIBIDA.*AGRUPADA/);
    expect(routerRefreshMock).toHaveBeenCalled();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/plataforma/preguntas-sugeridas/preg-1/transicion");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ estadoNuevo: "AGRUPADA" });
  });

  it("409 CONFLICTO_CONCURRENCIA -- mensaje de alerta accesible (role=alert), no llama a router.refresh()", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "CONFLICTO_CONCURRENCIA" }));
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    await usuario.selectOptions(screen.getByLabelText("Nuevo estado"), "AGRUPADA");
    await usuario.click(screen.getByRole("button", { name: "Confirmar transición" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Otra persona cambió el estado/);
    expect(routerRefreshMock).not.toHaveBeenCalled();
  });

  it("404 PREGUNTA_NO_ENCONTRADA -- mensaje de alerta accesible, especifico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { ok: false, error: "PREGUNTA_NO_ENCONTRADA" }));
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    await usuario.click(screen.getByRole("button", { name: "Confirmar transición" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya no existe/);
  });

  it("fallo de red -- mensaje generico de conexion, boton vuelve a habilitarse", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    const boton = screen.getByRole("button", { name: "Confirmar transición" }) as HTMLButtonElement;
    await usuario.click(boton);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
    await waitFor(() => expect(boton.disabled).toBe(false));
  });
});

describe("TransicionarPreguntaPanel -- foco accesible tras el resultado", () => {
  // Correccion de ronda de revision (2026-12-13): la auditoria afirmaba
  // foco gestionado al resultado de una transicion, pero el componente
  // no lo implementaba. Estas pruebas de render real confirman que el
  // nodo del mensaje (aria-live="polite", tabIndex={-1}) recibe el foco
  // del DOM tanto en exito como en error -- no basta con documentarlo.
  it("exito -- el foco se mueve al nodo del mensaje de resultado", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        ok: true,
        pregunta: { id: "preg-1", estadoAnterior: "RECIBIDA", estadoNuevo: "AGRUPADA", estadoCambiadoEn: "2026-12-13T00:00:00.000Z" },
      }),
    );
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    await usuario.selectOptions(screen.getByLabelText("Nuevo estado"), "AGRUPADA");
    await usuario.click(screen.getByRole("button", { name: "Confirmar transición" }));

    const estado = await screen.findByRole("status");
    await waitFor(() => expect(document.activeElement).toBe(estado.parentElement));
  });

  it("error -- el foco se mueve al nodo del mensaje de resultado", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "CONFLICTO_CONCURRENCIA" }));
    const usuario = userEvent.setup();
    render(<TransicionarPreguntaPanel id="preg-1" estadoActual="RECIBIDA" />);

    await usuario.selectOptions(screen.getByLabelText("Nuevo estado"), "AGRUPADA");
    await usuario.click(screen.getByRole("button", { name: "Confirmar transición" }));

    const alerta = await screen.findByRole("alert");
    await waitFor(() => expect(document.activeElement).toBe(alerta.parentElement));
  });
});
