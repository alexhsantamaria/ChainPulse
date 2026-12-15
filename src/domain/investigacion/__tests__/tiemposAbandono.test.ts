import { describe, expect, it } from "vitest";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../anonimizacion";
import {
  TIEMPOS_ABANDONO_RULE_VERSION,
  VENTANA_GRACIA_ABANDONO_MS,
  calcularTiemposYAbandono,
  clasificarEvaluacion,
  type RegistroTiempoEvaluacion,
} from "../tiemposAbandono";

// Fecha fija de referencia para todas las pruebas -- nunca usar Date.now()
// aca, misma disciplina de determinismo que exige el propio archivo.
const AHORA = new Date("2026-12-15T12:00:00.000Z");

function minutosAntes(minutos: number): Date {
  return new Date(AHORA.getTime() - minutos * 60 * 1000);
}

function construirRegistros(
  // [orgAnonimaId, minutosDesdeCreacion, minutosDesdeHallazgo | null]
  // minutosDesdeHallazgo === null => sin hallazgo todavia (no completada).
  filas: ReadonlyArray<readonly [string, number, number | null]>,
): RegistroTiempoEvaluacion[] {
  return filas.map(([orgAnonimaId, creadaHaceMin, hallazgoHaceMin]) => ({
    orgAnonimaId,
    creadaEn: minutosAntes(creadaHaceMin),
    primerHallazgoEn: hallazgoHaceMin === null ? null : minutosAntes(hallazgoHaceMin),
  }));
}

function registrosDeNOrganizacionesCompletadas(n: number, duracionSegundos: number): RegistroTiempoEvaluacion[] {
  return Array.from({ length: n }, (_, i) => ({
    orgAnonimaId: `org_${i}`,
    creadaEn: new Date(AHORA.getTime() - 60 * 60 * 1000),
    primerHallazgoEn: new Date(AHORA.getTime() - 60 * 60 * 1000 + duracionSegundos * 1000),
  }));
}

// Construye un registro COMPLETADO a partir de su duracion exacta en
// segundos, sin pasar por minutosAntes (evita errores de redondeo/signo al
// mezclar minutos y segundos en un mismo caso de prueba).
function registroConDuracion(
  orgAnonimaId: string,
  duracionSegundos: number,
  creadaHaceSegundos: number,
): RegistroTiempoEvaluacion {
  const creadaEn = new Date(AHORA.getTime() - creadaHaceSegundos * 1000);
  return { orgAnonimaId, creadaEn, primerHallazgoEn: new Date(creadaEn.getTime() + duracionSegundos * 1000) };
}

describe("TIEMPOS_ABANDONO_RULE_VERSION / VENTANA_GRACIA_ABANDONO_MS -- caracterizacion", () => {
  it("version de regla es estable", () => {
    expect(TIEMPOS_ABANDONO_RULE_VERSION).toBe("investigacion-tiempos-abandono-v1");
  });

  it("ventana de gracia por defecto es 2 horas", () => {
    expect(VENTANA_GRACIA_ABANDONO_MS).toBe(2 * 60 * 60 * 1000);
  });
});

describe("clasificarEvaluacion", () => {
  it("clasifica como COMPLETADA cuando hay primerHallazgoEn, sin importar cuanto tiempo paso", () => {
    const registro = { creadaEn: minutosAntes(500), primerHallazgoEn: minutosAntes(1) };
    expect(clasificarEvaluacion(registro, AHORA)).toBe("COMPLETADA");
  });

  it("clasifica como EN_PROGRESO cuando no hay hallazgo y no paso la ventana de gracia", () => {
    const registro = { creadaEn: minutosAntes(30), primerHallazgoEn: null };
    expect(clasificarEvaluacion(registro, AHORA)).toBe("EN_PROGRESO");
  });

  it("clasifica como ABANDONADA cuando no hay hallazgo y ya paso la ventana de gracia", () => {
    const registro = { creadaEn: minutosAntes(200), primerHallazgoEn: null };
    expect(clasificarEvaluacion(registro, AHORA)).toBe("ABANDONADA");
  });

  it("el limite exacto de la ventana de gracia cuenta como ABANDONADA (>=, no solo >)", () => {
    const registro = { creadaEn: new Date(AHORA.getTime() - VENTANA_GRACIA_ABANDONO_MS), primerHallazgoEn: null };
    expect(clasificarEvaluacion(registro, AHORA)).toBe("ABANDONADA");
  });

  it("respeta una ventana de gracia personalizada", () => {
    const registro = { creadaEn: minutosAntes(10), primerHallazgoEn: null };
    expect(clasificarEvaluacion(registro, AHORA, 5 * 60 * 1000)).toBe("ABANDONADA");
    expect(clasificarEvaluacion(registro, AHORA, 15 * 60 * 1000)).toBe("EN_PROGRESO");
  });
});

