// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));

import MarcarAusenciaCodigoForm from "../MarcarAusenciaCodigoForm";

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

describe("MarcarAusenciaCodigoForm", () => {
  it("yaMarcadaSinCodigo=false -- no muestra la nota de ya registrado", () => {
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    expect(screen.queryByText(/Ya registraste esta decisión/)).toBeNull();
  });

  it("yaMarcadaSinCodigo=true -- muestra la nota informativa, nunca bloquea el formulario", () => {
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={true} />);

    expect(screen.getByText(/Ya registraste esta decisión/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }).hasAttribute("disabled")).toBe(false);
  });

  it("registro exitoso sin notas -- POST con body vacio, mensaje de confirmacion, router.refresh()", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, { ok: true, ausencia: { id: "ausencia-1", citaId: "cita-1", notas: null, createdAt: "2026-12-16T00:00:00.000Z" } }),
    );
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    await screen.findByText(/ningún código aplica a esta cita/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/research/datasets/3/citas/cita-1/sin-codigo-aplicable",
      expect.objectContaining({ method: "POST", body: JSON.stringify({}) }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("con notas escritas -- se incluyen en el body, y el campo se limpia tras un envio exitoso", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, {
        ok: true,
        ausencia: { id: "ausencia-1", citaId: "cita-1", notas: "revisada, ninguno aplica", createdAt: "2026-12-16T00:00:00.000Z" },
      }),
    );
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.type(screen.getByLabelText("Notas (opcional)"), "revisada, ninguno aplica");
    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    await screen.findByText(/ningún código aplica a esta cita/);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/research/datasets/3/citas/cita-1/sin-codigo-aplicable",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ notas: "revisada, ninguno aplica" }) }),
    );
    expect((screen.getByLabelText("Notas (opcional)") as HTMLTextAreaElement).value).toBe("");
  });

  it("notas en blanco (solo espacios) -- se envia body vacio, nunca la clave notas", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(201, { ok: true, ausencia: { id: "ausencia-1", citaId: "cita-1", notas: null, createdAt: "2026-12-16T00:00:00.000Z" } }),
    );
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.type(screen.getByLabelText("Notas (opcional)"), "   ");
    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    await screen.findByText(/ningún código aplica a esta cita/);
    const cuerpoEnviado = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect("notas" in cuerpoEnviado).toBe(false);
  });

  it("cita no disponible (404) -- mensaje especifico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { ok: false, error: "CITA_NO_DISPONIBLE" }));
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/ya no está disponible/);
  });

  it("ausencia ya registrada (409) -- mensaje especifico", async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { ok: false, error: "AUSENCIA_YA_REGISTRADA" }));
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/Ya registraste antes/);
  });

  it("fallo de red -- mensaje generico de conexion", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const usuario = userEvent.setup();
    render(<MarcarAusenciaCodigoForm numeroDataset={3} citaId="cita-1" yaMarcadaSinCodigo={false} />);

    await usuario.click(screen.getByRole("button", { name: /Marcar que ningún código aplica/ }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/No se pudo conectar/);
  });
});
