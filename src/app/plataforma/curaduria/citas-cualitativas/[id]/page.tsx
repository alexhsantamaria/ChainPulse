// Pagina — I6-24/I6-25, capa 5: detalle cerrado para
// CURADOR_METODOLOGICO. Server Component: lee directo con
// obtenerCitaCualitativaCuradorPorId() -- mismo patron que
// preguntas-sugeridas/[id]/page.tsx ("Server Components leen directo con
// infra/consultas, nunca haciendo fetch a su propia API"). El guard de
// rol ya corrio en curaduria/layout.tsx.
//
// Id inexistente y id con formato invalido reciben el MISMO notFound()
// -- mismo criterio "sin oraculo de enumeracion" que la ruta API
// equivalente (obtenerCitaCualitativaCuradorPorId ya unifica ambos casos
// en null).
//
// EditarCitaPanel/TransicionarCitaPanel solo se muestran mientras la
// cita sigue PENDIENTE_REVISION -- una vez PUBLICADA o RECHAZADA, esta
// pagina muestra el resultado ya fijado en modo solo lectura (el PATCH y
// la transicion tambien lo exigen del lado servidor; esto es una
// conveniencia de UX, nunca el unico control).
import { notFound } from "next/navigation";
import Link from "next/link";
import { obtenerCitaCualitativaCuradorPorId } from "@/infra/investigacion/curaduriaCitaCualitativa";
import EditarCitaPanel from "./EditarCitaPanel";
import TransicionarCitaPanel from "./TransicionarCitaPanel";
import FechaLocal from "../../../_compartido/FechaLocal";

// S10-09 -- createdAt/revisadaEn son instantes reales, no un periodo
// calendario: FechaLocal (Componente de Cliente) los traduce a la zona
// del navegador de quien mira, en vez de a la zona del servidor.
// conHora porque el literal original ya mostraba hora ademas de fecha.
function FechaMostrada({ fecha }: { fecha: Date | string | null }) {
  if (!fecha) return <>—</>;
  return <FechaLocal valor={fecha} locale="es-PE" conHora opciones={{ year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }} />;
}

export default async function DetalleCitaCualitativaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cita = await obtenerCitaCualitativaCuradorPorId(id);

  if (!cita) notFound();

  const pendiente = cita.estado === "PENDIENTE_REVISION";

  return (
    <section aria-labelledby="titulo-detalle-cita" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-detalle-cita" className="text-lg font-medium">
          Detalle de la cita cualitativa
        </h2>
        <Link
          href="/plataforma/curaduria/citas-cualitativas"
          className="rounded px-1 text-sm font-medium text-slate-700 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver al listado
        </Link>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded border border-slate-200 p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Estado</dt>
          <dd className="text-sm text-slate-900">{cita.estado}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Segmento</dt>
          <dd className="text-sm text-slate-900">
            {cita.dimensionSegmento ? `${cita.dimensionSegmento} = ${cita.valorSegmento}` : "Sin segmento"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Creada</dt>
          <dd className="text-sm text-slate-900"><FechaMostrada fecha={cita.createdAt} /></dd>
        </div>
        <div>
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Revisada</dt>
          <dd className="text-sm text-slate-900"><FechaMostrada fecha={cita.revisadaEn} /></dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Texto redactado</dt>
          <dd className="text-sm whitespace-pre-wrap text-slate-900">{cita.textoRedactado}</dd>
        </div>
      </dl>

      {pendiente ? (
        <>
          <EditarCitaPanel
            id={cita.id}
            textoInicial={cita.textoRedactado}
            dimensionInicial={cita.dimensionSegmento}
            valorInicial={cita.valorSegmento}
          />
          <TransicionarCitaPanel id={cita.id} />
        </>
      ) : (
        <p role="status" className="rounded border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          Esta cita ya fue revisada ({cita.estado}) y ya no se puede editar ni volver a transicionar.
        </p>
      )}
    </section>
  );
}
