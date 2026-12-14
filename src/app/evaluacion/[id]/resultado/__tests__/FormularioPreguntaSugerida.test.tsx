// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que
// TransicionarPreguntaPanel.test.tsx (P1): fetch global mockeado con
// vi.stubGlobal, foco verificado contra document.activeElement.
// Cubre el formulario de captura de PreguntaSugerida posterior al
// resultado (Incremento 6, I6-01/I6-02, matriz v11).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FormularioPreguntaSugerida from "../FormularioPreguntaSugerida";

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

describe("FormularioPreguntaSugerida -- accesibilidad basica", () => {
  it("el campo de texto, el select y el boton tienen labels/nombres accesibles reales", () => {
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    expect(screen.getByLabelText("Tu pregunta (obligatorio)")).toBeTruthy();
    expect(screen.getByLabelText("¿Por qué es importante?")).toBeTruthy();
    expect(screen.getByLabelText("¿Quién debería responderla? (opcional)")).toBeTruthy();
    expect(screen.getByLabelText("¿Qué decisión ayudaría a tomar? (opcional)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar sugerencia" })).toBeTruthy();
  });

  it("nunca muestra evaluacionExpresV2Id como campo editable (ningun input/textarea con ese nombre o valor)", () => {
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);
    expect(screen.queryByDisplayValue("eval-1")).toBeNull();
  });
});

describe("FormularioPreguntaSugerida -- validacion local (#3, #10)", () => {
  it("texto vacio -- no hace fetch y muestra un mensaje especifico con el foco movido al mensaje", async () => {
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Escribe tu pregunta/);
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(alerta.parentElement));
  });

  it("texto con solo espacios -- no hace fetch (misma validacion local que el texto vacio)", async () => {
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "    ");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("FormularioPreguntaSugerida -- shape exacto del envio (#4, #5, #6)", () => {
  it("se envia exactamente el shape permitido, sin rolSugerido/decisionAyuda cuando se omiten", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "¿Por qué no preguntan por el lead time?");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/question-suggestions");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);
    expect(body).toEqual({ texto: "¿Por qué no preguntan por el lead time?", razon: "RIESGO", evaluacionExpresV2Id: "eval-1" });
  });

  it("nunca envia estado, curadorId, contextoSnapshot ni tenantId, aunque se llenen todos los campos", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.selectOptions(screen.getByLabelText("¿Por qué es importante?"), "SECTOR");
    await usuario.type(screen.getByLabelText("¿Quién debería responderla? (opcional)"), "Logística");
    await usuario.type(screen.getByLabelText("¿Qué decisión ayudaría a tomar? (opcional)"), "Negociar plazos");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    for (const campoProhibido of ["estado", "curadorId", "contextoSnapshot", "tenantId"]) {
      expect(body).not.toHaveProperty(campoProhibido);
    }
    expect(body).toEqual({
      texto: "texto valido",
      razon: "SECTOR",
      rolSugerido: "Logística",
      decisionAyuda: "Negociar plazos",
      evaluacionExpresV2Id: "eval-1",
    });
  });

  it("rolSugerido y decisionAyuda pueden omitirse sin impedir el envio", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toBeTruthy();
  });
});

describe("FormularioPreguntaSugerida -- estado de envio (#7, #8)", () => {
  it("el boton queda deshabilitado durante el envio", async () => {
    let resolverFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (resolverFetch = resolve)));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    const boton = screen.getByRole("button", { name: "Enviar sugerencia" }) as HTMLButtonElement;
    await usuario.click(boton);

    await waitFor(() => expect(boton.disabled).toBe(true));
    resolverFetch(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
  });

  it("dos clics rapidos sobre el mismo envio nunca crean dos solicitudes", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    const boton = screen.getByRole("button", { name: "Enviar sugerencia" });
    fireEvent.click(boton);
    fireEvent.click(boton);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });
});

describe("FormularioPreguntaSugerida -- exito (#9)", () => {
  it("muestra confirmacion, mueve el foco, y nunca revela el id interno devuelto por el servidor", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-secreta-xyz", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const estado = await screen.findByRole("status");
    expect(estado.textContent).toMatch(/Gracias/);
    expect(estado.textContent).not.toMatch(/preg-secreta-xyz/);
    expect(document.body.textContent).not.toMatch(/preg-secreta-xyz/);
    await waitFor(() => expect(document.activeElement).toBe(estado.parentElement));
  });

  it("tras el exito, impide el reenvio accidental: el formulario desaparece y solo queda un boton explicito para sugerir otra", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));
    await screen.findByRole("status");

    expect(screen.queryByLabelText("Tu pregunta (obligatorio)")).toBeNull();
    expect(screen.getByRole("button", { name: "Sugerir otra pregunta" })).toBeTruthy();
  });
});

describe("FormularioPreguntaSugerida -- errores del servidor (#11, #12, #13, #14)", () => {
  it("413 -- mensaje especifico de sugerencia demasiado extensa", async () => {
    fetchMock.mockResolvedValue(jsonResponse(413, { ok: false, error: "CUERPO_DEMASIADO_GRANDE" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/demasiado extensa/);
  });

  it("429 -- mensaje especifico de limite de tasa", async () => {
    fetchMock.mockResolvedValue(jsonResponse(429, { ok: false, error: "LIMITE_TASA_EXCEDIDO" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Demasiados intentos/);
  });

  it("500 -- mensaje generico sanitizado, sin detalle del error", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/error inesperado/);
  });

  it("fallo de red -- mensaje sanitizado de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No pudimos conectar/);
  });
});

describe("FormularioPreguntaSugerida -- region viva estable (#15)", () => {
  it("el nodo aria-live es el mismo antes y despues de un cambio de estado", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    const usuario = userEvent.setup();
    const { container } = render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    const regionAntes = container.querySelector('[aria-live="polite"]');
    expect(regionAntes).toBeTruthy();

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));
    await screen.findByRole("alert");

    const regionDespues = container.querySelector('[aria-live="polite"]');
    expect(regionDespues).toBe(regionAntes);
  });
});

describe("FormularioPreguntaSugerida -- regresion del contrato del endpoint (#17)", () => {
  it("el cliente nunca controla el estado -- el payload jamas incluye la clave 'estado'", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    const usuario = userEvent.setup();
    render(<FormularioPreguntaSugerida evaluacionId="eval-1" />);

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect("estado" in body).toBe(false);
  });
});
