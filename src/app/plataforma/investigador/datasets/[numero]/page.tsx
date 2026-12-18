// Pagina — detalle PUBLICO y CERRADO de un DatasetVersion (Incremento 6,
// PR9, alcance #3) + formulario para solicitar una exportacion (#4).
//
// Server Component: llama DIRECTO a autorizarAccesoDatasetInvestigador()
// (src/infra/investigacion/accesoInvestigador.ts, PR4/PR5/PR6) dentro de
// prisma.$transaction(...) -- la MISMA funcion, MISMA autorizacion y
// MISMA auditoria que usa GET /api/research/datasets/[version] (PR5) --
// nunca se duplica esa logica ni se hace un fetch de esta pagina a su
// propia API (mismo criterio que el resto de Server Components de
// /plataforma). El shape devuelto ya es el "cerrado y explicito" que
// exige el comentario de cabecera de ese archivo.
import Link from "next/link";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { requireInvestigadorOrRedirect } from "@/infra/auth/sessionPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import SolicitarExportacionForm from "./SolicitarExportacionForm";
import CompararPorGrupoPanel from "./CompararPorGrupoPanel";
import FechaLocal from "../../../_compartido/FechaLocal";

const numeroParamSchema = z.coerce.number().int().positive();

// S10-09 -- publicadoEn es un instante real, no un periodo calendario:
// FechaLocal (Componente de Cliente) lo traduce a la zona del navegador
// de quien mira, en vez de a la zona del servidor.
function FechaMostrada({ fecha }: { fecha: Date | null }) {
  if (!fecha) return <>sin fecha de publicación</>;
  return <FechaLocal valor={fecha} locale="es-PE" opciones={{ year: "numeric", month: "long", day: "numeric" }} />;
}

export default async function DetalleDatasetInvestigadorPage({
  params,
}: {
  params: Promise<{ numero: string }>;
}) {
  const sesion = await requireInvestigadorOrRedirect();
  const { numero: numeroCrudo } = await params;
  const parsedNumero = numeroParamSchema.safeParse(numeroCrudo);

  if (!parsedNumero.success) {
    // Mismo criterio fail-closed/sin-oraculo que la ruta API: un numero
    // con formato invalido se trata igual que uno que no existe -- nunca
    // se distingue de cara al investigador, y nunca se toca la base de
    // datos ni la bitacora para esto.
    return <EstadoNoDisponible />;
  }

  try {
    const resultado = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.usuarioId, parsedNumero.data, ACCION_CONSULTAR_DATASET),
    );

    if (!resultado.autorizado) {
      return <EstadoNoDisponible />;
    }

    const { datasetVersion } = resultado;

    return (
      <section aria-labelledby="titulo-detalle-dataset" className="flex flex-col gap-6">
        <Link
          href="/plataforma/investigador/datasets"
          className="w-fit text-sm text-slate-500 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          ← Volver a datasets
        </Link>
        <div>
          <h2 id="titulo-detalle-dataset" className="text-lg font-medium">
            Dataset v{datasetVersion.numero}
          </h2>
          <dl className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-slate-500">Organizaciones</dt>
              <dd className="font-medium">{datasetVersion.totalOrganizaciones}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Contribuciones</dt>
              <dd className="font-medium">{datasetVersion.totalContribuciones}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Publicado</dt>
              <dd className="font-medium"><FechaMostrada fecha={datasetVersion.publicadoEn} /></dd>
            </div>
          </dl>
        </div>

        {/* I6-24/I6-25 (capa 5) -- entrada a la codificacion cualitativa de
            este dataset. Un Link simple (no un panel embebido): listar +
            codificar citas es su propio flujo de varias pantallas, no algo
            que quepa como un panel mas en esta pagina (a diferencia de
            CompararPorGrupoPanel/SolicitarExportacionForm, que son
            consultas/acciones de una sola pantalla). */}
        <Link
          href={`/plataforma/investigador/datasets/${datasetVersion.numero}/citas`}
          className="w-fit rounded border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          Ver y codificar citas cualitativas →
        </Link>

        <CompararPorGrupoPanel numeroDataset={datasetVersion.numero} />

        <SolicitarExportacionForm numeroDataset={datasetVersion.numero} />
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
    <section aria-labelledby="titulo-detalle-dataset">
      <h2 id="titulo-detalle-dataset" className="text-lg font-medium">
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
    <section aria-labelledby="titulo-detalle-dataset">
      <h2 id="titulo-detalle-dataset" className="text-lg font-medium">
        Servicio no disponible
      </h2>
      <p role="alert" className="mt-2 text-sm text-slate-600">
        No se pudo completar la operación en este momento. Intentá de nuevo en unos minutos.
      </p>
    </section>
  );
}
