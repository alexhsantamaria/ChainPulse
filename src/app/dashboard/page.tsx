// Pagina — panel principal del administrador (RF9, version inicial).
//
// Esta primera version es solo el hub de RF2/RF3 (declarar eslabones y
// conexiones) -- los cuatro valores por conexion, el eslabon mas debil y
// el indice de integracion (RF9 completo) llegan cuando exista al menos
// un ciclo de pulso cerrado (RF5-RF7, proximo paso segun README).
import Link from "next/link";
import { requireSessionOrRedirect } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import CerrarSesionBoton from "./CerrarSesionBoton";

export default async function DashboardPage() {
  // Mecanismo de revocacion de sesiones (Alex, 2026-10-03,
  // diagnostico-eliminacion-cuenta-prueba.md Seccion 8): requireSessionOrRedirect()
  // reemplaza el auth() + chequeo manual de antes -- misma redireccion a
  // /login, ahora con la verificacion de sesion vigente incluida.
  const sesion = await requireSessionOrRedirect();

  const client = tenantClient(sesion.empresaId);
  const [totalEslabones, totalConexiones, conexionesCompletas] = await Promise.all([
    client.eslabon.count(),
    client.conexion.count(),
    client.conexion.count({ where: { completa: true } }),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-4 py-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Panel de {sesion.nombre}</h1>
          <p className="text-sm text-slate-500">{sesion.email}</p>
        </div>
        <CerrarSesionBoton />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/dashboard/eslabones"
          className="rounded border border-slate-200 p-4 hover:border-slate-400"
        >
          <p className="text-sm text-slate-500">Eslabones declarados</p>
          <p className="text-3xl font-semibold">{totalEslabones}</p>
          <p className="mt-2 text-sm text-slate-600">Ver / declarar eslabones →</p>
        </Link>
        <Link
          href="/dashboard/conexiones"
          className="rounded border border-slate-200 p-4 hover:border-slate-400"
        >
          <p className="text-sm text-slate-500">Conexiones declaradas</p>
          <p className="text-3xl font-semibold">
            {conexionesCompletas} / {totalConexiones}{" "}
            <span className="text-base font-normal text-slate-500">completas</span>
          </p>
          <p className="mt-2 text-sm text-slate-600">Ver / declarar conexiones →</p>
        </Link>
        <Link
          href="/dashboard/ciclos"
          className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
        >
          <p className="text-sm text-slate-500">Ciclos de pulso</p>
          <p className="mt-2 text-sm text-slate-600">
            Abrir un ciclo, responder el cuestionario o ver los resultados calculados →
          </p>
        </Link>
        <Link
          href="/dashboard/cadenas"
          className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
        >
          <p className="text-sm text-slate-500">Cadenas (mapa)</p>
          <p className="mt-2 text-sm text-slate-600">
            Declarar una cadena y ver su mapa de nodos y conexiones →
          </p>
        </Link>
        <Link
          href="/dashboard/consultas"
          className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
        >
          <p className="text-sm text-slate-500">Consultas</p>
          <p className="mt-2 text-sm text-slate-600">
            Elegí una de las 6 preguntas del catálogo y obtené una respuesta determinista sobre tus datos →
          </p>
        </Link>
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/metricas"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Métricas</p>
            <p className="mt-2 text-sm text-slate-600">
              Duración del cuestionario y recomendaciones ejecutadas (RNF9) →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/cobertura"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Cobertura (importación CSV)</p>
            <p className="mt-2 text-sm text-slate-600">
              Importar datos de Cobertura desde un archivo CSV y ver el historial de importaciones →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/otif"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar OTIF (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones OTIF (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/fill-rate"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Fill Rate (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Fill Rate (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/otif-proveedor"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar OTIF Proveedor (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de OTIF por proveedor (manual o pegado, con varios proveedores en la misma
              tabla) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/stockout"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Stockout (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Stockout (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/lead-time"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Lead time (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Lead time (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/variabilidad-lead-time"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Variabilidad de lead time (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Variabilidad de lead time (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/tiempo-deteccion"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Tiempo de detección (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Tiempo de detección (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/tiempo-decision"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Tiempo de decisión (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Tiempo de decisión (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
        {sesion.rol === "ADMINISTRADOR" && (
          <Link
            href="/dashboard/kpis/tiempo-recuperacion"
            className="rounded border border-slate-200 p-4 hover:border-slate-400 sm:col-span-2"
          >
            <p className="text-sm text-slate-500">Declarar Tiempo de recuperación (piloto)</p>
            <p className="mt-2 text-sm text-slate-600">
              Declarar observaciones de Tiempo de recuperación (manual o pegado) y ver el historial declarado →
            </p>
          </Link>
        )}
      </div>

      {totalEslabones === 0 && (
        <p className="text-sm text-slate-500">
          Todavía no declaraste ningún eslabón. Empezá por{" "}
          <Link href="/dashboard/eslabones" className="underline">
            declarar los eslabones
          </Link>{" "}
          de tu cadena antes de conectar dependencias entre ellos.
        </p>
      )}
    </main>
  );
}
