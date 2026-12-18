// Pagina — I6-24/I6-25, capa 5: listado de CitaCualitativa PUBLICADA de
// un dataset, para el actor INVESTIGADOR. Mismas DOS capas que
// datasets/[numero]/page.tsx: sesion/rol (requireInvestigadorOrRedirect,
// ya corrido tambien en el layout padre, pero repetido aca porque esta
// pagina necesita `sesion.usuarioId` para la autorizacion de dataset) y
// autorizacion a nivel de dataset + bitacora
// (autorizarAccesoDatasetInvestigador, ACCION_CONSULTAR_DATASET -- esta
// es otra vista de SOLO LECTURA del mismo dataset).
import Link from "next/link";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { requireInvestigadorOrRedirect } from "@/infra/auth/sessionPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import ListadoCitasPublicadasCliente from "./ListadoCitasPublicadasCliente";

const numeroParamSchema = z.coerce.number().int().positive();

export default async function CitasDatasetInvestigadorPage({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const sesion = await requireInvestigadorOrRedirect();
  const { numero: numeroCrudo } = await params;
  const parsedNumero = numeroParamSchema.safeParse(numeroCrudo);

  if (!parsedNumero.success) {
    return <EstadoNoDisponible />;
  }

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.usuarioId, parsedNumero.data, ACCION_CONSULTAR_DATASET),
    );

    if (!resultado.autorizado) {
      return <EstadoNoDisponible />;
    }

    return (
      <section aria-labelledby="titulo-citas-dataset" className="flex flex-col gap-4">
        <Link
          href={`/plataforma/investigador/datasets/${resultado.datasetVersion.numero}`}
          className="w-fit text-sm text-slate-500 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver al dataset
        </Link>
        <h2 id="titulo-citas-dataset" className="text-lg font-medium">
          Citas cualitativas — Dataset v{resultado.datasetVersion.numero}
        </h2>
        <ListadoCitasPublicadasCliente numeroDataset={resultado.datasetVersion.numero} />
      </section>
    );
  } catch (error) {
    if (error instanceof FalloRegistroAuditoriaError) {
      return <EstadoServicioNoDisponible />;
    }
    throw error;
  }
}

function EstadoNoDisponible() {
  return (
    <section aria-labelledby="titulo-citas-dataset">
      <h2 id="titulo-citas-dataset" className="text-lg font-medium">
        Dataset no disponible
      </h2>
      <p role="alert" className="mt-2 text-sm text-slate-600">
        Este dataset no existe o todavía no está publicado.
      </p>
    </section>
  );
}

function EstadoServicioNoDisponible() {
  return (
    <section aria-labelledby="titulo-citas-dataset">
      <h2 id="titulo-citas-dataset" className="text-lg font-medium">
        Servicio no disponible
      </h2>
      <p role="alert" className="mt-2 text-sm text-slate-600">
        No se pudo completar la operación en este momento. Intentá de nuevo en unos minutos.
      </p>
    </section>
  );
}
