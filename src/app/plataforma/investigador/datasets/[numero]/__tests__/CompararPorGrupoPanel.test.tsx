// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- mismo patron que
// PublicarComoPreguntaBoton.test.tsx: fetch global mockeado con
// vi.stubGlobal. Este panel no navega ni hace POST -- solo GET al
// montarse y al cambiar de dimension (via el <select>, nunca un nuevo
// fetch: la respuesta ya trae las 6 dimensiones precomputadas).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CompararPorGrupoPanel from "../CompararPorGrupoPanel";

const fetchMock = vi.fn();

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const RESPUESTA_COMPLETA = {
  ok: true,
  comparacionGrupos: {
    ruleVersion: "investigacion-comparacion-grupos-v1",
    porDimension: {
      rolParticipante: {
        fabricante: { publicable: true, totalOrganizaciones: 25, totalContribuciones: 140 },
        distribuidor: { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" },
        "∅": { publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" },
      },
      pais: {
        CO: { publicable: true, totalOrganizaciones: 30, totalContribuciones: 200 },
      },
      sector: {},
      rangoTamano: {},
      tecnologia: {},
      periodo: {},
    },
  },
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("CompararPorGrupoPanel -- carga", () => {
  it("arranca mostrando 'Cargando…' y pide la dimension precomputada del dataset correcto, nunca calcula nada localmente", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, RESPUESTA_COMPLETA));
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    expect(screen.getByText("Cargando…")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Cargando…")).toBeNull());

    expect(fetchMock).toHaveBeenCalledWith("/api/research/datasets/3/comparacion-grupos");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("respuesta no-ok (ej. 401/404/500) -- mensaje de alerta accesible y generico, nunca expone el error crudo", async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, { ok: false, error: "ERROR_INTERNO" }));
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo cargar la comparación/);
  });

  it("fallo de red -- mismo mensaje generico de alerta que una respuesta no-ok", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo cargar la comparación/);
  });

  it("cuerpo ok:true pero sin comparacionGrupos -- tratado como fallo (mismo mensaje de alerta), nunca una tabla vacia silenciosa", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }));
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo cargar la comparación/);
  });
});

describe("CompararPorGrupoPanel -- tabla por dimension", () => {
  it("dimension por defecto (rol del participante) -- una fila publicable con conteos exactos, una fila suprimida sin conteo, y el sentinela '∅' legible como '(sin dato)'", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, RESPUESTA_COMPLETA));
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    await waitFor(() => expect(screen.queryByText("Cargando…")).toBeNull());

    const filaFabricante = screen.getByText("fabricante").closest("tr")!;
    expect(filaFabricante.textContent).toContain("25");
    expect(filaFabricante.textContent).toContain("140");

    const filaDistribuidor = screen.getByText("distribuidor").closest("tr")!;
    expect(filaDistribuidor.textContent).toMatch(/No alcanza el mínimo de organizaciones para publicarse/);
    expect(filaDistribuidor.textContent).not.toMatch(/\d/);

    expect(screen.getByText("(sin dato)")).toBeTruthy();
  });

  it("cambiar la dimension via el selector muestra los grupos de la nueva dimension SIN volver a pedir datos al servidor", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, RESPUESTA_COMPLETA));
    const usuario = userEvent.setup();
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    await waitFor(() => expect(screen.queryByText("Cargando…")).toBeNull());
    expect(screen.getByText("fabricante")).toBeTruthy();

    await usuario.selectOptions(screen.getByLabelText("Agrupar por"), "pais");

    expect(screen.getByText("CO")).toBeTruthy();
    expect(screen.queryByText("fabricante")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("dimension sin ningun grupo (sector, vacia en la respuesta) -- 'Sin datos', nunca una tabla ni un error", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, RESPUESTA_COMPLETA));
    const usuario = userEvent.setup();
    render(<CompararPorGrupoPanel numeroDataset={3} />);

    await waitFor(() => expect(screen.queryByText("Cargando…")).toBeNull());
    await usuario.selectOptions(screen.getByLabelText("Agrupar por"), "sector");

    expect(screen.getByText("Sin datos para esta dimensión.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
