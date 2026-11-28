// Unitarias (PURAS, sin Prisma) -- esZonaHorariaIanaValida() y
// resolverZonaHorariaEfectiva() (src/domain/zonaHoraria.ts). Stockout,
// autorizado por Alex 2026-11-28 -- ver
// docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
//
// Los casos de offset/abreviatura/canonicalizacion de abajo se
// verificaron EMPIRICAMENTE contra el runtime real (node -e) antes de
// escribir zonaHoraria.ts -- no son supuestos sobre el comportamiento de
// Intl.DateTimeFormat (ver el comentario de cabecera de ese archivo).
import { describe, expect, it } from "vitest";
import { esZonaHorariaIanaValida, resolverZonaHorariaEfectiva } from "../zonaHoraria";

describe("esZonaHorariaIanaValida", () => {
  it("acepta zonas IANA reales sin DST (America/Lima, America/Bogota)", () => {
    expect(esZonaHorariaIanaValida("America/Lima")).toBe(true);
    expect(esZonaHorariaIanaValida("America/Bogota")).toBe(true);
  });

  it("acepta una zona IANA real CON DST (America/New_York)", () => {
    expect(esZonaHorariaIanaValida("America/New_York")).toBe(true);
  });

  it("acepta el literal UTC", () => {
    expect(esZonaHorariaIanaValida("UTC")).toBe(true);
  });

  it("rechaza un offset manual (-05:00) -- Intl.DateTimeFormat NO lanza con este valor, por eso no alcanza con 'no lanza'", () => {
    expect(esZonaHorariaIanaValida("-05:00")).toBe(false);
  });

  it("rechaza GMT-5 (offset con prefijo, formato no IANA)", () => {
    expect(esZonaHorariaIanaValida("GMT-5")).toBe(false);
  });

  it("rechaza una abreviatura ambigua (EST) -- Intl la resuelve en silencio a OTRA zona (America/Panama), nunca lanza", () => {
    expect(esZonaHorariaIanaValida("EST")).toBe(false);
  });

  it("rechaza una abreviatura ambigua (PET)", () => {
    expect(esZonaHorariaIanaValida("PET")).toBe(false);
  });

  it("rechaza cadena vacia", () => {
    expect(esZonaHorariaIanaValida("")).toBe(false);
  });

  it("rechaza cadena de solo espacios", () => {
    expect(esZonaHorariaIanaValida("   ")).toBe(false);
  });

  it("rechaza un identificador inventado que no existe", () => {
    expect(esZonaHorariaIanaValida("America/NoExiste")).toBe(false);
  });

  it("rechaza tipos que no son string", () => {
    expect(esZonaHorariaIanaValida(null)).toBe(false);
    expect(esZonaHorariaIanaValida(undefined)).toBe(false);
    expect(esZonaHorariaIanaValida(5)).toBe(false);
    expect(esZonaHorariaIanaValida({})).toBe(false);
  });
});

describe("resolverZonaHorariaEfectiva", () => {
  it("usa la zona de la cadena cuando esta presente y es valida", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: "America/Bogota",
      definicionKpiZonaHoraria: "America/Lima",
    });
    expect(resultado).toEqual({ ok: true, zonaHoraria: "America/Bogota", origen: "CADENA" });
  });

  it("cae al fallback de DefinicionKpi SOLO cuando cadena.zonaHoraria es null", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: null,
      definicionKpiZonaHoraria: "America/Lima",
    });
    expect(resultado).toEqual({ ok: true, zonaHoraria: "America/Lima", origen: "DEFINICION_KPI" });
  });

  it("regla 1 explicita de Alex: un valor de cadena PRESENTE pero invalido NUNCA cae al fallback -- falla en vez de ocultarlo", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: "-05:00",
      definicionKpiZonaHoraria: "America/Lima",
    });
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
  });

  it("una cadena vacia en cadena.zonaHoraria tambien falla en vez de caer al fallback (vacio !== null)", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: "",
      definicionKpiZonaHoraria: "America/Lima",
    });
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
  });

  it("si NINGUNA fuente es valida, devuelve el error fijo -- nunca refleja el valor recibido", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: null,
      definicionKpiZonaHoraria: "EST",
    });
    expect(resultado).toEqual({ ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" });
    expect(JSON.stringify(resultado)).not.toContain("EST");
  });

  it("DefinicionKpi.zonaHoraria invalida, sin cadena configurada -> falla (no hay ninguna fuente valida)", () => {
    const resultado = resolverZonaHorariaEfectiva({
      cadenaZonaHoraria: null,
      definicionKpiZonaHoraria: "-05:00",
    });
    expect(resultado.ok).toBe(false);
  });
});
