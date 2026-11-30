import { calcularTiempoDeteccion } from "@/engine/kpis/tiempoDeteccion";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";

export interface EntradaPeriodoTiempoDeteccion {
  cadenaId: string;
  periodoInicio: string;
  periodoFin: string;
}

export interface IncidenteParaTiempoDeteccion {
  referencia: string;
  ocurrioEn: Date;
  detectadoEn: Date | null;
}

export type FalloTiempoDeteccion = { ok: false; error: "DATOS_INVALIDOS" };

function fechaCalendarioUtc(valor: string): Date | null {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!coincidencia) return null;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    return null;
  }
  return fecha;
}

export function parsearPeriodoTiempoDeteccion(
  entrada: unknown,
): { ok: true; cadenaId: string; inicio: Date; finInclusivo: Date; finExclusivo: Date } | FalloTiempoDeteccion {
  if (typeof entrada !== "object" || entrada === null || Array.isArray(entrada)) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const datos = entrada as Record<string, unknown>;
  if (
    typeof datos.cadenaId !== "string" ||
    !datos.cadenaId.trim() ||
    typeof datos.periodoInicio !== "string" ||
    typeof datos.periodoFin !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(datos.periodoInicio) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(datos.periodoFin)
  ) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const inicio = fechaCalendarioUtc(datos.periodoInicio);
  const finInclusivo = fechaCalendarioUtc(datos.periodoFin);
  if (!inicio || !finInclusivo || inicio > finInclusivo) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const finExclusivo = new Date(finInclusivo.getTime() + 86_400_000);
  if (!Number.isFinite(finExclusivo.getTime())) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  return { ok: true, cadenaId: datos.cadenaId.trim(), inicio, finInclusivo, finExclusivo };
}

export function calcularDesdeIncidentesTiempoDeteccion(
  incidentes: readonly IncidenteParaTiempoDeteccion[],
): ResultadoCalculoKpi {
  return calcularTiempoDeteccion(
    incidentes.map((incidente) => ({
      incidente: incidente.referencia,
      inicio: incidente.ocurrioEn,
      fin: incidente.detectadoEn,
    })),
  );
}
