// Pagina — listado de PreguntaSugerida APROBADA (Incremento 6, I6-19,
// matriz v12 S14.2 "Confirmacion o contradiccion posterior"). Server
// Component: lee directo con listarPreguntasSugeridasAprobadas()
// (src/infra/investigacion/listadosInvestigador.ts) -- mismo patron que
// datasets/page.tsx (Server Components leen con infra/consultas directo,
// nunca haciendo fetch a su propia API). El guard de rol ya corrio en el
// layout padre.
import Link from "next/link";
import { listarPreguntasSugeridasAprobadas } from "@/infra/investigacion/listadosInvestigador";
import FechaLocal from "../../_compartido/FechaLocal";

// S10-09 -- estadoCambiadoEn es un instante real, no un periodo
// calendario: FechaLocal (Componente de Cliente) lo traduce a la zona
// del navegador de quien mira, en vez de a la zona del servidor.
function FechaMostrada({ fecha }: { fecha: Date | null }) {
  if (!fecha) return <>sin fecha</>;
  return <FechaLocal valor={fecha} locale="es-PE" opciones={{ year: "numeric", month: "long", day: "numeric" }} />;
}

export default async function PreguntasSugeridasInvestigadorPage() {
  const preguntas = await listarPreguntasSugeridasAprobadas();

  return (
    <section aria-labelledby="titulo-preguntas-sugeridas" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-preguntas-sugeridas" className="text-lg font-medium">
          Preguntas sugeridas aprobadas
        </h2>
        <p className="text-sm text-slate-500">
          Solo se muestran sugerencias en estado <code>APROBADA</code>. Si una evaluación posterior confirmó o
          contradijo la hipótesis detrás de alguna, podés dejarlo registrado desde su detalle.
        </p>
      </div>

      {preguntas.length === 0 ? (
        <p className="rounded border border-dashed border-slate-300 p-6 text-sm text-slate-500">
          Todavía no hay ninguna pregunta sugerida aprobada.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {preguntas.map((pregunta) => (
            <li key={pregunta.id}>
              <Link
                href={`/plataforma/investigador/preguntas-sugeridas/${pregunta.id}`}
                className="block rounded border border-slate-200 p-4 hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                <p className="text-sm text-slate-900">{pregunta.texto}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {pregunta.rolSugerido ? `Rol sugerido: ${pregunta.rolSugerido} · ` : ""}
                  Aprobada: <FechaMostrada fecha={pregunta.estadoCambiadoEn} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
