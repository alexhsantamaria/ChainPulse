import { EstadoDato } from "@prisma/client";
import { prisma } from "@/infra/prisma/client";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { logError } from "@/infra/log";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";
import { calcularDesdeIncidentesTiempoDecision, parsearPeriodoTiempoDecision } from "./declarar";

export type ResultadoTiempoDecision =
  | { ok: true; resultado: ResultadoCalculoKpi; incidentesConsiderados: number; observacionId?: string }
  | { ok: false; error: "DATOS_INVALIDOS" | "CADENA_INEXISTENTE" | "DEFINICION_KPI_NO_DISPONIBLE" };

async function resolver(entrada: unknown, empresaId: string) {
  const periodo = parsearPeriodoTiempoDecision(entrada);
  if (!periodo.ok) return periodo;
  const cliente = tenantClient(empresaId);
  const cadena = await cliente.cadena.findUnique({ where: { id: periodo.cadenaId }, select: { id: true } });
  if (!cadena) return { ok: false as const, error: "CADENA_INEXISTENTE" as const };
  const incidentes = await cliente.incidenteOperativo.findMany({
    where: {
      cadenaId: periodo.cadenaId,
      detectadoEn: { gte: periodo.inicio, lt: periodo.finExclusivo },
    },
    select: { referencia: true, detectadoEn: true, decididoEn: true },
    orderBy: [{ detectadoEn: "asc" }, { id: "asc" }],
  });
  const incidentesConDeteccion = incidentes.filter(
    (incidente): incidente is typeof incidente & { detectadoEn: Date } => incidente.detectadoEn !== null,
  );
  return {
    ok: true as const,
    periodo,
    cliente,
    incidentes: incidentesConDeteccion,
    resultado: calcularDesdeIncidentesTiempoDecision(incidentesConDeteccion),
  };
}

export async function previsualizarTiempoDecision(entrada: unknown, empresaId: string): Promise<ResultadoTiempoDecision> {
  const contexto = await resolver(entrada, empresaId);
  if (!contexto.ok) return contexto;
  return { ok: true, resultado: contexto.resultado, incidentesConsiderados: contexto.incidentes.length };
}

export async function confirmarTiempoDecision(entrada: unknown, empresaId: string): Promise<ResultadoTiempoDecision> {
  const contexto = await resolver(entrada, empresaId);
  if (!contexto.ok) return contexto;
  const definicion = await prisma.definicionKpi.findFirst({
    where: { codigo: "TIEMPO_DECISION", estado: "PUBLICADA" },
    orderBy: { numero: "desc" },
  });
  if (!definicion) {
    logError("infra/kpis/tiempoDecision/persistir", new Error("Definicion TIEMPO_DECISION no publicada"));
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
