// Corte final de incidentes (Alex, 2026-12-02): Tiempo de recuperacion,
// tercer y ultimo KPI del grupo "tiempo entre dos hitos de un incidente"
// (Deteccion, Decision, Recuperacion). Mismo patron EXACTO que
// tiempoDecision/declarar.ts -- solo cambia que par de hitos del mismo
// IncidenteOperativo se esta comparando: aca `interrumpioEn` (inicio) y
// `recuperadoEn` (fin), mientras que Decision usaba `detectadoEn`/
// `decididoEn` y Deteccion usaba `ocurrioEn`/`detectadoEn`.
import { calcularTiempoRecuperacion } from "@/engine/kpis/tiempoRecuperacion";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";

export interface IncidenteParaTiempoRecuperacion {
  referencia: string;
  interrumpioEn: Date;
  recuperadoEn: Date | null;
}

export type FalloTiempoRecuperacion = { ok: false; error: "DATOS_INVALIDOS" };

function fechaCalendarioUtc(valor: string): Date | null {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!coincidencia) return null;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
    ? fecha
    : null;
}

export function parsearPeriodoTiempoRecuperacion(
  entrada: unknown,
): { ok: true; cadenaId: string; inicio: Date; finInclusivo: Date; finExclusivo: Date } | FalloTiempoRecuperacion {
  if (typeof entrada !== "object" || entrada === null || Array.isArray(entrada)) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const datos = entrada as Record<string, unknown>;
  if (
    typeof datos.cadenaId !== "string" ||
    !datos.cadenaId.trim() ||
    typeof datos.periodoInicio !== "string" ||
    typeof datos.periodoFin !== "string"
  ) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const inicio = fechaCalendarioUtc(datos.periodoInicio);
  const finInclusivo = fechaCalendarioUtc(datos.periodoFin);
  if (!inicio || !finInclusivo || inicio > finInclusivo) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const finExclusivo = new Date(finInclusivo.getTime() + 86_400_000);
  if (!Number.isFinite(finExclusivo.getTime())) return { ok: false, error: "DATOS_INVALIDOS" };
  return { ok: true, cadenaId: datos.cadenaId.trim(), inicio, finInclusivo, finExclusivo };
}

export function calcularDesdeIncidentesTiempoRecuperacion(
  incidentes: readonly IncidenteParaTiempoRecuperacion[],
): ResultadoCalculoKpi {
  return calcularTiempoRecuperacion(
    incidentes.map((incidente) => ({
      incidente: incidente.referencia,
      inicio: incidente.interrumpioEn,
      fin: incidente.recuperadoEn,
    })),
  );
}
