// Pagina — Informe general de evaluaciones V2 (2026-12-18, a pedido de
// Alex). Server Component, solo ADMINISTRADOR_PLATAFORMA (mismo patron de
// requireAdministradorPlataformaOrRedirect() que ya usan otras paginas de
// /plataforma) -- es una metrica de producto completo, no algo que le
// sirva a un CURADOR_METODOLOGICO o un INVESTIGADOR.
//
// Deliberadamente no muestra ningun dato identificable (correo/nombre/
// empresa/telefono) -- solo conteos agregados, ver el comentario de
// src/infra/plataforma/informeGeneralEvaluaciones.ts.
import { requireAdministradorPlataformaOrRedirect } from "@/infra/auth/sessionPlataforma";
import { obtenerInformeGeneralEvaluaciones } from "@/infra/plataforma/informeGeneralEvaluaciones";
import type { ConteoValor } from "@/domain/plataforma/informeGeneralEvaluaciones";

function TablaConteo({ titulo, filas }: { titulo: string; filas: ConteoValor[] }) {
  return (
    <section className="flex flex-col gap-2 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-sm text-slate-500">Todavía no hay evaluaciones identificadas.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.valor} className="border-t border-slate-100 first:border-t-0">
                <td className="py-1 pr-2 text-slate-700">{fila.valor}</td>
                <td className="py-1 pr-2 text-right text-slate-500">{fila.total}</td>
                <td className="py-1 text-right text-slate-400">{fila.porcentaje}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default async function InformeGeneralPage() {
  await requireAdministradorPlataformaOrRedirect();
  const informe = await obtenerInformeGeneralEvaluaciones();
  const { resumen } = informe;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-4 py-12">
      <div>
        <h1 className="text-2xl font-semibold">Informe general — evaluaciones</h1>
        <p className="text-sm text-slate-500">
          Identificados vs. no identificados, y el detalle de industria/ubicación/cargo solo de
          quienes se identificaron.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Total de evaluaciones</p>
          <p className="text-2xl font-semibold text-slate-900">{resumen.totalEvaluaciones}</p>
        </div>
        <div className="rounded border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Identificadas</p>
          <p className="text-2xl font-semibold text-emerald-700">
            {resumen.identificadas}{" "}
            <span className="text-sm font-normal text-slate-400">
              ({resumen.porcentajeIdentificadas}%)
            </span>
          </p>
        </div>
        <div className="rounded border border-slate-200 p-4">
          <p className="text-xs text-slate-500">No identificadas</p>
          <p className="text-2xl font-semibold text-slate-600">{resumen.noIdentificadas}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TablaConteo titulo="Industria (sector)" filas={informe.identificadosPorSector} />
        <TablaConteo titulo="Ubicación (región)" filas={informe.identificadosPorRegion} />
        <TablaConteo titulo="Cargo" filas={informe.identificadosPorCargo} />
      </div>
    </main>
  );
}
