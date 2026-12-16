// Pruebas -- calcularComparacionPorGrupos() (Incremento 6, I6-14/I6-23).
import { describe, expect, it } from "vitest";
import {
  calcularComparacionPorGrupos,
  DIMENSIONES_COMPARACION_GRUPOS,
  type RegistroComparacionGrupos,
} from "../comparacionGrupos";

function registro(orgId: string, overrides: Partial<RegistroComparacionGrupos> = {}): RegistroComparacionGrupos {
  return {
    orgAnonimaId: orgId,
    pais: "PE",
    sector: "Manufactura",
    rangoTamano: "PEQUENA",
    rolParticipante: "PROVEEDOR",
    tecnologia: "sap_erp",
    periodo: "2026-T4",
    ...overrides,
  };
}

function orgsConRol(n: number, rol: string, prefijo: string): RegistroComparacionGrupos[] {
  return Array.from({ length: n }, (_, i) => registro(`${prefijo}-${i}`, { rolParticipante: rol }));
}

describe("calcularComparacionPorGrupos", () => {
  it("calcula las 6 dimensiones siempre, incluso cuando algunas no tienen suficientes organizaciones", () => {
    const registros = [...orgsConRol(20, "PROVEEDOR", "prov"), ...orgsConRol(5, "COMPRADOR", "comp")];

    const resultado = calcularComparacionPorGrupos(registros, 20);

    expect([...resultado.porDimension.keys()].sort()).toEqual([...DIMENSIONES_COMPARACION_GRUPOS].sort());
  });

  it("I6-14: un grupo (rol) que alcanza el umbral se publica con su conteo exacto", () => {
    const registros = orgsConRol(20, "PROVEEDOR", "prov");

    const resultado = calcularComparacionPorGrupos(registros, 20);
    const porRol = resultado.porDimension.get("rolParticipante")!;

    expect(porRol.get("PROVEEDOR")).toEqual({ publicable: true, totalOrganizaciones: 20, totalContribuciones: 20 });
  });

  it("I6-23: un grupo que NO alcanza el umbral queda suprimido (publicable=false, sin conteo), pero sigue apareciendo", () => {
    const registros = [...orgsConRol(20, "PROVEEDOR", "prov"), ...orgsConRol(5, "COMPRADOR", "comp")];

    const resultado = calcularComparacionPorGrupos(registros, 20);
    const porRol = resultado.porDimension.get("rolParticipante")!;

    expect(porRol.get("PROVEEDOR")).toMatchObject({ publicable: true });
    expect(porRol.get("COMPRADOR")).toEqual({ publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" });
  });

  it("un valor ausente/null se agrupa bajo el sentinela de 'sin dato', nunca se descarta la fila", () => {
    const registros = Array.from({ length: 20 }, (_, i) => registro(`org-${i}`, { tecnologia: null }));

    const resultado = calcularComparacionPorGrupos(registros, 20);
    const porTecnologia = resultado.porDimension.get("tecnologia")!;

    expect(porTecnologia.get("∅")).toEqual({ publicable: true, totalOrganizaciones: 20, totalContribuciones: 20 });
  });

  it("organizaciones repetidas (mismo orgAnonimaId, varias filas) NO incrementan el conteo de organizaciones", () => {
    const registros = [
      ...Array.from({ length: 19 }, (_, i) => registro(`org-${i}`)),
      registro("org-0"), // misma organizacion que la primera fila, otra fila
    ];

    const resultado = calcularComparacionPorGrupos(registros, 20);
    const porPais = resultado.porDimension.get("pais")!;

    // 19 organizaciones unicas (org-0 repetida) -- bajo el umbral de 20.
    expect(porPais.get("PE")).toEqual({ publicable: false, motivo: "BAJO_UMBRAL_K_ANONIMATO" });
  });

  it("cada dimension se evalua de forma INDEPENDIENTE -- un grupo publicable en una dimension no afecta a otra", () => {
    // 20 organizaciones con el mismo pais (publicable) pero repartidas en
    // dos roles de 10 cada uno (ninguno alcanza el umbral por si solo).
    const registros = [...orgsConRol(10, "PROVEEDOR", "a"), ...orgsConRol(10, "COMPRADOR", "b")];

    const resultado = calcularComparacionPorGrupos(registros, 20);

    expect(resultado.porDimension.get("pais")!.get("PE")).toMatchObject({ publicable: true, totalOrganizaciones: 20 });
    expect(resultado.porDimension.get("rolParticipante")!.get("PROVEEDOR")).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO",
    });
  });

  it("umbral por defecto (20) si no se pasa explicito", () => {
    const registros = orgsConRol(20, "PROVEEDOR", "prov");

    const resultado = calcularComparacionPorGrupos(registros);

    expect(resultado.porDimension.get("rolParticipante")!.get("PROVEEDOR")).toMatchObject({ publicable: true });
  });

  it("ruleVersion fijo en el resultado", () => {
    const resultado = calcularComparacionPorGrupos([]);
    expect(resultado.ruleVersion).toBe("investigacion-comparacion-grupos-v1");
  });
});
