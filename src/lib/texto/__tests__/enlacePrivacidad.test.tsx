// @vitest-environment jsdom
//
// Verifica que textoConEnlacePrivacidad() SOLO cambia la presentacion
// (envuelve la frase en un <a>), nunca el contenido textual -- y que
// con un texto que no contiene la frase, la devuelve intacta (caso de
// TEXTO_CONSENTIMIENTO_INVESTIGACION, que no la menciona).
import { describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import { textoConEnlacePrivacidad } from "../enlacePrivacidad";

afterEach(() => {
  cleanup();
});

describe("textoConEnlacePrivacidad", () => {
  it("envuelve la frase 'Política de Privacidad' en un enlace a /politica-privacidad", () => {
    const texto =
      "He leído y acepto la Política de Privacidad y autorizo a ChainPulse a tratar mis datos.";
    const { container } = render(<div>{textoConEnlacePrivacidad(texto)}</div>);

    const enlace = screen.getByRole("link", { name: "Política de Privacidad" });
    expect(enlace.getAttribute("href")).toBe("/politica-privacidad");
    // el texto visible completo sigue siendo exactamente el mismo texto legal
    expect(container.textContent).toBe(texto);
  });

  it("devuelve el texto sin cambios si no contiene la frase", () => {
    const texto = "Autorizo a ChainPulse a utilizar las respuestas de mi evaluación.";
    render(<div data-testid="contenedor">{textoConEnlacePrivacidad(texto)}</div>);

    expect(screen.getByTestId("contenedor").textContent).toBe(texto);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
