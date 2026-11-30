import { beforeEach, describe, expect, it, vi } from "vitest";

const cadenaFindUnique = vi.fn();
const incidenteCreate = vi.fn();
const incidenteFindUnique = vi.fn();
const incidenteUpdate = vi.fn();
const cliente = {
  cadena: { findUnique: cadenaFindUnique },
  incidenteOperativo: { create: incidenteCreate, findUnique: incidenteFindUnique, update: incidenteUpdate },
};

vi.mock("@/infra/prisma/tenantClient", () => ({ tenantClient: () => cliente }));

import { actualizarIncidenteOperativo, crearIncidenteOperativo } from "../servicio";

const BASE = {
  cadenaId: "cadena-1",
  referencia: " INC  1 ",
  titulo: " Corte de energia ",
  ocurrioEn: "2026-11-30T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  cadenaFindUnique.mockResolvedValue({ id: "cadena-1" });
  incidenteCreate.mockResolvedValue({ id: "inc-1" });
  incidenteUpdate.mockResolvedValue({ id: "inc-1" });
});

describe("crearIncidenteOperativo", () => {
  it("normaliza la identidad y persiste mediante el cliente tenant", async () => {
    const resultado = await crearIncidenteOperativo("empresa-1", BASE);
    expect(resultado).toEqual({ ok: true, incidente: { id: "inc-1" } });
    expect(incidenteCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        empresaId: "empresa-1",
        referencia: "INC 1",
        referenciaClave: "inc 1",
        cadenaId: "cadena-1",
      }),
    });
  });

  it("no persiste si la cadena no pertenece al tenant", async () => {
    cadenaFindUnique.mockResolvedValue(null);
    expect(await crearIncidenteOperativo("empresa-1", BASE)).toEqual({ ok: false, error: "CADENA_INEXISTENTE" });
    expect(incidenteCreate).not.toHaveBeenCalled();
  });
});

describe("actualizarIncidenteOperativo", () => {
  const EXISTENTE = {
    id: "inc-1",
    cadenaId: "cadena-1",
    referencia: "INC 1",
    titulo: "Corte de energia",
    ocurrioEn: new Date("2026-11-30T10:00:00.000Z"),
    interrumpioEn: null,
    detectadoEn: null,
    decididoEn: null,
    recuperadoEn: null,
  };

  it("completa progresivamente un hito sin borrar los demas", async () => {
    incidenteFindUnique.mockResolvedValue(EXISTENTE);
    const resultado = await actualizarIncidenteOperativo("empresa-1", "inc-1", {
      detectadoEn: "2026-11-30T11:00:00.000Z",
    });
    expect(resultado.ok).toBe(true);
    expect(incidenteUpdate).toHaveBeenCalledWith({
      where: { id: "inc-1" },
      data: expect.objectContaining({
        detectadoEn: new Date("2026-11-30T11:00:00.000Z"),
        interrumpioEn: null,
        referencia: "INC 1",
      }),
    });
  });

  it("no permite mover el incidente a otra cadena", async () => {
    incidenteFindUnique.mockResolvedValue(EXISTENTE);
    expect(await actualizarIncidenteOperativo("empresa-1", "inc-1", { cadenaId: "otra" })).toEqual({
      ok: false,
      error: "CADENA_INMUTABLE",
    });
    expect(incidenteUpdate).not.toHaveBeenCalled();
  });
});
