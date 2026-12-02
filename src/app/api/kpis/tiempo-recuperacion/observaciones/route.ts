import { NextResponse } from "next/server";
import { requireSession } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const sesion = await requireSession();
  if ("respuesta" in sesion) return sesion.respuesta;
  const { searchParams } = new URL(request.url);
  const cadenaId = searchParams.get("cadenaId");
  if (!cadenaId) return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  const cliente = tenantClient(sesion.sesion.empresaId);
  const where = { cadenaId, definicionKpi: { codigo: "TIEMPO_RECUPERACION" } };
  const [observaciones, total] = await Promise.all([
    cliente.observacionKpi.findMany({ where, orderBy: { periodoInicio: "desc" }, take: 50 }),
    cliente.observacionKpi.count({ where }),
  ]);
  return NextResponse.json({ ok: true, observaciones, total });
}
