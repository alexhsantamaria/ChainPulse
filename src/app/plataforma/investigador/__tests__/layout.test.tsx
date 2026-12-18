// @vitest-environment jsdom
//
// Render real (mismo patron que ConsultasPanel.test.tsx, Incremento 5
// PR1 ronda 2): LayoutInvestigador es un Server Component async -- se
// invoca directo para resolver su JSX (await LayoutInvestigador(...)),
// y el ELEMENTO YA RESUELTO es lo que se pasa a render().
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const requireInvestigadorOrRedirectMock = vi.fn();
vi.mock("@/infra/auth/sessionPlataforma", () => ({
  requireInvestigadorOrRedirect: (...args: unknown[]) => requireInvestigadorOrRedirectMock(...args),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("LayoutInvestigador", () => {
  it("declara el segmento completo como dinamico (force-dynamic) -- evita prerender estatico con Prisma/sesion en build time (regresion Vercel Preview PR #70)", async () => {
    const modulo = await import("../layout");

    expect(modulo.dynamic).toBe("force-dynamic");
  });

  it("sesion INVESTIGADOR vigente -- renderiza nav con los tres enlaces del area y la sesion, sin redirigir", async () => {
    requireInvestigadorOrRedirectMock.mockResolvedValue({
      usuarioId: "investigador-1",
      rol: "INVESTIGADOR",
      sessionVersion: 1,
    });
    const { default: LayoutInvestigador } = await import("../layout");

    const elemento = await LayoutInvestigador({ children: <p>contenido de prueba</p> });
    render(elemento);

    expect(screen.getByRole("navigation", { name: "Navegación del investigador" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Datasets publicados" }).getAttribute("href")).toBe(
      "/plataforma/investigador/datasets",
    );
    expect(screen.getByRole("link", { name: "Mis solicitudes de exportación" }).getAttribute("href")).toBe(
      "/plataforma/investigador/solicitudes",
    );
    expect(screen.getByRole("link", { name: "Preguntas sugeridas" }).getAttribute("href")).toBe(
      "/plataforma/investigador/preguntas-sugeridas",
    );
    expect(screen.getByText(/investigador-1/)).toBeTruthy();
    expect(screen.getByText("contenido de prueba")).toBeTruthy();
  });

  it("sin sesion valida (guard redirige internamente) -- la promesa se rechaza, el layout nunca termina de construirse", async () => {
    requireInvestigadorOrRedirectMock.mockRejectedValue(new Error("REDIRECT:/plataforma/login"));
    const { default: LayoutInvestigador } = await import("../layout");

    await expect(LayoutInvestigador({ children: <p>no deberia verse</p> })).rejects.toThrow(
      "REDIRECT:/plataforma/login",
    );
  });
});
