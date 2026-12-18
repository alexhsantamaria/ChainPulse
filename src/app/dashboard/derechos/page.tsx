// Pagina -- RF24 (derechos ARCO / Ley 29733), PR-D: UI admin minima
// para el canal SOLICITUD_SOPORTE (chainpulse/diseno-v5-final-
// consolidado-paquete-rf24-derechos-retiro-2026-10-21.md Seccion 14).
//
// Convencion del proyecto: paginas solo-admin viven bajo
// src/app/dashboard/... (no un arbol /admin/ separado, pese a que el
// borrador de diseno v3/v4 sugeria src/app/admin/derechos/...) -- asi
// esta pagina queda cubierta gratis por el matcher de middleware.ts
// (["/activar-mfa","/dashboard/:path*","/plataforma/:path*"]), que ya
// redirige a /activar-mfa a un ADMINISTRADOR sin MFA. Por eso aqui
// basta requireAdminOrRedirect() (sesion + rol), sin un helper de pagina
// consciente de MFA: la ruta API detras (/api/admin/derechos/procesar-
// manual) SI hace su propia comprobacion completa (requireAdminConMfa())
// porque /api/admin/... no esta cubierto por ese matcher.
//
// IMPORTANTE -- cliente de Prisma: SolicitudDerechos (y
// EvaluacionExpresV2, de la que depende) NO es tenant-scoped -- no
// tiene columna empresaId, a diferencia de la mayoria de los modelos de
// este proyecto. Por diseno (Seccion 10/11), cualquier ADMINISTRADOR de
// cualquier empresa puede resolver cualquier solicitud pendiente del
// embudo publico de evaluacion express -- ese alcance cross-tenant es
// una decision explicita del diseno v4/v5 (la autoridad es el rol
// ADMINISTRADOR, sin acotar por empresa), no un descuido de esta pagina.
// Por eso se usa el cliente base `prisma`, nunca tenantClient(): usar
// tenantClient() aqui filtraria (en silencio, via RLS) las solicitudes
// de todas las empresas salvo la del administrador que mira la pagina.
import Link from "next/link";
import { requireAdminOrRedirect } from "@/infra/auth/session";
import { prisma } from "@/infra/prisma/client";
import { canalSoporteHabilitado } from "@/config/rf24";
import SolicitudesDerechosTable from "./SolicitudesDerechosTable";

export default async function DerechosPage() {
  await requireAdminOrRedirect();

  const solicitudes = await prisma.solicitudDerechos.findMany({
    where: { estado: "PENDIENTE" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      evaluacionExpresV2Id: true,
      tipo: true,
      alcanceRetiro: true,
      createdAt: true,
      expiraEn: true,
    },
  });

  const solicitudesSerializables = solicitudes.map((solicitud) => ({
    ...solicitud,
    createdAt: solicitud.createdAt.toISOString(),
    expiraEn: solicitud.expiraEn.toISOString(),
  }));

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href="/dashboard" className="text-sm underline">
          ← Volver al panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Solicitudes de derechos (RF24)</h1>
        <p className="text-sm text-slate-600">
          Canal SOLICITUD_SOPORTE: resolución manual de solicitudes de retiro de
          consentimiento o eliminación de contacto que un visitante no pudo confirmar por
          correo. Requiere haber verificado la identidad del solicitante por un medio fuera
          de banda antes de resolver.
        </p>
      </div>
      {!canalSoporteHabilitado() ? (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          El canal de soporte está deshabilitado (no hay, por escrito y aprobado, un
          procedimiento operativo de verificación de identidad). Las resoluciones abajo
          fallarán con 403 hasta que se habilite.
        </p>
      ) : null}
      <SolicitudesDerechosTable
        solicitudes={solicitudesSerializables}
        canalHabilitado={canalSoporteHabilitado()}
      />
    </main>
  );
}
