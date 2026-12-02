import { EstadoDato } from "@prisma/client";
import { prisma } from "@/infra/prisma/client";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { logError } from "@/infra/log";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";
import { calcularDesdeIncidentesTiempoRecuperacion, parsearPeriodoTiempoRecuperacion } from "./declarar";

export type ResultadoTiempoRecuperacion =
  | { ok: true; resultado: ResultadoCalculoKpi; incidentesConsiderados: number; observacionId?: string }
  | { ok: false; error: "DATOS_INVALIDOS" | "CADENA_INEXISTENTE" | "DEFINICION_KPI_NO_DISPONIBLE" };

async function resolver(entrada: unknown, empresaId: string) {
  const periodo = parsearPeriodoTiempoRecuperacion(entrada);
  if (!periodo.ok) return periodo;
  const cliente = tenantClient(empresaId);
  const cadena = await cliente.cadena.findUnique({ where: { id: periodo.cadenaId }, select: { id: true } });
  if (!cadena) return { ok: false as const, error: "CADENA_INEXISTENTE" as const };
  const incidentes = await cliente.incidenteOperativo.findMany({
    where: {
      cadenaId: periodo.cadenaId,
      interrumpioEn: { gte: periodo.inicio, lt: periodo.finExclusivo },
    },
    select: { referencia: true, interrumpioEn: true, recuperadoEn: true },
    orderBy: [{ interrumpioEn: "asc" }, { id: "asc" }],
  });
  const incidentesConInterrupcion = incidentes.filter(
    (incidente): incidente is typeof incidente & { interrumpioEn: Date } => incidente.interrumpioEn !== null,
  );
  return {
    ok: true as const,
    periodo,
    cliente,
    incidentes: incidentesConInterrupcion,
    resultado: calcularDesdeIncidentesTiempoRecuperacion(incidentesConInterrupcion),
  };
}

export async function previsualizarTiempoRecuperacion(
  entrada: unknown,
  empresaId: string,
): Promise<ResultadoTiempoRecuperacion> {
  const contexto = await resolver(entrada, empresaId);
  if (!contexto.ok) return contexto;
  return { ok: true, resultado: contexto.resultado, incidentesConsiderados: contexto.incidentes.length };
}

export async function confirmarTiempoRecuperacion(
  entrada: unknown,
  empresaId: string,
): Promise<ResultadoTiempoRecuperacion> {
  const contexto = await resolver(entrada, empresaId);
  if (!contexto.ok) return contexto;
  const definicion = await prisma.definicionKpi.findFirst({
    where: { codigo: "TIEMPO_RECUPERACION", estado: "PUBLICADA" },
    orderBy: { numero: "desc" },
  });
  if (!definicion) {
    logError("infra/kpis/tiempoRecuperacion/persistir", new Error("Definicion TIEMPO_RECUPERACION no publicada"));
    return { ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" };
  }
  const datos = {
    valor: contexto.resultado.valor,
    numerador: contexto.resultado.numerador,
    denominador: contexto.resultado.denominador,
    estado: EstadoDato.DECLARADO,
    ruleVersion: contexto.resultado.ruleVersion,
  };
  const observacion = await contexto.cliente.observacionKpi.upsert({
    where: {
      cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: {
        cadenaId: contexto.periodo.cadenaId,
        definicionKpiId: definicion.id,
        periodoInicio: contexto.periodo.inicio,
        periodoFin: contexto.periodo.finInclusivo,
        fuente: "incidentes",
      },
    },
    create: {
      empresaId,
      cadenaId: contexto.periodo.cadenaId,
      definicionKpiId: definicion.id,
      periodoInicio: contexto.periodo.inicio,
      periodoFin: contexto.periodo.finInclusivo,
      fuente: "incidentes",
      ...datos,
    },
    update: datos,
  });
  return {
    ok: true,
    resultado: contexto.resultado,
    incidentesConsiderados: contexto.incidentes.length,
    observacionId: observacion.id,
  };
}
