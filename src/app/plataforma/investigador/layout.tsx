// Layout — Incremento 6 (Investigacion), PR9: area de navegacion
// EXCLUSIVA del rol INVESTIGADOR (alcance #1/#9 de PR9). Unico punto de
// entrada de toda la subrama "/plataforma/investigador/**" -- Next.js
// App Router ejecuta el layout de un segmento ANTES que cualquier
// page.tsx anidada, asi que requireInvestigadorOrRedirect() (PR9,
// sessionPlataforma.ts) corre una sola vez aca y protege TODA la
// subrama; ninguna pagina nueva bajo este directorio puede "olvidarse"
// del guard por accidente (mismo criterio de "un unico lugar" que ya usan
// requireAdministradorPlataformaRuta()/OrRedirect()).
//
// ADMINISTRADOR_PLATAFORMA y CURADOR_METODOLOGICO NUNCA obtienen acceso
// implicito aca -- requireInvestigadorOrRedirect() los redirige a
// /plataforma/rf20/cuestionarios (su propia area), nunca renderiza nada
// de esta subrama para ellos. Un usuario tenant (sesion de
// src/infra/auth/session.ts, cookie distinta) nunca llega siquiera a
// evaluar este guard: no tiene la cookie de sesion de PLATAFORMA.
import Link from "next/link";
import { requireInvestigadorOrRedirect } from "@/infra/auth/sessionPlataforma";

// Fuerza renderizado dinamico en TODA la subrama "/plataforma/investigador/**".
// Corrige un fallo real de build en Vercel Preview (PR #70): sin esto, Next
// intenta prerenderizar estaticamente paginas anidadas (p.ej.
// datasets/page.tsx) que consultan Prisma/sesion en tiempo de solicitud, y
// el prerender falla con P1000 (no hay DATABASE_URL/sesion disponible en
// build time). Se declara aca, en el layout, porque Next.js App Router
// hereda "dynamic" del layout a TODAS las paginas anidadas del segmento --
// ninguna pagina nueva bajo este directorio puede "olvidarse" de declararlo
// por separado (mismo criterio de "un unico lugar" que el guard de rol de
// mas arriba).
export const dynamic = "force-dynamic";

export default async function LayoutInvestigador({ children }: { children: React.ReactNode }) {
  const sesion = await requireInvestigadorOrRedirect();

  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold">Espacio del investigador</h1>
          <p className="text-sm text-slate-500">
            Sesión: {sesion.usuarioId} · {sesion.rol}
          </p>
        </div>
        <nav aria-label="Navegación del investigador" className="flex gap-4 text-sm font-medium">
          <Link
            href="/plataforma/investigador/datasets"
            className="rounded px-2 py-1 text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Datasets publicados
          </Link>
          <Link
            href="/plataforma/investigador/solicitudes"
            className="rounded px-2 py-1 text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Mis solicitudes de exportación
          </Link>
          <Link
            href="/plataforma/investigador/preguntas-sugeridas"
            className="rounded px-2 py-1 text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Preguntas sugeridas
          </Link>
        </nav>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
    </div>
  );
}