describe("calcularTiemposYAbandono -- fallar cerrado (k-anonimato)", () => {
  it("no publica ninguna metrica cuando hay menos organizaciones que el umbral", () => {
    // 19 completadas de distintas orgs -- uno menos que el umbral de 20.
    const registros = registrosDeNOrganizacionesCompletadas(19, 90);
    const resultado = calcularTiemposYAbandono(registros, AHORA);

    expect(resultado.tasaAbandono).toEqual({ publicable: false });
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: false });
    // Los conteos crudos SI se exponen (no son el dato sensible; el valor
    // agregado si lo es) -- mismo criterio que evaluarUmbralSegmento, que
    // expone el conteo pero no mas detalle cuando no alcanza el umbral.
    expect(resultado.totalCompletadas).toBe(19);
  });

  it("publica ambas metricas cuando se alcanza el umbral por defecto (20 organizaciones)", () => {
    const registros = registrosDeNOrganizacionesCompletadas(20, 90);
    const resultado = calcularTiemposYAbandono(registros, AHORA);

    expect(resultado.tasaAbandono).toEqual({ publicable: true, valor: 0 });
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: true, valor: 90 });
  });

  it("evalua la tasa de abandono y la duracion de forma independiente", () => {
    const completadas = registrosDeNOrganizacionesCompletadas(20, 60);
    const resultado = calcularTiemposYAbandono(completadas, AHORA);
    expect(resultado.duracionMedianaSegundos.publicable).toBe(true);
  });

  it("permite que la tasa de abandono se publique aunque la duracion no alcance el umbral", () => {
    // 15 completadas (no alcanza 20 para duracion) + 10 abandonadas de
    // organizaciones DISTINTAS => pool de tasa = 25 organizaciones unicas,
    // que SI alcanza el umbral para la tasa.
    const completadas = construirRegistros(
      Array.from({ length: 15 }, (_, i) => [`org_c${i}`, 60, 1] as const),
    );
    const abandonadas = construirRegistros(
      Array.from({ length: 10 }, (_, i) => [`org_a${i}`, 200, null] as const),
    );
    const resultado = calcularTiemposYAbandono([...completadas, ...abandonadas], AHORA);

    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: false });
    expect(resultado.tasaAbandono).toEqual({ publicable: true, valor: 10 / 25 });
  });

  it("respeta un umbral personalizado", () => {
    const registros = registrosDeNOrganizacionesCompletadas(5, 90);
    const resultado = calcularTiemposYAbandono(registros, AHORA, 5);
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: true, valor: 90 });
  });

  it("usa el umbral por defecto (20) cuando no se pasa explicitamente", () => {
    const registros = registrosDeNOrganizacionesCompletadas(20, 90);
    const resultado = calcularTiemposYAbandono(registros, AHORA);
    expect(resultado.duracionMedianaSegundos.publicable).toBe(true);
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
  });
});

describe("calcularTiemposYAbandono -- clasificacion y conteos", () => {
  it("separa correctamente completadas, abandonadas y en-progreso, y excluye en-progreso del denominador de la tasa", () => {
    const registros = construirRegistros([
      ...Array.from({ length: 20 }, (_, i) => [`org_comp_${i}`, 60, 1] as const),
      ...Array.from({ length: 20 }, (_, i) => [`org_aband_${i}`, 300, null] as const),
      ...Array.from({ length: 5 }, (_, i) => [`org_prog_${i}`, 10, null] as const),
    ]);
    const resultado = calcularTiemposYAbandono(registros, AHORA);

    expect(resultado.totalCompletadas).toBe(20);
    expect(resultado.totalAbandonadas).toBe(20);
    expect(resultado.totalEnProgreso).toBe(5);
    // Denominador de la tasa = 20 + 20 = 40, NUNCA 45 (en-progreso afuera).
    expect(resultado.tasaAbandono).toEqual({ publicable: true, valor: 20 / 40 });
  });

  it("una organizacion con varias evaluaciones solo cuenta una vez para el umbral de k-anonimato", () => {
    // 3 evaluaciones de la MISMA organizacion -- igual que
    // contarOrganizacionesUnicas en anonimizacion.ts, esto nunca debe
    // alcanzar un umbral de 20 organizaciones reales.
    const registros = construirRegistros([
      ["org_unica", 60, 1],
      ["org_unica", 70, 1],
      ["org_unica", 80, 1],
    ]);
    const resultado = calcularTiemposYAbandono(registros, AHORA);
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: false });
  });

  it("calcula la mediana (no el promedio) de la duracion, resistente a un valor atipico", () => {
    // 19 evaluaciones de 60s + 1 de 10000s (sesion dejada abierta) =>
    // 20 organizaciones (alcanza el umbral). La mediana debe seguir en
    // 60, mientras que el promedio se dispararia por el atipico.
    const normales = Array.from({ length: 19 }, (_, i) => registroConDuracion(`org_${i}`, 60, 7200));
    const outlier = registroConDuracion("org_outlier", 10000, 20000);
    const resultado = calcularTiemposYAbandono([...normales, outlier], AHORA);
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: true, valor: 60 });
  });

  it("con cero registros no publica nada y todos los conteos quedan en cero", () => {
    const resultado = calcularTiemposYAbandono([], AHORA);
    expect(resultado.tasaAbandono).toEqual({ publicable: false });
    expect(resultado.duracionMedianaSegundos).toEqual({ publicable: false });
    expect(resultado.totalCompletadas).toBe(0);
    expect(resultado.totalAbandonadas).toBe(0);
    expect(resultado.totalEnProgreso).toBe(0);
  });
});
