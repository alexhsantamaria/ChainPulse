// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que
// TransicionarPreguntaPanel.test.tsx: fetch global mockeado con
// vi.stubGlobal, useRouter mockeado. A diferencia de ese panel, aqui el
// exito navega (router.push al editor del borrador nuevo), nunca
// router.refresh().
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PublicarComoPreguntaBoton from "../PublicarComoPreguntaBoton";

const fetchMock = vi.fn();
const routerPushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock }),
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

describe("PublicarComoPreguntaBoton -- accesibilidad basica", () => {
  it("el boton es accesible por nombre y arranca habilitado", () => {
    render(<PublicarComoPreguntaBoton id="preg-1" />);

    const boton = screen.getByRole("button", { name: "Agregar al cuestionario (nuevo borrador)" }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
  });
});

describe("PublicarComoPreguntaBoton -- flujo", () => {
  it("exito -- POST sin body real, navega al editor del borrador nuevo, nunca router.refresh()", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true, versionId: "v-nueva", numeroVersion: 6 }));
    const usuario = userEvent.setup();
    render(<PublicarComoPreguntaBoton id="preg-1" />);

    await usuario.click(screen.getByRole("button", { name: "Agregar al cuestionario (nuevo borrador)" }));

    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith("/plataforma/rf20/versiones/v-nueva"));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/plataforma/preguntas-sugeridas/preg-1/publicar-borrador");
    expect(init.method).toBe("POST");
  });

  it("409 PREGUNTA_SUGERIDA_NO_APROBADA -- mensaje de alerta accesible, especifico, nunca navega", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" }));
    const usuario = userEvent.setup();
    render(<PublicarComoPreguntaBoton id="preg-1" />);

    await usuario.click(screen.getByRole("button", { name: "Agregar al cuestionario (nuevo borrador)" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya no está en estado APROBADA/);
    expect(routerPushMock).not.toHaveBeenCalled();
  });

  it("fallo de red -- mensaje generico de conexion, boton vuelve a habilitarse", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<PublicarComoPreguntaBoton id="preg-1" />);

    const boton = screen.getByRole("button", { name: "Agregar al cuestionario (nuevo borrador)" }) as HTMLButtonElement;
    await usuario.click(boton);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
    await waitFor(() => expect(boton.disabled).toBe(false));
  });
});
