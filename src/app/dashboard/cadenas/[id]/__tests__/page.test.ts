// Pruebas (sin DB, sin jsdom) -- CadenaMapaPage, enfocadas en el bloque
// NUEVO de configuracion de zona horaria (autorizado por Alex 2026-11-28,
// ver docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md). No
// re-prueba el resto de la pagina (mapa/hallazgos), ya cubierto por su
// propio uso en produccion desde antes de este cambio.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

// ZonaHorariaCadenaForm (nuevo, montado sin condicion para ADMINISTRADOR)
// es un componente CLIENTE que llama a useRouter() -- renderToStaticMarkup
// no monta ningun AppRouterContext, asi que necesita un stub (mismo
// problema ya documentado en kpis/lead-time/__tests__/page.test.ts para
// el wizard de Lead time, resuelto alli evitando renderizar el wizard;
// aca no se puede evitar porque el formulario de zona horaria se monta
// siempre para un admin, asi que se mockea next/navigation en vez de
// eso). notFound() se deja como una funcion real minima -- ningun test
// de este archivo ejercita la rama 404 de la pagina.
const routerRefreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: routerRefreshMock, push: vi.fn(), replace: vi.fn() }),
}));

const requireSessionOrRedirectMock = vi.fn();
vi.mock("@/infra/auth/session", () => ({
  requireSessionOrRedirect: (...args: unknown[]) => requireSessionOrRedirectMock(...args),
}));

const cadenaFindUniqueMock = vi.fn();
const hallazgoCadenaFindManyMock = vi.fn();
const tenantClientMock = vi.fn((empresaId: string) => ({
  __empresaId: empresaId,
  cadena: { findUnique: cadenaFindUniqueMock },
  hallazgoCadena: { findMany: hallazgoCadenaFindManyMock },
}));
vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: (empresaId: string) => tenantClientMock(empresaId) }));

const CADENA_BASE = {
  id: "cadena-1",
  nombre: "Cadena Norte",
  productoServicio: "Exportación de arándanos",
  tipoOperacion: "distribucion",
  zonaHoraria: null as string | null,
  nodos: [],
  conexiones: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  cadenaFindUniqueMock.mockResolvedValue(CADENA_BASE);
  hallazgoCadenaFindManyMock.mockResolvedValue([]);
});

describe("CadenaMapaPage -- bloque de zona horaria, admin-gated", () => {
  it("ADMINISTRADOR -- ve el formulario de zona horaria", async () => {
    requireSessionOrRedirectMock.mockResolvedValue({ usuarioId: "u1", empresaId: "empresa-1", rol: "ADMINISTRADOR", email: "a@b.com" });
    const { default: CadenaMapaPage } = await import("../page");
    const elemento = (await CadenaMapaPage({ params: Promise.resolve({ id: "cadena-1" }) })) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("Zona horaria de esta cadena");
  });

  it("RESPONSABLE -- NUNCA ve el formulario de zona horaria (solo administrador puede modificarla)", async () => {
    requireSessionOrRedirectMock.mockResolvedValue({ usuarioId: "u2", empresaId: "empresa-1", rol: "RESPONSABLE", email: "b@b.com" });
    const { default: CadenaMapaPage } = await import("../page");
    const elemento = (await CadenaMapaPage({ params: Promise.resolve({ id: "cadena-1" }) })) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).not.toContain("Zona horaria de esta cadena");
  });

  it("la pagina sigue siendo accesible para cualquier rol (requireSessionOrRedirect, NUNCA requireAdminOrRedirect) -- solo el bloque se oculta", async () => {
    requireSessionOrRedirectMock.mockResolvedValue({ usuarioId: "u2", empresaId: "empresa-1", rol: "RESPONSABLE", email: "b@b.com" });
    const { default: CadenaMapaPage } = await import("../page");
    const elemento = (await CadenaMapaPage({ params: Promise.resolve({ id: "cadena-1" }) })) as ReactElement;
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain("Cadena Norte");
    expect(requireSessionOrRedirectMock).toHaveBeenCalledTimes(1);
  });
});
