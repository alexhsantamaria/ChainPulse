// Layout — P1 (flujo seguro de PreguntaSugerida): area de navegacion
// EXCLUSIVA del rol CURADOR_METODOLOGICO. Mismo patron EXACTO que
// investigador/layout.tsx: requireCuradorMetodologicoOrRedirect() corre
// una sola vez aca (Next.js App Router ejecuta el layout de un segmento
// ANTES que cualquier page.tsx anidada) y protege TODA la subrama
// "/plataforma/curaduria/**" -- ninguna pagina nueva bajo este
// directorio puede "olvidarse" del guard por accidente.
//
// INVESTIGADOR y ADMINISTRADOR_PLATAFORMA NUNCA obtienen acceso
// implicito aca -- requireCuradorMetodologicoOrRedirect() los redirige a
// /plataforma/rf20/cuestionarios (su propia area), nunca renderiza nada
// de esta subrama para ellos.
//
// I6-24/I6-25 (capa 5) -- agrega el <nav> con el segundo subarea
// (citas-cualitativas), que hasta ahora no existia (el layout solo tenia
// un area, preguntas-sugeridas, asi que no habia necesidad de navegacion
// interna). Mismo patron de <nav> que investigador/layout.tsx.
import Link from "next/link";
import { requireCuradorMetodologicoOrRedirect } from "@/infra/auth/sessionPlataforma";

// Mismo motivo EXACTO que investigador/layout.tsx: sin esto, Next
// intenta prerenderizar estaticamente paginas anidadas que consultan
// Prisma/sesion en tiempo de solicitud, y el prerender falla con P1000
// en build time (no hay DATABASE_URL/sesion disponible). Se declara aca,
// en el layout, porque Next.js App Router hereda "dynamic" del layout a
// TODAS las paginas anidadas del segmento.
export const dynamic = "force-dynamic";

export default async function LayoutCuraduria({ children }: { children: React.ReactNode }) {
  const sesion = await requireCuradorMetodologicoOrRedirect();

  return (
    <div className="mx-auto flex min-h-screen max-w-4xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold">Curaduría</h1>
          <p className="text-sm text-slate-500">
            Sesión: {sesion.usuarioId} · {sesion.rol}
          </p>
        </div>
        <nav aria-label="Navegación de curaduría" className="flex gap-4 text-sm font-medium">
          <Link
            href="/plataforma/curaduria/preguntas-sugeridas"
            className="rounded px-2 py-1 text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Preguntas sugeridas
          </Link>
          <Link
            href="/plataforma/curaduria/citas-cualitativas"
            className="rounded px-2 py-1 text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Citas cualitativas
          </Link>
        </nav>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
    </div>
  );
}
