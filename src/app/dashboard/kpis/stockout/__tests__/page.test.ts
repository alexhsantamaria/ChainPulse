// Pruebas (sin DB, sin jsdom) -- DeclaracionStockoutPage (historial de
// observaciones Stockout). Mismo patron que
// src/app/dashboard/kpis/lead-time/__tests__/page.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { fijarZonaHorariaDePrueba } from "../../_compartido/__tests__/entornoPruebaZonaHoraria";

const requireAdminOrRedirectMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({
  requireAdminOrRedirect: (...args: unknown[]) => requireAdminOrRedirectMock(...args),
}));

const cadenaFindManyMock = vi.fn();
const observacionKpiFindManyMock = vi.fn();
const tenantClientMock = vi.fn((empresaId: string) => ({
  __empresaId: empresaId,
  cadena: { findMany: cadenaFindManyMock },
  observacionKpi: { findMany: observacionKpiFindManyMock },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({
  tenantClient: (empresaId: string) => tenantClientMock(empresaId),
}));

const SESION_ADMIN = { usuarioId: "usuario-1", empresaId: "empresa-aislada", rol: "ADMINISTRADOR" as const, email: "a@b.com" };

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminOrRedirectMock.mockResolvedValue(SESION_ADMIN);
  // Vacio a proposito -- mismo motivo que lead-time/__tests__/page.test.ts:
  // con cadenas.length > 0 la pagina monta el wizard cliente (useRouter()).
  cadenaFindManyMock.mockResolvedValue([]);
});

describe("DeclaracionStockoutPage -- aislamiento/autorizacion", () => {
  it("exige sesion de ADMINISTRADOR -- llama a requireAdminOrRedirect() antes de resolver cualquier dato", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    await DeclaracionStockoutPage();
    expect(requireAdminOrRedirectMock).toHaveBeenCalledTimes(1);
  });

  it("resuelve el historial con tenantClient(empresaId) de la SESION -- aislamiento de tenant (RNF1 capa 1)", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    await DeclaracionStockoutPage();
    expect(tenantClientMock).toHaveBeenCalledWith(SESION_ADMIN.empresaId);
  });

  it("filtra el historial por definicionKpi.codigo === 'STOCKOUT' -- nunca muestra observaciones de otro KPI", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    await DeclaracionStockoutPage();
    expect(observacionKpiFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ definicionKpi: { codigo: "STOCKOUT" } }) }),
    );
  });
});

describe("DeclaracionStockoutPage -- historial (periodoInicio/periodoFin date-only)", () => {
  it("en America/Lima (UTC-5), el periodo del historial se muestra con el dia calendario correcto (nunca un dia antes)", async () => {
    const restaurarTZ = fijarZonaHorariaDePrueba("America/Lima");
    try {
      observacionKpiFindManyMock.mockResolvedValue([
        {
          id: "obs-1",
          periodoInicio: new Date("2026-09-01T00:00:00.000Z"),
          periodoFin: new Date("2026-09-30T00:00:00.000Z"),
          valor: 0.08,
          fuente: "manual",
          cadena: { nombre: "Cadena Norte" },
        },
      ]);
      const { default: DeclaracionStockoutPage } = await import("../page");
      const elemento = (await DeclaracionStockoutPage()) as ReactElement;
      const html = renderToStaticMarkup(elemento);

      expect(html).toContain("01 set. 2026");
      expect(html).toContain("30 set. 2026");
      expect(html).not.toContain("29 set. 2026");
    } finally {
      restaurarTZ();
    }
  });

  it("sin observaciones -- muestra el mensaje de historial vacio, sin reventar formateando fechas", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    const elemento = (await DeclaracionStockoutPage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("Todavía no hay ninguna observación Stockout declarada.");
  });

  it("valor formateado como PORCENTAJE (nunca como dias) -- 8.0% para valor 0.08", async () => {
    observacionKpiFindManyMock.mockResolvedValue([
      {
        id: "obs-pct",
        periodoInicio: new Date("2026-02-01T00:00:00.000Z"),
        periodoFin: new Date("2026-02-28T00:00:00.000Z"),
        valor: 0.08,
        fuente: "pegado",
        cadena: { nombre: "Cadena Sur" },
      },
    ]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    const elemento = (await DeclaracionStockoutPage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("8.0%");
  });

  it("valor null (sin datos suficientes) se muestra como '--', sin reventar", async () => {
    observacionKpiFindManyMock.mockResolvedValue([
      {
        id: "obs-null",
        periodoInicio: new Date("2026-02-01T00:00:00.000Z"),
        periodoFin: new Date("2026-02-28T00:00:00.000Z"),
        valor: null,
        fuente: "manual",
        cadena: { nombre: "Cadena Sin Datos" },
      },
    ]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    const elemento = (await DeclaracionStockoutPage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("--");
  });

  it("el enlace de cada fila del historial apunta a /dashboard/kpis/stockout/observaciones/<id> -- la misma ruta que expone el wrapper de detalle", async () => {
    observacionKpiFindManyMock.mockResolvedValue([
      {
        id: "obs-enlace-1",
        periodoInicio: new Date("2026-03-01T00:00:00.000Z"),
        periodoFin: new Date("2026-03-31T00:00:00.000Z"),
        valor: 0.1,
        fuente: "pegado",
        cadena: { nombre: "Cadena Este" },
      },
    ]);
    const { default: DeclaracionStockoutPage } = await import("../page");
    const elemento = (await DeclaracionStockoutPage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain('href="/dashboard/kpis/stockout/observaciones/obs-enlace-1"');
  });
});
