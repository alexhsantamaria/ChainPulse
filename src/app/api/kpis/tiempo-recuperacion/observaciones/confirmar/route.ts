import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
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
  return NextResponse.json(resultado);
}
