// Pagina — detalle de una PreguntaSugerida APROBADA (Incremento 6,
// I6-19, matriz v12 S14.2 "Confirmacion o contradiccion posterior").
// Server Component: lee directo con obtenerPreguntaSugeridaAprobadaPorId()
// -- mismo patron que citas-cualitativas/[id]/page.tsx ("Server
// Components leen directo con infra/consultas, nunca haciendo fetch a su
// propia API"). El guard de rol ya corrio en layout.tsx.
//
// Id inexistente, id de una pregunta en otro estado (no APROBADA), o id
// con formato invalido reciben el MISMO notFound() -- mismo criterio
// "sin oraculo de enumeracion" que el resto de Investigacion
// (obtenerPreguntaSugeridaAprobadaPorId ya unifica los tres casos en
// null).
//
// A diferencia de citas-cualitativas/[id]/page.tsx (que oculta el panel
// de accion una vez la cita queda en un estado terminal), aca el
// formulario de seguimiento SIEMPRE se muestra: una PreguntaSugerida
// APROBADA puede recibir mas de un seguimiento a lo largo del tiempo (es
// append-only, nunca un "ya se decidio, no se puede repetir" como
// PUBLICADA/RECHAZADA en CitaCualitativa).
import { notFound } from "next/navigation";
import Link from "next/link";
import { obtenerPreguntaSugeridaAprobadaPorId } from "@/infra/investigacion/listadosInvestigador";
import RegistrarSeguimientoForm from "./RegistrarSeguimientoForm";
import FechaLocal from "../../../_compartido/FechaLocal";

// S10-09 -- estadoCambiadoEn es un instante real, no un periodo
// calendario: FechaLocal (Componente de Cliente) lo traduce a la zona
// del navegador de quien mira, en vez de a la zona del servidor.
// conHora porque el literal original ya mostraba hora ademas de fecha.
function FechaMostrada({ fecha }: { fecha: Date | string | null }) {
  if (!fecha) return <>—</>;
  return <FechaLocal valor={fecha} locale="es-PE" conHora opciones={{ year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }} />;
}

export default async function DetallePreguntaSugeridaInvestigadorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pregunta = await obtenerPreguntaSugeridaAprobadaPorId(id);

  if (!pregunta) notFound();

  return (
    <section aria-labelledby="titulo-detalle-pregunta" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-detalle-pregunta" className="text-lg font-medium">
          Detalle de la pregunta sugerida
        </h2>
        <Link
          href="/plataforma/investigador/preguntas-sugeridas"
          className="rounded px-1 text-sm font-medium text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver al listado
        </Link>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded border border-slate-200 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Texto</dt>
          <dd className="text-sm whitespace-pre-wrap text-slate-900">{pregunta.texto}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Rol sugerido</dt>
          <dd className="text-sm text-slate-900">{pregunta.rolSugerido ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Aprobada</dt>
          <dd className="text-sm text-slate-900"><FechaMostrada fecha={pregunta.estadoCambiadoEn} /></dd>
        </div>
      </dl>

      <RegistrarSeguimientoForm preguntaSugeridaId={pregunta.id} />
    </section>
  );
}
