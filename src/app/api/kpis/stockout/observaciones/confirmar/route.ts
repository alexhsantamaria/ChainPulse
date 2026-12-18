// Ruta API -- confirma (recalcula server-side y persiste) una
// observacion Stockout, nivel 1 manual o nivel 2 pegado. Mismo patron que
// src/app/api/kpis/lead-time/observaciones/confirmar/route.ts.
//
// Recibe el MISMO payload que previsualizar -- nunca persiste el `valor`
// que el cliente vio en la previsualizacion sin volver a calcularlo:
// confirmarObservacionStockout() (persistir.ts) resuelve la zona de
// nuevo, revalida y recalcula desde cero antes de guardar.
//
// Solo ADMINISTRADOR (mismo criterio que el resto del catalogo).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
import { confirmarObservacionStockout } from "@/infra/kpis/stockout/persistir";
import type { EntradaDeclaracionStockout } from "@/infra/kpis/stockout/declarar";
import { MAX_TAMANO_BODY_STOCKOUT_BYTES } from "@/domain/limitesDeclaracionStockout";
import { leerCuerpoJsonLimitado } from "@/infra/http/leerCuerpoJsonLimitado";
import { registrarAuditoria } from "@/infra/auditoria/registrarAuditoria";

export const runtime = "nodejs";

function aEntrada(payload: unknown): EntradaDeclaracionStockout | null {
  if (typeof payload !== "object" || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.cadenaId !== "string" || !p.cadenaId) return null;
  if (typeof p.periodoInicio !== "string" || typeof p.periodoFin !== "string") return null;

  if (p.modo === "manual") {
    if (!("fila" in p)) return null;
    return { modo: "manual", cadenaId: p.cadenaId, periodoInicio: p.periodoInicio, periodoFin: p.periodoFin, fila: p.fila };
  }

  if (p.modo === "pegado") {
    if (!Array.isArray(p.filas)) return null;
    return { modo: "pegado", cadenaId: p.cadenaId, periodoInicio: p.periodoInicio, periodoFin: p.periodoFin, filas: p.filas };
  }

  return null;
}

export async function POST(request: Request) {
  const resultadoSesion = await requireAdmin();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const { sesion } = resultadoSesion;

  const cuerpo = await leerCuerpoJsonLimitado(request, MAX_TAMANO_BODY_STOCKOUT_BYTES);
  if (!cuerpo.ok) {
    if (cuerpo.motivo === "CUERPO_DEMASIADO_GRANDE") {
      return NextResponse.json({ ok: false, error: cuerpo.motivo, limiteBytes: MAX_TAMANO_BODY_STOCKOUT_BYTES }, { status: 413 });
    }
    return NextResponse.json({ ok: false, error: cuerpo.motivo }, { status: 400 });
  }

  const entrada = aEntrada(cuerpo.datos);
  if (!entrada) {
    return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  }

  const resultado = await confirmarObservacionStockout(entrada, { empresaId: sesion.empresaId });
  if (!resultado.ok) {
    const status =
      resultado.error === "CADENA_INEXISTENTE" ? 404 : resultado.error === "DEFINICION_KPI_NO_DISPONIBLE" ? 500 : 400;
    return NextResponse.json(resultado, { status });
  }

  // S8-05 -- auditoria transversal, extendida desde el ejemplo de OTIF.
  await registrarAuditoria({
    empresaId: sesion.empresaId,
    usuarioId: sesion.usuarioId,
    accion: "OBSERVACION_KPI_CONFIRMADA",
    entidadTipo: "ObservacionKpi",
    entidadId: resultado.observacionId,
    detalle: { kpi: "STOCKOUT" },
  });

  return NextResponse.json({
    ok: true,
    resultado: resultado.resultado,
    observacionId: resultado.observacionId,
    zonaHorariaEfectiva: resultado.zonaHorariaEfectiva,
  });
}
