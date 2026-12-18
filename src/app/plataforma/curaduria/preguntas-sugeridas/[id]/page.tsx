// Pagina — P1 (flujo seguro de PreguntaSugerida): detalle cerrado para
// CURADOR_METODOLOGICO. Server Component: lee directo con
// obtenerPreguntaSugeridaCuradorPorId() (mismo patron que
// investigador/datasets/page.tsx -- "Server Components leen directo con
// infra/consultas, nunca haciendo fetch a su propia API"). El guard de
// rol ya corrio en curaduria/layout.tsx.
//
// Id inexistente y id con formato invalido reciben el MISMO notFound()
// -- mismo criterio "sin oraculo de enumeracion" que la ruta API
// equivalente (obtenerPreguntaSugeridaCuradorPorId ya unifica ambos
// casos en null).
import { notFound } from "next/navigation";
import Link from "next/link";
import { obtenerPreguntaSugeridaCuradorPorId } from "@/infra/investigacion/curaduriaPreguntaSugerida";
import TransicionarPreguntaPanel from "./TransicionarPreguntaPanel";
import PublicarComoPreguntaBoton from "./PublicarComoPreguntaBoton";
import FechaLocal from "../../../_compartido/FechaLocal";

// S10-09 -- createdAt/estadoCambiadoEn son instantes reales, no un
// periodo calendario: FechaLocal (Componente de Cliente) los traduce a
// la zona del navegador de quien mira, en vez de a la zona del servidor.
// conHora porque el literal original ya mostraba hora ademas de fecha.
function FechaMostrada({ fecha }: { fecha: Date | string | null }) {
  if (!fecha) return <>—</>;
  return <FechaLocal valor={fecha} locale="es-PE" conHora opciones={{ year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }} />;
}

export default async function DetallePreguntaSugeridaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pregunta = await obtenerPreguntaSugeridaCuradorPorId(id);

  if (!pregunta) notFound();

  return (
    <section aria-labelledby="titulo-detalle-pregunta" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-detalle-pregunta" className="text-lg font-medium">
          Detalle de la pregunta sugerida
        </h2>
        <Link
          href="/plataforma/curaduria/preguntas-sugeridas"
          className="rounded px-1 text-sm font-medium text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver al listado
        </Link>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded border border-slate-200 p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Estado</dt>
          <dd className="text-sm text-slate-900">{pregunta.estado}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Razón</dt>
          <dd className="text-sm text-slate-900">{pregunta.razon}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Rol sugerido</dt>
          <dd className="text-sm text-slate-900">{pregunta.rolSugerido ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Decisión de ayuda</dt>
          <dd className="text-sm text-slate-900">{pregunta.decisionAyuda ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Creada</dt>
          <dd className="text-sm text-slate-900"><FechaMostrada fecha={pregunta.createdAt} /></dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Último cambio de estado</dt>
          <dd className="text-sm text-slate-900"><FechaMostrada fecha={pregunta.estadoCambiadoEn} /></dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Texto sugerido</dt>
          <dd className="text-sm whitespace-pre-wrap text-slate-900">{pregunta.texto}</dd>
        </div>
      </dl>

      <TransicionarPreguntaPanel id={pregunta.id} estadoActual={pregunta.estado} />

      {pregunta.estado === "APROBADA" && (
        <div className="flex flex-col gap-2 rounded border border-slate-200 p-4">
          <h3 className="text-sm font-medium text-slate-700">Incorporar al cuestionario</h3>
          <p className="text-sm text-slate-600">
            Crea un borrador nuevo del cuestionario de investigación con esta sugerencia ya
            agregada como pregunta no puntuable. El borrador no se publica solo — falta cargar
            opciones reales y publicarlo desde el editor de RF20.
          </p>
          <PublicarComoPreguntaBoton id={pregunta.id} />
        </div>
      )}
    </section>
  );
}
