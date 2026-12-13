// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- useAccesibilidadPasoKpi.ts (incremento de
// accesibilidad, 2026-12-13; ronda de correccion posterior: `anuncio` es
// ahora `{ texto, revision }`, no un string plano -- ver RegionAnuncioKpi.tsx
// y EnvolturaAccesiblePasoKpi.tsx). Mismo patron que ConsultasPanel.test.tsx
// (@testing-library/react + jsdom, sin jest-dom).
//
// El arnes de abajo (Arnes) IMITA a proposito la forma real en que cada
// wizard usa este hook: tres ramas JSX DISTINTAS segun "paso" (nunca un
// unico arbol con contenido condicional adentro), igual que
// DeclaracionOtifWizard.tsx y los demas -- asi la prueba ejercita el
// mismo desmontaje/montaje real del encabezado entre pasos, no un simple
// cambio de texto dentro del mismo nodo. (El hecho de que el encabezado
// SI se desmonte/remonte por paso, mientras que la region viva real --
// ver EnvolturaAccesiblePasoKpi.test.tsx -- NO lo hace, es exactamente la
// diferencia que la ronda de correccion vino a establecer: el foco al
// encabezado es el mecanismo principal de cambio de paso; la region viva
// es un nodo aparte, persistente, que este arnes no reproduce porque no
// es lo que este archivo prueba.)
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAccesibilidadPasoKpi } from "../useAccesibilidadPasoKpi";

afterEach(() => {
  cleanup();
});

function Arnes({ paso }: { paso: "inicial" | "intermedio" | "final" }) {
  const { headingRef, anuncio, anunciar } = useAccesibilidadPasoKpi<HTMLHeadingElement>(paso);

  if (paso === "inicial") {
    // Paso inicial -- SIN ref al encabezado, igual que el paso
    // "formulario"/"subir" de los wizards reales (no necesita foco
    // gestionado: el usuario ya esta ahi cuando la pagina carga).
    return (
      <div>
        <h2>Paso inicial</h2>
      </div>
    );
  }

  if (paso === "intermedio") {
    return (
      <div>
        <h2 ref={headingRef} tabIndex={-1}>
          Paso intermedio
        </h2>
        <div role="status" data-revision={anuncio.revision}>
          {anuncio.texto}
        </div>
        <button type="button" onClick={() => anunciar("anuncio de intermedio")}>
          anunciar
        </button>
        <button type="button" onClick={() => anunciar("anuncio repetido")}>
          anunciar repetido
        </button>
      </div>
    );
  }

  return (
    <div>
      <h2 ref={headingRef} tabIndex={-1}>
        Paso final
      </h2>
      <div role="status" data-revision={anuncio.revision}>
        {anuncio.texto}
      </div>
    </div>
  );
}

describe("useAccesibilidadPasoKpi", () => {
  it("NO mueve el foco en el primer render (paso inicial) -- no le roba el foco a un usuario que recien entra", () => {
    render(<Arnes paso="inicial" />);
    expect(document.activeElement).not.toBe(screen.getByRole("heading"));
    // El paso inicial ni siquiera adjunta headingRef -- document.activeElement
    // por defecto es <body>, nunca el encabezado.
    expect(document.activeElement).toBe(document.body);
  });

  it("mueve el foco al nuevo encabezado cuando `paso` cambia (desmontaje+montaje real, no solo cambio de texto)", () => {
    const { rerender } = render(<Arnes paso="inicial" />);
    expect(document.activeElement).toBe(document.body);

    rerender(<Arnes paso="intermedio" />);
    const encabezadoIntermedio = screen.getByRole("heading", { name: "Paso intermedio" });
    expect(document.activeElement).toBe(encabezadoIntermedio);

    // Un SEGUNDO cambio de paso -- el encabezado anterior se desmonto
    // por completo (es un arbol JSX distinto) y uno nuevo se monto; el
    // foco debe llegar tambien a este, no quedarse pegado al anterior.
    rerender(<Arnes paso="final" />);
    const encabezadoFinal = screen.getByRole("heading", { name: "Paso final" });
    expect(document.activeElement).toBe(encabezadoFinal);
    expect(screen.queryByRole("heading", { name: "Paso intermedio" })).toBeNull();
  });

  it("anunciar(texto) actualiza `anuncio.texto`, visible en la region viva, e incrementa `anuncio.revision`", async () => {
    const usuario = userEvent.setup();
    render(<Arnes paso="intermedio" />);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByRole("status").getAttribute("data-revision")).toBe("0");

    await usuario.click(screen.getByRole("button", { name: "anunciar" }));

    expect(screen.getByRole("status").textContent).toBe("anuncio de intermedio");
    expect(screen.getByRole("status").getAttribute("data-revision")).toBe("1");
  });

  it("dos llamadas consecutivas a anunciar(...) con el MISMO texto producen dos `revision` distintas", async () => {
    // Requisito explicito de la ronda de correccion: un lector de
    // pantalla no vuelve a anunciar un aria-live cuyo contenido de texto
    // no cambia -- por eso `revision` tiene que incrementar SIEMPRE,
    // incluso cuando el mensaje es identico al anterior (dos errores
    // consecutivos con el mismo texto, por ejemplo).
    const usuario = userEvent.setup();
    render(<Arnes paso="intermedio" />);

    await usuario.click(screen.getByRole("button", { name: "anunciar" }));
    const revisionDespuesDePrimerAnuncio = screen.getByRole("status").getAttribute("data-revision");
    expect(revisionDespuesDePrimerAnuncio).toBe("1");

    // Primer "anunciar repetido" -- el texto todavia no se repite (el
    // anuncio anterior fue "anuncio de intermedio").
    await usuario.click(screen.getByRole("button", { name: "anunciar repetido" }));
    expect(screen.getByRole("status").textContent).toBe("anuncio repetido");
    expect(screen.getByRole("status").getAttribute("data-revision")).toBe("2");

    // Segunda llamada con el MISMO texto que la anterior ("anuncio
    // repetido" otra vez) -- el texto visible no cambia, pero `revision`
    // SI tiene que incrementar: es la garantia que RegionAnuncioKpi usa
    // como `key` para forzar una mutacion real de DOM aunque el mensaje
    // sea identico.
    await usuario.click(screen.getByRole("button", { name: "anunciar repetido" }));
    expect(screen.getByRole("status").textContent).toBe("anuncio repetido");
    expect(screen.getByRole("status").getAttribute("data-revision")).toBe("3");
  });
});
