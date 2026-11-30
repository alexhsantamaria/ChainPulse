import { NextResponse } from "next/server";
import { requireAdmin, requireSession } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { crearIncidenteOperativo } from "@/infra/incidentes/servicio";

export const runtime = "nodejs";

const LIMITE_PREDETERMINADO = 50;
const LIMITE_MAXIMO = 200;

function enteroAcotado(valor: string | null, predeterminado: number, maximo: number): number | null {
  if (valor === null) return predeterminado;
  if (!/^\d+$/.test(valor)) return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero >= 1 && numero <= maximo ? numero : null;
}

export async function GET(request: Request) {
  const resultadoSesion = await requireSession();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const { searchParams } = new URL(request.url);
  const cadenaId = searchParams.get("cadenaId");
  if (!cadenaId) return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  const limite = enteroAcotado(searchParams.get("limit"), LIMITE_PREDETERMINADO, LIMITE_MAXIMO);
  const pagina = enteroAcotado(searchParams.get("page"), 1, 1_000_000);
  if (limite === null || pagina === null) {
    return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  }

  const cliente = tenantClient(resultadoSesion.sesion.empresaId);
  const where = { cadenaId };
  const [incidentes, total] = await Promise.all([
    cliente.incidenteOperativo.findMany({
      where,
      orderBy: [{ ocurrioEn: "desc" }, { id: "desc" }],
      skip: (pagina - 1) * limite,
      take: limite,
    }),
    cliente.incidenteOperativo.count({ where }),
  ]);
  return NextResponse.json({ ok: true, incidentes, paginacion: { page: pagina, limit: limite, total } });
}

export async function POST(request: Request) {
  const resultadoSesion = await requireAdmin();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const cuerpo: unknown = await request.json().catch(() => null);
  if (!cuerpo) return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });

  try {
    const resultado = await crearIncidenteOperativo(resultadoSesion.sesion.empresaId, cuerpo);
    if (!resultado.ok) {
      return NextResponse.json(resultado, { status: resultado.error === "CADENA_INEXISTENTE" ? 404 : 400 });
    }
    return NextResponse.json(resultado, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ ok: false, error: "REFERENCIA_DUPLICADA" }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
