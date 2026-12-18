// Ruta API -- GET del catalogo de DefinicionKpi publicadas (S11-10 de la
// matriz v12, `GET /api/kpis/definitions`). Catalogo global (sin
// tenant), igual que GET /api/consultas/catalogo -- requireSession()
// (cualquier rol con sesion valida): es lectura de metadata pura, nunca
// toca datos de una cadena ni distingue rol.
import { NextResponse } from "next/server";
import { requireSession } from "@/infra/auth/session";
import { listarDefinicionesKpiPublicadas } from "@/infra/kpis/definiciones";

export const runtime = "nodejs";

export async function GET() {
  const resultadoSesion = await requireSession();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;

  const definiciones = await listarDefinicionesKpiPublicadas();

  return NextResponse.json({ ok: true, definiciones });
}
