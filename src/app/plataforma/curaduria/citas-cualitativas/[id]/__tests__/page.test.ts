// Pruebas (sin DB, sin jsdom) -- DetalleCitaCualitativaPage. Mismo patron
// que preguntas-sugeridas/[id]/__tests__/page.test.ts:
// renderToStaticMarkup + notFound() mockeado para lanzar (el guard de
// rol ya corrio en curaduria/layout.tsx, fuera del alcance de esta
// pagina). EditarCitaPanel/TransicionarCitaPanel son componentes CLIENTE
// que usan useRouter() -- se mockea next/navigation igual que alli.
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
vi.mock("@/infra/investigacion/curaduriaCitaCualitativa", () => ({
  obtenerCitaCualitativaCuradorPorId: (...args: unknown[]) => obtenerMock(...args),
}));

function construirParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const CITA_PENDIENTE = {
  id: "cita-1",
  textoRedactado: "el proveedor [REDACTADO] no avisó el retraso a tiempo",
  dimensionSegmento: null,
  valorSegmento: null,
  estado: "PENDIENTE_REVISION",
  createdAt: new Date("2026-12-16T00:00:00.000Z"),
  revisadaEn: null,
};

describe("DetalleCitaCualitativaPage", () => {
  it("cita inexistente -- notFound(), sin oraculo de enumeracion", async () => {
    obtenerMock.mockResolvedValue(null);
    const { default: DetalleCitaCualitativaPage } = await import("../page");

    await expect(
      DetalleCitaCualitativaPage(construirParams("cita-inexistente")) as Promise<ReactElement>,
    ).rejects.toThrow("NOT_FOUND");
  });

  it("cita PENDIENTE_REVISION -- renderiza el texto, el estado, y AMBOS paneles (editar + transicionar)", async () => {
    obtenerMock.mockResolvedValue(CITA_PENDIENTE);
    const { default: DetalleCitaCualitativaPage } = await import("../page");

    const elemento = await DetalleCitaCualitativaPage(construirParams("cita-1"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("el proveedor [REDACTADO] no avisó");
    expect(html).toContain("PENDIENTE_REVISION");
    expect(html).toContain("Guardar cambios");
    expect(html).toContain("Aprobar y publicar");
    expect(html).toContain("Rechazar");
    // Nunca un oraculo de enumeracion ni un dato interno.
    expect(html).not.toContain("curadorId");
    expect(html).not.toContain("datasetVersionId");
  });

  it("cita ya PUBLICADA -- modo solo lectura, nunca muestra los paneles de edicion/transicion", async () => {
    obtenerMock.mockResolvedValue({ ...CITA_PENDIENTE, estado: "PUBLICADA", revisadaEn: new Date("2026-12-16T01:00:00.000Z") });
    const { default: DetalleCitaCualitativaPage } = await import("../page");

    const elemento = await DetalleCitaCualitativaPage(construirParams("cita-1"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("ya fue revisada");
    expect(html).not.toContain("Guardar cambios");
    expect(html).not.toContain("Aprobar y publicar");
  });

  it("cita ya RECHAZADA -- modo solo lectura", async () => {
    obtenerMock.mockResolvedValue({ ...CITA_PENDIENTE, estado: "RECHAZADA", revisadaEn: new Date("2026-12-16T01:00:00.000Z") });
    const { default: DetalleCitaCualitativaPage } = await import("../page");

    const elemento = await DetalleCitaCualitativaPage(construirParams("cita-1"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("ya fue revisada");
    expect(html).not.toContain("Rechazar</button>");
  });

  it("cita con segmento -- muestra dimension y valor", async () => {
    obtenerMock.mockResolvedValue({ ...CITA_PENDIENTE, dimensionSegmento: "sector", valorSegmento: "logística" });
    const { default: DetalleCitaCualitativaPage } = await import("../page");

    const elemento = await DetalleCitaCualitativaPage(construirParams("cita-1"));
    const html = renderToStaticMarkup(elemento as ReactElement);

    expect(html).toContain("sector = logística");
  });
});
