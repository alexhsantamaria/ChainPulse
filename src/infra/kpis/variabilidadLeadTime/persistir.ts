// Infraestructura -- orquestacion de
// confirmarObservacionVariabilidadLeadTime(): toca Prisma (tenantClient +
// prisma base), a diferencia de declarar.ts (puro). Mismo patron y mismo
// motivo de separacion que infra/kpis/leadTime/persistir.ts.
import { EstadoDato } from "@prisma/client";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import {
  previsualizarObservacionVariabilidadLeadTime,
  parsearFechaCalendarioEstricta,
  type EntradaDeclaracionVariabilidadLeadTime,
  type FalloValidacionVariabilidadLeadTime,
} from "./declarar";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";

export interface ContextoConfirmarVariabilidadLeadTime {
  empresaId: string;
}

export type ResultadoConfirmarVariabilidadLeadTime =
  | { ok: true; resultado: ResultadoCalculoKpi; observacionId: string }
  | ({ ok: false } & FalloValidacionVariabilidadLeadTime)
  | { ok: false; error: "CADENA_INEXISTENTE" }
  | { ok: false; error: "DEFINICION_KPI_NO_DISPONIBLE" };

/**
 * Recalcula server-side (nunca confia en un `valor` enviado por el
 * cliente) y hace upsert de la ObservacionKpi por la clave unica ya
 * existente en el schema -- mismo RF-K2 de idempotencia que
 * Lead time/OTIF.
 */
export async function confirmarObservacionVariabilidadLeadTime(
  entrada: EntradaDeclaracionVariabilidadLeadTime,
  contexto: ContextoConfirmarVariabilidadLeadTime,
): Promise<ResultadoConfirmarVariabilidadLeadTime> {
  const validacion = previsualizarObservacionVariabilidadLeadTime(entrada);
  if (!validacion.ok) {
    return validacion;
  }

  const cliente = tenantClient(contexto.empresaId);

  const cadena = await cliente.cadena.findUnique({ where: { id: entrada.cadenaId } });
  if (!cadena) {
    return { ok: false, error: "CADENA_INEXISTENTE" };
  }

  const definicionKpi = await prisma.definicionKpi.findFirst({
    where: { codigo: "VARIABILIDAD_LEAD_TIME", estado: "PUBLICADA" },
    orderBy: { numero: "desc" },
  });
  if (!definicionKpi) {
    logError(
      "infra/kpis/variabilidadLeadTime/persistir",
      new Error("DefinicionKpi VARIABILIDAD_LEAD_TIME no encontrada o no publicada"),
    );
    return { ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" };
  }

  const fuente = entrada.modo === "manual" ? "manual" : "pegado";
  const periodoInicio = parsearFechaCalendarioEstricta(entrada.periodoInicio);
  const periodoFin = parsearFechaCalendarioEstricta(entrada.periodoFin);
  if (!periodoInicio || !periodoFin) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const { resultado } = validacion;

  const datosObservacion = {
    valor: resultado.valor,
    numerador: resultado.numerador,
    denominador: resultado.denominador,
    estado: EstadoDato.DECLARADO,
    ruleVersion: resultado.ruleVersion,
  };

  const observacion = await cliente.observacionKpi.upsert({
    where: {
      cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: {
        cadenaId: entrada.cadenaId,
        definicionKpiId: definicionKpi.id,
        periodoInicio,
        periodoFin,
        fuente,
      },
    },
    create: {
      empresaId: contexto.empresaId,
      cadenaId: entrada.cadenaId,
      definicionKpiId: definicionKpi.id,
      periodoInicio,
      periodoFin,
      fuente,
      ...datosObservacion,
    },
    update: datosObservacion,
  });

  return { ok: true, resultado, observacionId: observacion.id };
}
