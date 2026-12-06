import { describe, expect, it, vi } from "vitest";

// Mismo patron ya establecido (p.ej. exportacionMantenimiento.test.ts,
// Incremento 6 PR7): Prisma Client no esta generado en este entorno
// (prisma generate bloqueado por el allowlist de red, ver
// src/infra/prisma/client.ts) -- las funciones de este archivo solo
// reciben `cliente` mockeado en cada prueba, nunca el singleton real, asi
// que basta con que el import no reviente.
vi.mock("../../prisma/client", () => ({ prisma: {} }));

import { listarDatasetVersionesPublicadas, listarSolicitudesExportacionInvestigador } from "../listadosInvestigador";

describe("listarDatasetVersionesPublicadas", () => {
  it("filtra por estado PUBLICADO y pide el shape cerrado, mas reciente primero", async () => {
    const findMany = vi.fn().mockResolvedValue([
      { numero: 3, totalOrganizaciones: 25, totalContribuciones: 100, publicadoEn: new Date("2026-12-01") },
    ]);
    const cliente = { datasetVersion: { findMany } } as never;

    const resultado = await listarDatasetVersionesPublicadas(cliente);

    expect(findMany).toHaveBeenCalledWith({
      where: { estado: "PUBLICADO" },
      select: { numero: true, totalOrganizaciones: true, totalContribuciones: true, publicadoEn: true },
      orderBy: { numero: "desc" },
    });
    expect(resultado).toEqual([
      { numero: 3, totalOrganizaciones: 25, totalContribuciones: 100, publicadoEn: new Date("2026-12-01") },
    ]);
  });

  it("dataset sin ninguna version PUBLICADA -- lista vacia, nunca lanza", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const cliente = { datasetVersion: { findMany } } as never;

    const resultado = await listarDatasetVersionesPublicadas(cliente);

    expect(resultado).toEqual([]);
  });
});

describe("listarSolicitudesExportacionInvestigador", () => {
  it("filtra por usuarioPlataformaId y aplana datasetVersion.numero a datasetVersionNumero", async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "sol-1",
        estado: "COMPLETADA",
        formato: "CSV",
        createdAt: new Date("2026-12-05"),
        datasetVersion: { numero: 2 },
      },
    ]);
    const cliente = { solicitudExportacionInvestigador: { findMany } } as never;

    const resultado = await listarSolicitudesExportacionInvestigador("investigador-1", cliente);

    expect(findMany).toHaveBeenCalledWith({
      where: { usuarioPlataformaId: "investigador-1" },
      select: {
        id: true,
        estado: true,
        formato: true,
        createdAt: true,
        datasetVersion: { select: { numero: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(resultado).toEqual([
      { id: "sol-1", estado: "COMPLETADA", formato: "CSV", createdAt: new Date("2026-12-05"), datasetVersionNumero: 2 },
    ]);
  });

  it("nunca filtra por otro usuarioPlataformaId que el pasado -- no hay forma de ver solicitudes ajenas", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const cliente = { solicitudExportacionInvestigador: { findMany } } as never;

    await listarSolicitudesExportacionInvestigador("investigador-2", cliente);

    const args = findMany.mock.calls[0]![0] as { where: { usuarioPlataformaId: string } };
    expect(args.where.usuarioPlataformaId).toBe("investigador-2");
  });

  it("investigador sin ninguna solicitud -- lista vacia", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const cliente = { solicitudExportacionInvestigador: { findMany } } as never;

    const resultado = await listarSolicitudesExportacionInvestigador("investigador-3", cliente);

    expect(resultado).toEqual([]);
  });
});
