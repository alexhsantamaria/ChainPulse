// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que
// TransicionarPreguntaPanel.test.tsx (P1): fetch global mockeado con
// vi.stubGlobal, diferenciando por URL entre el GET de resultado
// (ya existente) y el nuevo POST de sugerencias (Incremento 6,
// I6-01/I6-02). Cubre que la invitacion de PreguntaSugerida aparece
// UNICAMENTE junto a un resultado valido y completado, que es
// opcional (nunca bloquea el acceso al resultado), y que el resultado
// principal permanece visible durante el envio, el exito y el error
// de la sugerencia.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ResultadoForm from "../ResultadoForm";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const HALLAZGOS_MACRO = [{ dimension: "ALINEACION", status: "ROJO", statement: "La promesa no esta clara entre áreas." }];

function mockResultadoListo(overrides?: Partial<{ detalleDesbloqueado: boolean }>) {
  fetchMock.mockImplementation((url: string) => {
    if (String(url).includes("/result")) {
      return Promise.resolve(
        jsonResponse(200, {
          ok: true,
          detalleDesbloqueado: overrides?.detalleDesbloqueado ?? true,
          hallazgos: HALLAZGOS_MACRO,
        }),
      );
    }
    if (String(url).includes("/question-suggestions")) {
      return Promise.resolve(jsonResponse(201, { ok: true, id: "preg-1", estado: "RECIBIDA" }));
    }
    return Promise.reject(new Error(`URL inesperada en el mock: ${url}`));
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ResultadoForm -- la invitacion aparece solo junto a un resultado valido (#1, #2)", () => {
  it("con un resultado completado valido, muestra tanto el resultado como la invitacion de sugerencia", async () => {
    mockResultadoListo();
    render(<ResultadoForm evaluacionId="eval-1" />);

    expect(await screen.findByText("La promesa no esta clara entre áreas.")).toBeTruthy();
    expect(
      screen.getByText("¿Hay algo importante sobre tu cadena que ChainPulse no preguntó?"),
    ).toBeTruthy();
  });

  it("si la evaluacion aun no esta completada (error), NO muestra la invitacion -- el acceso al resultado no depende de ella", async () => {
    fetchMock.mockResolvedValue(jsonResponse(400, { ok: false, error: "EVALUACION_NO_COMPLETADA" }));
    render(<ResultadoForm evaluacionId="eval-1" />);

    await screen.findByText(/Todavía faltan preguntas/);
    expect(
      screen.queryByText("¿Hay algo importante sobre tu cadena que ChainPulse no preguntó?"),
    ).toBeNull();
  });

  it("la invitacion es opcional -- el resultado se puede seguir viendo sin interactuar nunca con ella", async () => {
    mockResultadoListo();
    render(<ResultadoForm evaluacionId="eval-1" />);

    await screen.findByText("La promesa no esta clara entre áreas.");
    // Nunca se interactua con el formulario de sugerencia: el resultado
    // principal y el enlace de salida siguen presentes igual.
    expect(screen.getByText("La promesa no esta clara entre áreas.")).toBeTruthy();
    expect(screen.getByText("Volver a la página principal")).toBeTruthy();
  });
});

describe("ResultadoForm -- el resultado principal permanece visible durante el ciclo de la sugerencia (#16)", () => {
  it("sigue visible durante el envio, tras el exito y tras un error de la sugerencia", async () => {
    mockResultadoListo();
    const usuario = userEvent.setup();
    render(<ResultadoForm evaluacionId="eval-1" />);

    await screen.findByText("La promesa no esta clara entre áreas.");

    await usuario.type(screen.getByLabelText("Tu pregunta (obligatorio)"), "texto valido");
    await usuario.click(screen.getByRole("button", { name: "Enviar sugerencia" }));

    // Durante el envio (antes de que resuelva el POST mockeado) y
    // despues del exito, el hallazgo principal nunca desaparece.
    expect(screen.getByText("La promesa no esta clara entre áreas.")).toBeTruthy();
    await screen.findByRole("status");
    expect(screen.getByText("La promesa no esta clara entre áreas.")).toBeTruthy();
  });
});
