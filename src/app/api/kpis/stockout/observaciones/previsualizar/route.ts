// Ruta API -- previsualiza una observacion Stockout (nivel 1 manual o
// nivel 2 pegado), SIN persistir nada. Mismo patron que
// src/app/api/kpis/lead-time/observaciones/previsualizar/route.ts --
// CON UNA DIFERENCIA DELIBERADA: a diferencia de Lead time/OTIF, esta
// ruta SI resuelve cadenaId contra la base (via
// previsualizarObservacionStockoutConZona(), persistir.ts) porque la
// previsualizacion de Stockout necesita la zona horaria efectiva de la
// cadena para calcular el dia calendario de cada fila -- ver el
// comentario de cabecera de persistir.ts para el razonamiento completo.
//
// Solo ADMINISTRADOR (mismo criterio que el resto del catalogo).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
import { previsualizarObservacionStockoutConZona } from "@/infra/kpis/stockout/persistir";
import type { EntradaDeclaracionStockout } from "@/infra/kpis/stockout/declarar";
import { MAX_TAMANO_BODY_STOCKOUT_BYTES } from "@/domain/limitesDeclaracionStockout";
import { leerCuerpoJsonLimitado } from "@/infra/http/leerCuerpoJsonLimitado";

export const runtime = "nodejs";

function aEntrada(payload: unknown): EntradaDeclaracionStockout | null {
  if (typeof payload !== "object" || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.cadenaId !== "string" || !p.cadenaId) return null;
  if (typeof p.periodoInicio !== "string" || typeof p.periodoFin !== "string") return null;

  if (p.modo === "manual") {
    // `fila` queda sin validar aca -- construirFilaStockout() (declarar.ts)
    // es el UNICO lugar que valida su forma real, elemento por elemento
    // (mismo criterio que `filas` del modo pegado, ver mas abajo).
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

  const resultado = await previsualizarObservacionStockoutConZona(entrada, { empresaId: sesion.empresaId });
  if (!resultado.ok) {
    const status =
      resultado.error === "CADENA_INEXISTENTE" ? 404 : resultado.error === "DEFINICION_KPI_NO_DISPONIBLE" ? 500 : 400;
    return NextResponse.json(resultado, { status });
  }

  return NextResponse.json({
    ok: true,
    resultado: resultado.resultado,
    filasInterpretadas: resultado.filasInterpretadas,
    zonaHorariaEfectiva: resultado.zonaHorariaEfectiva,
  });
}
