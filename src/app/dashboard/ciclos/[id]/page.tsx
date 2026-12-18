// Pagina — resultados de un ciclo cerrado: salud, criticidad, riesgo y
// dependencia (los 4 valores de RF9) por conexion, eslabones mas debiles,
// indice de integracion, recomendacion (RF8) y tendencia de salud de
// ciclos anteriores por conexion (RF9). El administrador puede marcar una
// recomendacion como ejecutada (RNF9); el boton solo se muestra a
// ADMINISTRADOR.
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSessionOrRedirect } from "@/infra/auth/session";
import { obtenerResultadosCiclo } from "@/infra/ciclos/resultados";
import MarcarEjecutadaBoton from "./MarcarEjecutadaBoton";
import FechaLocal from "../../_compartido/FechaLocal";

export default async function ResultadosCicloPage({ params }: { params: Promise<{ id: string }> }) {
  // Mecanismo de revocacion de sesiones (Alex, 2026-10-03,
  // diagnostico-eliminacion-cuenta-prueba.md Seccion 8): requireSessionOrRedirect()
  // reemplaza el auth() + chequeo manual de antes -- misma redireccion a
  // /login, ahora con la verificacion de sesion vigente incluida.
  const sesion = await requireSessionOrRedirect();

  const { id } = await params;
  const datos = await obtenerResultadosCiclo(sesion.empresaId, id);
  if (!datos) {
    notFound();
  }

  const idsDebiles = new Set(datos.resultadoCiclo?.eslabonesMasDebilesIds ?? []);
  const esAdmin = sesion.rol === "ADMINISTRADOR";

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href="/dashboard/ciclos" className="text-sm text-slate-500 underline">
          ← Volver a ciclos
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Resultados del ciclo</h1>
        <p className="text-sm text-slate-600">
          {datos.ciclo.cerradoEn ? (
            <>
              {/* S10-09 -- cerradoEn es un instante real (new Date() al
                  cerrar el ciclo, ver infra/ciclos/cerrarCiclo.ts), no un
                  periodo calendario: FechaLocal (Componente de Cliente)
                  lo traduce a la zona del navegador de quien mira, en vez
                  de a la zona del servidor. */}
              Cerrado el <FechaLocal valor={datos.ciclo.cerradoEn} locale="es-AR" />.
            </>
          ) : (
            "Este ciclo todavía está abierto."
          )}
          {datos.ciclo.coberturaRespuesta != null &&
            ` Cobertura: ${datos.ciclo.coberturaRespuesta.toFixed(0)}%.`}
        </p>
      </div>

      {datos.resultadoCiclo && (
        <div className="rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-500">Índice de integración</p>
          <p className="text-3xl font-semibold">{datos.resultadoCiclo.indiceIntegracion.toFixed(0)}</p>
          {datos.ciclo.coberturaRespuesta === 0 && (
            <p className="mt-2 text-xs text-amber-700">
              Este valor es 0 porque el ciclo se cerró sin respuestas válidas; no representa un diagnóstico negativo de la cadena.
            </p>
          )}
        </div>
      )}

      {datos.resultadosConexion.length > 0 ? (
        <ul className="flex flex-col divide-y divide-slate-200 rounded border border-slate-200">
          {datos.resultadosConexion.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">
                  {r.origenNombre} → {r.destinoNombre}
                </p>
                {idsDebiles.has(r.conexionId) && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                    eslabón más débil
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Salud: {r.salud.toFixed(0)} · Criticidad: {r.criticidad.toFixed(0)} · Riesgo:{" "}
                {r.riesgo.toFixed(0)} · Dependencia: {r.gradoDependenciaSnapshot}
              </p>
              {r.tendenciaSalud.length > 1 && (
                <p className="text-xs text-slate-600">
                  Tendencia de salud: {r.tendenciaSalud.map((v) => v.toFixed(0)).join(" → ")}
                </p>
              )}
              {r.recomendacion && (
                <div className="flex flex-col gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2">
                  <p className="text-xs font-medium text-amber-800">
                    Recomendación · prioridad {r.recomendacion.prioridad.toLowerCase()}
                  </p>
                  <p className="text-xs text-amber-900">{r.recomendacion.texto}</p>
                  {esAdmin && (
                    <MarcarEjecutadaBoton
                      cicloId={id}
                      conexionId={r.conexionId}
                      yaEjecutada={r.recomendacionEjecutadaEn}
                    />
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">Ninguna conexión tuvo respuestas válidas en este ciclo.</p>
      )}
    </main>
  );
}
