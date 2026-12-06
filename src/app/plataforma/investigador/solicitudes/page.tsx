// Pagina — "Mis solicitudes de exportación" (Incremento 6, PR9, alcance
// #5). Server Component: lee directo con
// listarSolicitudesExportacionInvestigador() (PR9, ver su comentario de
// cabecera) filtrado por la sesion vigente -- mismo patron que
// datasets/page.tsx. El guard de rol ya corrio en el layout padre, pero
// se necesita de todas formas la sesion aca para saber DE QUIEN listar.
import { requireInvestigadorOrRedirect } from "@/infra/auth/sessionPlataforma";
import { listarSolicitudesExportacionInvestigador } from "@/infra/investigacion/listadosInvestigador";
import SolicitudCard from "./SolicitudCard";

export default async function SolicitudesInvestigadorPage() {
  const sesion = await requireInvestigadorOrRedirect();
  const solicitudes = await listarSolicitudesExportacionInvestigador(sesion.usuarioId);

  return (
    <section aria-labelledby="titulo-solicitudes" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-solicitudes" className="text-lg font-medium">
          Mis solicitudes de exportación
        </h2>
        <p className="text-sm text-slate-500">
          El archivo nunca está listo antes de que el estado sea <code>COMPLETADA</code>.
        </p>
      </div>

      {solicitudes.length === 0 ? (
        <p className="rounded border border-dashed border-slate-300 p-6 text-sm text-slate-500">
          Todavía no enviaste ninguna solicitud de exportación. Podés pedir una desde el detalle de un dataset
          publicado.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {solicitudes.map((solicitud) => (
            <SolicitudCard key={solicitud.id} solicitud={solicitud} />
          ))}
        </ul>
      )}
    </section>
  );
}
