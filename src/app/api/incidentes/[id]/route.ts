import { NextResponse } from "next/server";
import { requireAdmin } from "@/infra/auth/session";
import { actualizarIncidenteOperativo } from "@/infra/incidentes/servicio";

export const runtime = "nodejs";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const resultadoSesion = await requireAdmin();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const { id } = await params;
  const cuerpo: unknown = await request.json().catch(() => null);
  if (!cuerpo) return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });

  try {
    const resultado = await actualizarIncidenteOperativo(resultadoSesion.sesion.empresaId, id, cuerpo);
    if (!resultado.ok) {
      const status = resultado.error === "INCIDENTE_INEXISTENTE" ? 404 : resultado.error === "CADENA_INMUTABLE" ? 409 : 400;
      return NextResponse.json(resultado, { status });
    }
    return NextResponse.json(resultado);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ ok: false, error: "REFERENCIA_DUPLICADA" }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
