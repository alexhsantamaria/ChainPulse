// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- RegionAnuncioKpi.tsx + EnvolturaAccesiblePasoKpi.tsx
// (ronda de correccion de accesibilidad, 2026-12-13). Cubren, de forma
// aislada del wizard completo, los dos puntos que la correccion pidio
// demostrar con pruebas:
//
//   1. La region viva (`role="status"`) es el MISMO nodo DOM antes y
//      despues de un cambio de paso -- EnvolturaAccesiblePasoKpi la
//      renderiza una sola vez, fuera de las ramas condicionales de paso
//      (ver el comentario de ese archivo).
//   2. RegionAnuncioKpi tiene `aria-atomic="true"` y produce una
//      mutacion de DOM real (su hijo interno se remonta, `key={revision}`)
//      incluso cuando `anuncio.texto` se repite exactamente -- la
//      garantia que permite que un lector de pantalla vuelva a anunciar
//      un mensaje identico al anterior.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RegionAnuncioKpi } from "../RegionAnuncioKpi";
import { EnvolturaAccesiblePasoKpi } from "../EnvolturaAccesiblePasoKpi";

afterEach(() => {
  cleanup();
});

describe("RegionAnuncioKpi", () => {
  it('tiene role="status", aria-live="polite" y aria-atomic="true"', () => {
    render(<RegionAnuncioKpi anuncio={{ texto: "hola", revision: 1 }} />);
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.getAttribute("aria-atomic")).toBe("true");
  });

  it("produce una mutacion de DOM real (nuevo nodo interno) cuando `revision` cambia, AUNQUE `texto` sea identico", () => {
    const { rerender, container } = render(<RegionAnuncioKpi anuncio={{ texto: "Mensaje repetido", revision: 1 }} />);
    const primerNodoInterno = container.querySelector('[role="status"] > *');
    expect(primerNodoInterno).not.toBeNull();
    expect(primerNodoInterno?.textContent).toBe("Mensaje repetido");

    // Mismo texto, revision incrementada -- simula dos anuncios
    // consecutivos identicos (dos errores iguales, por ejemplo).
    rerender(<RegionAnuncioKpi anuncio={{ texto: "Mensaje repetido", revision: 2 }} />);
    const segundoNodoInterno = container.querySelector('[role="status"] > *');
    expect(segundoNodoInterno?.textContent).toBe("Mensaje repetido");

    // La prueba central: aunque el texto visible no cambio, el nodo
    // interno SI es uno distinto (React lo desmonto y remonto por el
    // cambio de `key`) -- una mutacion de DOM real que un lector de
    // pantalla puede detectar, en vez de una actualizacion de texto que
    // deja el mismo nodo intacto.
    expect(segundoNodoInterno).not.toBe(primerNodoInterno);
  });

  it("NO produce un nuevo nodo interno cuando ni `texto` ni `revision` cambian (no hay nada nuevo que anunciar)", () => {
    const { rerender, container } = render(<RegionAnuncioKpi anuncio={{ texto: "Mensaje", revision: 1 }} />);
    const primerNodoInterno = container.querySelector('[role="status"] > *');

    // Un re-render cualquiera (por ejemplo, el padre se re-renderiza por
    // otro motivo) con el MISMO objeto `anuncio` no debe tocar el nodo.
    rerender(<RegionAnuncioKpi anuncio={{ texto: "Mensaje", revision: 1 }} />);
    const segundoNodoInterno = container.querySelector('[role="status"] > *');
    expect(segundoNodoInterno).toBe(primerNodoInterno);
  });
});

describe("EnvolturaAccesiblePasoKpi", () => {
  function Wizard({ paso }: { paso: "a" | "b" }) {
    // Arnes minimo: imita el patron real (una EnvolturaAccesiblePasoKpi
    // persistente, con contenido de paso condicional adentro) sin
    // depender de ningun wizard real ni del hook completo.
    const anuncio = { texto: "", revision: 0 };
    return (
      <EnvolturaAccesiblePasoKpi anuncio={anuncio}>
        {paso === "a" ? <h2>Paso A</h2> : <h2>Paso B</h2>}
      </EnvolturaAccesiblePasoKpi>
    );
  }

  it("la region viva (role=status) es el MISMO nodo DOM antes y despues de un cambio de paso", () => {
    const { rerender } = render(<Wizard paso="a" />);
    const regionAntes = screen.getByRole("status");
    expect(screen.getByRole("heading", { name: "Paso A" })).toBeTruthy();

    rerender(<Wizard paso="b" />);
    const regionDespues = screen.getByRole("status");

    // El contenido de paso SI cambio (desmontaje/montaje real del
    // encabezado, igual que en los wizards reales)...
    expect(screen.queryByRole("heading", { name: "Paso A" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Paso B" })).toBeTruthy();
    // ...pero la region viva nunca se desmonto: es literalmente el mismo
    // nodo DOM de antes, no uno nuevo con el mismo role.
    expect(regionDespues).toBe(regionAntes);
  });
});
