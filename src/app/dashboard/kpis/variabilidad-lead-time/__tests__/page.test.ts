// Pruebas (sin DB, sin jsdom) -- DeclaracionVariabilidadLeadTimePage
// (historial de observaciones Variabilidad de lead time). Mismo patron
// y mismo motivo que
// src/app/dashboard/kpis/lead-time/__tests__/page.test.ts -- ver su
// comentario de cabecera.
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
  // Vacio a proposito: con cadenas.length > 0 la pagina monta el wizard
  // cliente (useRouter()), que revienta bajo renderToStaticMarkup sin un
  // AppRouterContext montado -- el historial (lo que prueban estos
  // tests) se renderiza igual sin importar cadenas.length.
  cadenaFindManyMock.mockResolvedValue([]);
});

describe("DeclaracionVariabilidadLeadTimePage -- aislamiento/autorizacion", () => {
  it("exige sesion de ADMINISTRADOR -- llama a requireAdminOrRedirect() antes de resolver cualquier dato", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    await DeclaracionVariabilidadLeadTimePage();

    expect(requireAdminOrRedirectMock).toHaveBeenCalledTimes(1);
  });

  it("resuelve el historial con tenantClient(empresaId) de la SESION -- nunca con un empresaId distinto (aislamiento de tenant, RNF1 capa 1)", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    await DeclaracionVariabilidadLeadTimePage();

    expect(tenantClientMock).toHaveBeenCalledWith(SESION_ADMIN.empresaId);
  });

  it("filtra el historial por definicionKpi.codigo === 'VARIABILIDAD_LEAD_TIME' -- nunca muestra observaciones de otro KPI", async () => {
    observacionKpiFindManyMock.mockResolvedValue([]);
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    await DeclaracionVariabilidadLeadTimePage();

    expect(observacionKpiFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ definicionKpi: { codigo: "VARIABILIDAD_LEAD_TIME" } }) }),
    );
  });
});

describe("DeclaracionVariabilidadLeadTimePage -- historial (periodoInicio/periodoFin date-only)", () => {
  it("en America/Lima (UTC-5), el periodo del historial se muestra con el dia calendario correcto (01 set. - 30 set., nunca 29 set.)", async () => {
    const restaurarTZ = fijarZonaHorariaDePrueba("America/Lima");
    try {
      observacionKpiFindManyMock.mockResolvedValue([
        {
          id: "obs-1",
          periodoInicio: new Date("2026-09-01T00:00:00.000Z"),
          periodoFin: new Date("2026-09-30T00:00:00.000Z"),
          valor: 2.1,
          fuente: "manual",
          cadena: { nombre: "Cadena Norte" },
        },
      ]);
      const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

      const elemento = (await DeclaracionVariabilidadLeadTimePage()) as ReactElement;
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
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    const elemento = (await DeclaracionVariabilidadLeadTimePage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);

    expect(html).toContain("Todavía no hay ninguna observación de Variabilidad de lead time declarada.");
  });

  it("valor en dias (nunca formateado como porcentaje) y numerador/denominador nulos no revientan el render", async () => {
    observacionKpiFindManyMock.mockResolvedValue([
      {
        id: "obs-manual",
        periodoInicio: new Date("2026-02-01T00:00:00.000Z"),
        periodoFin: new Date("2026-02-28T00:00:00.000Z"),
        valor: 2.1,
        fuente: "manual",
        cadena: { nombre: "Cadena Sur" },
      },
    ]);
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    const elemento = (await DeclaracionVariabilidadLeadTimePage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);

    expect(html).toContain("2.1 días");
    expect(html).not.toContain("2.1%");
    expect(html).not.toContain("210%");
  });

  it("el enlace de cada fila del historial apunta a /dashboard/kpis/variabilidad-lead-time/observaciones/<id>", async () => {
    observacionKpiFindManyMock.mockResolvedValue([
      {
        id: "obs-enlace-1",
        periodoInicio: new Date("2026-03-01T00:00:00.000Z"),
        periodoFin: new Date("2026-03-31T00:00:00.000Z"),
        valor: 0,
        fuente: "pegado",
        cadena: { nombre: "Cadena Este" },
      },
    ]);
    const { default: DeclaracionVariabilidadLeadTimePage } = await import("../page");

    const elemento = (await DeclaracionVariabilidadLeadTimePage()) as ReactElement;
    const html = renderToStaticMarkup(elemento);

    expect(html).toContain('href="/dashboard/kpis/variabilidad-lead-time/observaciones/obs-enlace-1"');
  });
});
