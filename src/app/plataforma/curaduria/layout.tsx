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
          <h1 className="text-2xl font-semibold">Curaduría de preguntas sugeridas</h1>
          <p className="text-sm text-slate-500">
            Sesión: {sesion.usuarioId} · {sesion.rol}
          </p>
        </div>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
    </div>
  );
}
