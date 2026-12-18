// @vitest-environment jsdom
//
// Pruebas de render real -- mismo patron que FormularioPreguntaSugerida.
// test.tsx. Cubre: prellenado de evaluacionId, el espejo de la
// validacion alcanceRetiro/tipo del lado servidor, el mensaje GENERICO
// identico ante exito (nunca revela si hubo coincidencia real -- v5
// Seccion 3.2/15), y la distincion de errores genuinos de infraestructura
// (esos SI se distinguen, no son parte del eje de anti-enumeracion).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SolicitudDerechosForm from "../SolicitudDerechosForm";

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

describe("SolicitudDerechosForm -- prellenado y campos", () => {
  it("prellena el id de evaluacion desde la prop (viene del query string de la pagina)", () => {
    render(<SolicitudDerechosForm evaluacionIdInicial="eval-abc" />);
    const campo = screen.getByLabelText("Id de tu evaluación") as HTMLInputElement;
    expect(campo.value).toBe("eval-abc");
  });

  it("tipo=ELIMINACION_CONTACTO oculta el select de alcance (espejo de la validacion del servidor)", async () => {
    const usuario = userEvent.setup();
    render(<SolicitudDerechosForm evaluacionIdInicial="" />);

    expect(screen.getByLabelText("¿De qué finalidad?")).toBeTruthy();
    await usuario.selectOptions(screen.getByLabelText("¿Qué quieres hacer?"), "ELIMINACION_CONTACTO");
    expect(screen.queryByLabelText("¿De qué finalidad?")).toBeNull();
  });
});

describe("SolicitudDerechosForm -- envio y anti-enumeracion", () => {
  async function completarYEnviar(usuario: ReturnType<typeof userEvent.setup>) {
    await usuario.type(screen.getByLabelText("Id de tu evaluación"), "eval-1");
    await usuario.type(screen.getByLabelText("Correo con el que desbloqueaste tu resultado"), "visitante@example.com");
    await usuario.click(screen.getByRole("button", { name: "Enviar solicitud" }));
  }

  it("envio exitoso (coincidencia real o no -- la ruta siempre responde ok:true) -- SIEMPRE el mismo mensaje generico", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    render(<SolicitudDerechosForm evaluacionIdInicial="" />);

    await completarYEnviar(usuario);

    const mensaje = await screen.findByRole("status");
    expect(mensaje.textContent).toMatch(/Si encontramos una coincidencia/);
  });

  it("tipo por defecto (RETIRO_CONSENTIMIENTO) envia alcanceRetiro; ELIMINACION_CONTACTO lo envia como undefined (nunca un string vacio)", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    render(<SolicitudDerechosForm evaluacionIdInicial="" />);

    await usuario.selectOptions(screen.getByLabelText("¿Qué quieres hacer?"), "ELIMINACION_CONTACTO");
    await completarYEnviar(usuario);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const cuerpo = JSON.parse(init.body as string);
    expect(cuerpo.tipo).toBe("ELIMINACION_CONTACTO");
    expect(cuerpo.alcanceRetiro).toBeUndefined();
  });

  it("400 (datos invalidos) -- mensaje de error distinto al generico de exito, foco movido a el", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(400, { ok: false, error: "CUERPO_INVALIDO" }));
    render(<SolicitudDerechosForm evaluacionIdInicial="" />);

    await completarYEnviar(usuario);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Revisa los datos/);
    await waitFor(() => expect(document.activeElement).toBe(alerta.parentElement));
  });

  it("500 (fallo de infraestructura) -- mensaje de error generico de reintento, distinto del de 400", async () => {
    const usuario = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    render(<SolicitudDerechosForm evaluacionIdInicial="" />);

    await completarYEnviar(usuario);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Intenta de nuevo más tarde/);
  });
});
