import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
import { registrarAuditoria } from "@/infra/auditoria/registrarAuditoria";
import { confirmarTiempoRecuperacion } from "@/infra/kpis/tiempoRecuperacion/persistir";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const sesion = await requireAdmin();
  if ("respuesta" in sesion) return sesion.respuesta;
  const cuerpo: unknown = await request.json().catch(() => null);
  const resultado = await confirmarTiempoRecuperacion(cuerpo, sesion.sesion.empresaId);
  if (!resultado.ok) {
    const status =
      resultado.error === "CADENA_INEXISTENTE" ? 404 : resultado.error === "DEFINICION_KPI_NO_DISPONIBLE" ? 500 : 400;
    return NextResponse.json(resultado, { status });
  }

  // S8-05 -- auditoria transversal, extendida desde el ejemplo de OTIF.
  // observacionId es opcional en el tipo de retorno (aunque persistir.ts
  // siempre lo completa hoy) -- guard explicito en vez de "!" para no
  // mentirle al compilador sobre esa nulabilidad.
  if (resultado.observacionId) await registrarAuditoria({
    empresaId: sesion.sesion.empresaId,
    usuarioId: sesion.sesion.usuarioId,
    accion: "OBSERVACION_KPI_CONFIRMADA",
    entidadTipo: "ObservacionKpi",
    entidadId: resultado.observacionId,
    detalle: { kpi: "TIEMPO_RECUPERACION" },
  });

  return NextResponse.json(resultado);
}
