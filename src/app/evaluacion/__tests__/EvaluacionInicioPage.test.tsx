// @vitest-environment jsdom
//
// Pruebas de RENDER REAL (mismo patron que ResultadoForm.test.tsx):
// fetch global mockeado con vi.stubGlobal, useRouter mockeado
// (TransicionarPreguntaPanel.test.tsx). Cubre S10-10 (2026-12-17):
// periodoInicio/periodoFin ahora son 2 campos de fecha reales detras de
// "Agregar contexto (opcional)" -- cuando se dejan vacios, el payload no
// los manda (mismo comportamiento de siempre, el backend sigue aplicando
// su default de 30 dias); cuando se completan, se envian como datetime
// ISO completo (no la fecha "YYYY-MM-DD" cruda del input), que es lo que
// exige crearEvaluacionSchema en src/app/api/public/evaluations/route.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EvaluacionInicioPage from "../page";

const fetchMock = vi.fn();
const routerPushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock }),
}));

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function mockCreacionOk() {
  fetchMock.mockImplementation(() =>
    Promise.resolve(
      jsonResponse(200, {
        ok: true,
        evaluacionExpresV2Id: "eval-1",
        preguntas: [],
      }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function completarCamposObligatorios(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByLabelText("¿Qué producto, servicio o familia vas a evaluar?"),
    "Repuestos línea B",
  );
  await user.selectOptions(screen.getByLabelText("Tipo de operación"), "manufactura");
}

function cuerpoEnviado(): Record<string, unknown> {
  // noUncheckedIndexedAccess: ya se verifico arriba (waitFor) que fetchMock
  // fue llamado al menos una vez antes de leer esto.
  const llamada = fetchMock.mock.calls[0]!;
  return JSON.parse(llamada[1].body as string);
}

describe("EvaluacionInicioPage -- periodoInicio/periodoFin (S10-10)", () => {
  it("si se dejan vacios, no manda periodoInicio/periodoFin en el payload (el backend sigue aplicando su default)", async () => {
    mockCreacionOk();
    const user = userEvent.setup();
    render(<EvaluacionInicioPage />);

    await completarCamposObligatorios(user);
    await user.click(screen.getByRole("button", { name: "Comenzar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const cuerpo = cuerpoEnviado();
    expect(cuerpo.periodoInicio).toBeUndefined();
    expect(cuerpo.periodoFin).toBeUndefined();
  });

  it("si se completan, los envia como datetime ISO completo (no la fecha cruda del input)", async () => {
    mockCreacionOk();
    const user = userEvent.setup();
    render(<EvaluacionInicioPage />);

    await completarCamposObligatorios(user);
    await user.click(screen.getByRole("button", { name: "Agregar contexto (opcional)" }));
    await user.type(screen.getByLabelText("Período — inicio"), "2026-11-01");
    await user.type(screen.getByLabelText("Período — fin"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Comenzar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const cuerpo = cuerpoEnviado();
    expect(cuerpo.periodoInicio).toBe(new Date("2026-11-01").toISOString());
    expect(cuerpo.periodoFin).toBe(new Date("2026-12-01").toISOString());
  });

  it("si solo se completa uno de los dos, solo ese se envia (el otro sigue sin mandarse)", async () => {
    mockCreacionOk();
    const user = userEvent.setup();
    render(<EvaluacionInicioPage />);

    await completarCamposObligatorios(user);
    await user.click(screen.getByRole("button", { name: "Agregar contexto (opcional)" }));
    await user.type(screen.getByLabelText("Período — fin"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Comenzar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const cuerpo = cuerpoEnviado();
    expect(cuerpo.periodoInicio).toBeUndefined();
    expect(cuerpo.periodoFin).toBe(new Date("2026-12-01").toISOString());
  });
});

describe("EvaluacionInicioPage -- cargo (2026-12-18)", () => {
  it("si se deja vacio, no manda cargo en el payload", async () => {
    mockCreacionOk();
    const user = userEvent.setup();
    render(<EvaluacionInicioPage />);

    await completarCamposObligatorios(user);
    await user.click(screen.getByRole("button", { name: "Comenzar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const cuerpo = cuerpoEnviado();
    expect(cuerpo.cargo).toBeUndefined();
  });

  it("si se completa, se manda tal cual en el payload, separado de rolParticipante", async () => {
    mockCreacionOk();
    const user = userEvent.setup();
    render(<EvaluacionInicioPage />);

    await completarCamposObligatorios(user);
    await user.click(screen.getByRole("button", { name: "Agregar contexto (opcional)" }));
    await user.type(screen.getByLabelText("Tu rol"), "Operaciones");
    await user.type(screen.getByLabelText("Cargo"), "Gerente de Operaciones");
    await user.click(screen.getByRole("button", { name: "Comenzar" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const cuerpo = cuerpoEnviado();
    expect(cuerpo.rolParticipante).toBe("Operaciones");
    expect(cuerpo.cargo).toBe("Gerente de Operaciones");
  });
});
