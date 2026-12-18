// Pagina — I6-24/I6-25, capa 5: detalle de una CitaCualitativa PUBLICADA
// + sugerencia del motor deterministico, para el actor INVESTIGADOR.
// Mismas DOS capas que datasets/[numero]/page.tsx (sesion/rol +
// autorizacion de dataset), y ademas lee la cita DIRECTO con
// obtenerCitaPublicadaConSugerencia() (infra) -- mismo patron de "Server
// Components leen directo con infra/consultas, nunca haciendo fetch a su
// propia API" que el resto de paginas de investigador.
import Link from "next/link";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { requireInvestigadorOrRedirect } from "@/infra/auth/sessionPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import { obtenerCitaPublicadaConSugerencia } from "@/infra/investigacion/codificacionCitaCualitativa";
import CodificarCitaForm from "./CodificarCitaForm";
import MarcarAusenciaCodigoForm from "./MarcarAusenciaCodigoForm";

const numeroParamSchema = z.coerce.number().int().positive();

export default async function DetalleCitaInvestigadorPage({
  params,
}: {
  params: Promise<{ numero: string; citaId: string }>;
}) {
  const sesion = await requireInvestigadorOrRedirect();
  const { numero: numeroCrudo, citaId } = await params;
  const parsedNumero = numeroParamSchema.safeParse(numeroCrudo);

  if (!parsedNumero.success) {
    return <EstadoNoDisponible mensaje="Este dataset no existe o todavía no está publicado." />;
  }

  try {
    const resultadoAcceso = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.usuarioId, parsedNumero.data, ACCION_CONSULTAR_DATASET),
    );

    if (!resultadoAcceso.autorizado) {
      return <EstadoNoDisponible mensaje="Este dataset no existe o todavía no está publicado." />;
    }

    const resultadoCita = await obtenerCitaPublicadaConSugerencia(resultadoAcceso.datasetVersion.id, citaId);
    if (!resultadoCita.ok) {
      return <EstadoNoDisponible mensaje="Esta cita no existe, no pertenece a este dataset, o todavía no está publicada." />;
    }

    const { cita, sugerencia } = resultadoCita.detalle;

    return (
      <section aria-labelledby="titulo-detalle-cita-investigador" className="flex flex-col gap-4">
        <Link
          href={`/plataforma/investigador/datasets/${resultadoAcceso.datasetVersion.numero}/citas`}
          className="w-fit text-sm text-slate-500 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver al listado de citas
        </Link>

        <h2 id="titulo-detalle-cita-investigador" className="text-lg font-medium">
          Codificar cita
        </h2>

        <blockquote className="rounded border border-slate-200 p-4 text-sm whitespace-pre-wrap text-slate-900">
          {cita.textoRedactado}
        </blockquote>

        {cita.dimensionSegmento && (
          <p className="text-xs text-slate-500">
            Segmento: {cita.dimensionSegmento} = {cita.valorSegmento}
          </p>
        )}

        <CodificarCitaForm
          numeroDataset={resultadoAcceso.datasetVersion.numero}
          citaId={cita.id}
          yaCodificada={cita.codificada}
          sugerencia={sugerencia}
        />

        <MarcarAusenciaCodigoForm
          numeroDataset={resultadoAcceso.datasetVersion.numero}
          citaId={cita.id}
          yaMarcadaSinCodigo={cita.marcadaSinCodigo}
        />
      </section>
    );
  } catch (error) {
    if (error instanceof FalloRegistroAuditoriaError) {
      return <EstadoNoDisponible mensaje="No se pudo completar la operación en este momento. Intentá de nuevo en unos minutos." />;
    }
    throw error;
  }
}

function EstadoNoDisponible({ mensaje }: { mensaje: string }) {
  return (
    <section aria-labelledby="titulo-detalle-cita-investigador">
      <h2 id="titulo-detalle-cita-investigador" className="text-lg font-medium">
        Cita no disponible
      </h2>
      <p role="alert" className="mt-2 text-sm text-slate-600">
        {mensaje}
      </p>
    </section>
  );
}
