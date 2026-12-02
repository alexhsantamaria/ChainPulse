import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
import { previsualizarTiempoRecuperacion } from "@/infra/kpis/tiempoRecuperacion/persistir";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const sesion = await requireAdmin();
  if ("respuesta" in sesion) return sesion.respuesta;
  const cuerpo: unknown = await request.json().catch(() => null);
  const resultado = await previsualizarTiempoRecuperacion(cuerpo, sesion.sesion.empresaId);
  if (!resultado.ok) {
    return NextResponse.json(resultado, { status: resultado.error === "CADENA_INEXISTENTE" ? 404 : 400 });
  }
  return NextResponse.json(resultado);
}
