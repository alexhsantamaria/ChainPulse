// Pruebas (sin DB, sin jsdom) -- DetallePreguntaSugeridaPage. Mismo
// patron que dashboard/cadenas/[id]/__tests__/page.test.ts:
// renderToStaticMarkup + notFound() mockeado para lanzar (el guard de
// rol ya corrio en curaduria/layout.tsx, fuera del alcance de esta
// pagina). TransicionarPreguntaPanel es un componente CLIENTE que usa
// useRouter() -- se mockea next/navigation igual que alli.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));

const obtenerMock = vi.fn();
vi.mock("@/infra/investigacion/curaduriaPreguntaSugerida", () => ({
  obtenerPreguntaSugeridaCuradorPorId: (...args: unknown[]) => obtenerMock(...args),
}));

function construirParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("DetallePreguntaSugeridaPage", () => {
  it("5. pregunta inexistente -- notFound(), sin oraculo de enumeracion", async () => {
    obtenerMock.mockResolvedValue(null);
    const { default: DetallePreguntaSugeridaPage } = await import("../page");

    await expect(
      DetallePreguntaSugeridaPage(construirParams("preg-inexistente")) as Promise<ReactElement>,
    ).rejects.toThrow("NOT_FOUND");
  });

  it("11. pregunta encontrada -- renderiza el texto, el estado y el panel de transicion; NUNCA vuelca evaluacionExpresV2Id/contextoSnapshot/curadorId en el HTML", async () => {
    // Correccion de ronda de revision (2026-12-13): una version anterior
    // de esta prueba esperaba que "eval-1" apareciera en el HTML -- la
    // pagina ya no recibe ni renderiza evaluacionExpresV2Id en absoluto
    // (ver DetallePreguntaSugeridaPage, que elimino ese bloque).
    obtenerMock.mockResolvedValue({
      id: "preg-1",
      texto: "¿Debería agregarse un rol de analista de riesgos?",
      razon: "OTRA",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "RECIBIDA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: null,
    });
    const { default: DetallePreguntaSugeridaPage } = await import("../page");

    const elemento = await DetallePreguntaSugeridaPage(construirParams("preg-1"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("Debería agregarse un rol de analista");
    expect(html).toContain("RECIBIDA");
    expect(html).toContain("Confirmar transición");
    expect(html).not.toContain("eval-1");
    expect(html).not.toMatch(/evaluaci[oó]n de origen/i);
    // I6-04 (Opcion A): el boton de "incorporar al cuestionario" es
    // EXCLUSIVO del estado APROBADA -- en RECIBIDA no debe aparecer.
    expect(html).not.toContain("Agregar al cuestionario");
  });

  it("12. pregunta APROBADA -- renderiza ademas el boton de incorporar al cuestionario (I6-04, Opcion A)", async () => {
    obtenerMock.mockResolvedValue({
      id: "preg-2",
      texto: "¿Hay un rol que coordine devoluciones?",
      razon: "COORDINACION",
      rolSugerido: null,
      decisionAyuda: null,
      estado: "APROBADA",
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      estadoCambiadoEn: new Date("2026-12-14T00:00:00.000Z"),
    });
    const { default: DetallePreguntaSugeridaPage } = await import("../page");

    const elemento = await DetallePreguntaSugeridaPage(construirParams("preg-2"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("APROBADA");
    expect(html).toContain("Incorporar al cuestionario");
    expect(html).toContain("Agregar al cuestionario (nuevo borrador)");
  });
});
