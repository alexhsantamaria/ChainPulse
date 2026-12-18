// Pagina — listado de datasets PUBLICADO (Incremento 6, PR9, alcance
// #2). Server Component: lee directo con listarDatasetVersionesPublicadas()
// (src/infra/investigacion/listadosInvestigador.ts, PR9 -- ver su propio
// comentario de cabecera sobre por que esta funcion nueva era necesaria),
// mismo patron que rf20/cuestionarios/page.tsx (Server Components leen
// con infra/consultas directo, nunca haciendo fetch a su propia API). El
// guard de rol ya corrio en el layout padre.
import Link from "next/link";
import { listarDatasetVersionesPublicadas } from "@/infra/investigacion/listadosInvestigador";
import FechaLocal from "../../_compartido/FechaLocal";

// S10-09 -- publicadoEn es un instante real, no un periodo calendario:
// FechaLocal (Componente de Cliente) lo traduce a la zona del navegador
// de quien mira, en vez de a la zona del servidor.
function FechaMostrada({ fecha }: { fecha: Date | null }) {
  if (!fecha) return <>sin fecha de publicación</>;
  return <FechaLocal valor={fecha} locale="es-PE" opciones={{ year: "numeric", month: "long", day: "numeric" }} />;
}

export default async function DatasetsInvestigadorPage() {
  const datasets = await listarDatasetVersionesPublicadas();

  return (
    <section aria-labelledby="titulo-datasets" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-datasets" className="text-lg font-medium">
          Datasets publicados
        </h2>
        <p className="text-sm text-slate-500">
          Solo se muestran versiones en estado <code>PUBLICADO</code>; ninguna cifra individual ni fila de
          organización es visible aquí.
        </p>
      </div>

      {datasets.length === 0 ? (
        <p className="rounded border border-dashed border-slate-300 p-6 text-sm text-slate-500">
          Todavía no hay ningún dataset publicado disponible.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {datasets.map((dataset) => (
            <li key={dataset.numero}>
              <Link
                href={`/plataforma/investigador/datasets/${dataset.numero}`}
                className="block rounded border border-slate-200 p-4 hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <p className="font-mono text-sm text-slate-500">Dataset v{dataset.numero}</p>
                <p className="mt-1 text-sm text-slate-700">
                  {dataset.totalOrganizaciones} organizaciones · {dataset.totalContribuciones} contribuciones
                </p>
                <p className="mt-1 text-sm text-slate-600">Publicado: <FechaMostrada fecha={dataset.publicadoEn} /></p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
