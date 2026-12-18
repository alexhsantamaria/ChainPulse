// Ruta API -- RF24 (derechos ARCO / Ley 29733), PR-D: canal
// SOLICITUD_SOPORTE. Un ADMINISTRADOR autenticado resuelve una
// SolicitudDerechos ya existente (creada por el visitante via
// /api/public/derechos/solicitar, pero nunca confirmada por correo --
// ej. el correo rebota, o el visitante prefiere llamar a soporte) sin
// token, confiando en que ya verifico la identidad del solicitante por
// un medio fuera de banda (chainpulse/diseno-v5-final-consolidado-
// paquete-rf24-derechos-retiro-2026-10-21.md Seccion 14).
//
// middleware.ts NO cubre /api/admin/... (su matcher es
// ["/activar-mfa","/dashboard/:path*","/plataforma/:path*"]) -- esta
// ruta depende ENTERAMENTE de su propia verificacion, nunca de herencia
// del middleware. requireAdminConMfa() hace las tres comprobaciones
// explicitas que el diseno exige (sesion + rol ADMINISTRADOR + MFA),
// como una unidad reutilizable -- ver src/infra/auth/session.ts.
//
// Gate adicional, independiente de la autenticacion: canalSoporteHabilitado()
// (src/config/rf24.ts) -- deshabilitado por defecto hasta que exista, por
// escrito y aprobado por Alex, el procedimiento operativo de verificacion
// de identidad (fuera del alcance de este codigo).
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { prisma } from "@/infra/prisma/client";
import { requireAdminConMfa } from "@/infra/auth/session";
import { canalSoporteHabilitado } from "@/config/rf24";
import { logError } from "@/infra/log";
import { procesarManualSchema } from "./schema";

export async function POST(request: Request) {
  const resultado = await requireAdminConMfa();
  if ("respuesta" in resultado) return resultado.respuesta;
  const { sesion } = resultado;

  if (!canalSoporteHabilitado()) {
    return NextResponse.json({ ok: false, error: "CANAL_SOPORTE_DESHABILITADO" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = procesarManualSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  }

  try {
    const filas = await prisma.$queryRaw<{ procesada: boolean }[]>`
      SELECT * FROM resolver_solicitud_por_soporte(${parsed.data.solicitudId}, ${sesion.usuarioId})
    `;
    const procesada = filas[0]?.procesada ?? false;
    return NextResponse.json({ ok: true, procesada });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/admin/derechos/procesar-manual POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
