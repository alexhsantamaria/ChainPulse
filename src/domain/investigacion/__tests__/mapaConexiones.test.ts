import { describe, expect, it } from "vitest";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../anonimizacion";
import {
  MAPA_CONEXIONES_RULE_VERSION,
  calcularPrevalenciaMapaConexiones,
  construirClaveParTipos,
  type RegistroConexionMapa,
  type TipoNodoMapa,
} from "../mapaConexiones";

function orgsParaPar(n: number, tipoOrigen: TipoNodoMapa, tipoDestino: TipoNodoMapa): RegistroConexionMapa[] {
  return Array.from({ length: n }, (_, i) => ({ orgAnonimaId: `org_${i}`, tipoOrigen, tipoDestino }));
}

describe("MAPA_CONEXIONES_RULE_VERSION -- caracterizacion", () => {
  it("version de regla es estable", () => {
    expect(MAPA_CONEXIONES_RULE_VERSION).toBe("investigacion-mapa-conexiones-v1");
  });
});

describe("construirClaveParTipos", () => {
  it("construye una clave legible 'tipoOrigen->tipoDestino'", () => {
    expect(construirClaveParTipos("PROCESO", "SISTEMA")).toBe("PROCESO->SISTEMA");
  });

  it("el orden importa -- origen/destino invertidos son claves distintas (par ORDENADO)", () => {
    expect(construirClaveParTipos("PROCESO", "SISTEMA")).not.toBe(construirClaveParTipos("SISTEMA", "PROCESO"));
  });
});

describe("calcularPrevalenciaMapaConexiones -- fallar cerrado (k-anonimato) por par ordenado", () => {
  it("no publica la prevalencia de un par con menos organizaciones que el umbral", () => {
    const entrada = orgsParaPar(19, "PROCESO", "SISTEMA");
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO",
    });
  });

  it("publica la prevalencia de un par que alcanza el umbral por defecto (20 organizaciones)", () => {
    const entrada = orgsParaPar(20, "PROCESO", "SISTEMA");
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")).toEqual({
      publicable: true,
      totalOrganizaciones: 20,
      totalContribuciones: 20,
    });
  });

  it("nunca expone el conteo exacto cuando un par no alcanza el umbral", () => {
    const entrada = orgsParaPar(19, "PROCESO", "SISTEMA");
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    const evaluado = resultado.prevalenciaPorPar.get("PROCESO->SISTEMA");
    expect(evaluado).not.toHaveProperty("totalOrganizaciones");
  });

  it("evalua cada par de forma independiente -- uno puede publicarse y otro no", () => {
    const entrada = [...orgsParaPar(20, "PROCESO", "SISTEMA"), ...orgsParaPar(10, "AREA", "PERSONA_DECISORA")];
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")?.publicable).toBe(true);
    expect(resultado.prevalenciaPorPar.get("AREA->PERSONA_DECISORA")?.publicable).toBe(false);
  });

  it("un par ORGANIZACION->AREA y su inverso AREA->ORGANIZACION se cuentan como pares distintos, nunca sumados", () => {
    const entrada = [...orgsParaPar(15, "ORGANIZACION", "AREA"), ...orgsParaPar(15, "AREA", "ORGANIZACION")];
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    // Ninguno de los dos alcanza 20 por separado -- si se hubieran sumado por error, ambos (30) habrian superado el umbral.
    expect(resultado.prevalenciaPorPar.get("ORGANIZACION->AREA")?.publicable).toBe(false);
    expect(resultado.prevalenciaPorPar.get("AREA->ORGANIZACION")?.publicable).toBe(false);
  });

  it("respeta un umbral personalizado", () => {
    const entrada = orgsParaPar(5, "PROCESO", "SISTEMA");
    const resultado = calcularPrevalenciaMapaConexiones(entrada, 5);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")).toEqual({
      publicable: true,
      totalOrganizaciones: 5,
      totalContribuciones: 5,
    });
  });

  it("usa el umbral por defecto (20) cuando no se pasa explicitamente", () => {
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
    const entrada = orgsParaPar(20, "PROCESO", "SISTEMA");
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")?.publicable).toBe(true);
  });

  it("una organizacion con varias conexiones del mismo par solo cuenta una vez para el umbral", () => {
    const entrada: RegistroConexionMapa[] = [
      { orgAnonimaId: "org_unica", tipoOrigen: "PROCESO", tipoDestino: "SISTEMA" },
      { orgAnonimaId: "org_unica", tipoOrigen: "PROCESO", tipoDestino: "SISTEMA" },
    ];
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.get("PROCESO->SISTEMA")).toEqual({
      publicable: false,
      motivo: "BAJO_UMBRAL_K_ANONIMATO",
    });
  });

  it("con cero registros devuelve un mapa vacio, sin lanzar", () => {
    const resultado = calcularPrevalenciaMapaConexiones([]);
    expect(resultado.prevalenciaPorPar.size).toBe(0);
  });

  it("agrupa correctamente varios pares distintos en el mismo lote de entrada", () => {
    const entrada = [
      ...orgsParaPar(20, "PROCESO", "SISTEMA"),
      ...orgsParaPar(25, "ORGANIZACION", "INSTALACION"),
      ...orgsParaPar(30, "PERSONA_DECISORA", "AREA"),
    ];
    const resultado = calcularPrevalenciaMapaConexiones(entrada);
    expect(resultado.prevalenciaPorPar.size).toBe(3);
    expect(resultado.prevalenciaPorPar.get("ORGANIZACION->INSTALACION")).toEqual({
      publicable: true,
      totalOrganizaciones: 25,
      totalContribuciones: 25,
    });
  });
});
