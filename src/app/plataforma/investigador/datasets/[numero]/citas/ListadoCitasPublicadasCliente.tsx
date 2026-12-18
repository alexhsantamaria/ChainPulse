// Componente — I6-24/I6-25, capa 5: listado paginado de CitaCualitativa
// PUBLICADA de un dataset, para el actor INVESTIGADOR. Consume GET
// /api/research/datasets/[version]/citas -- mismo patron de fetch +
// disabled-durante-carga + región viva + paginación que
// ListadoCitasCualitativasCliente.tsx (curaduría), adaptado: sin filtro
// por estado (el endpoint de investigador solo devuelve PUBLICADA, nunca
// expone PENDIENTE_REVISION/RECHAZADA) y con el flag `codificada` visible
// por fila.
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface FilaListado {
  readonly id: string;
  readonly textoRedactado: string;
  readonly dimensionSegmento: string | null;
  readonly valorSegmento: string | null;
  readonly createdAt: string;
  readonly codificada: boolean;
  // I6-25 "casos negativos" -- true si al menos un investigador marco
  // explicitamente que ningun codigo del catalogo aplica. No excluyente
  // con `codificada` (ver backend) -- se muestra como una etiqueta
  // adicional, nunca reemplazando a la de "codificada"/"sin codificar".
  readonly marcadaSinCodigo: boolean;
}

type EstadoCarga =
  | { tipo: "cargando" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "listo"; filas: readonly FilaListado[]; total: number };

const LIMITE_PAGINA = 20;

function truncarTexto(texto: string, maximo = 160): string {
  return texto.length > maximo ? `${texto.slice(0, maximo)}…` : texto;
}

export default function ListadoCitasPublicadasCliente({ numeroDataset }: { numeroDataset: number }) {
  const [pagina, setPagina] = useState(1);
  const [estadoCarga, setEstadoCarga] = useState<EstadoCarga>({ tipo: "cargando" });

  const cargar = useCallback(
    async (page: number) => {
      setEstadoCarga({ tipo: "cargando" });
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(LIMITE_PAGINA) });
        const respuesta = await fetch(`/api/research/datasets/${numeroDataset}/citas?${params.toString()}`);
        const cuerpo = await respuesta.json().catch(() => null);
        if (!respuesta.ok || !cuerpo?.ok) {
          setEstadoCarga({
            tipo: "error",
            mensaje: cuerpo?.error ?? `No se pudo cargar el listado (HTTP ${respuesta.status}).`,
          });
          return;
        }
        setEstadoCarga({ tipo: "listo", filas: cuerpo.citas, total: cuerpo.paginacion.total });
      } catch {
        setEstadoCarga({ tipo: "error", mensaje: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
      }
    },
    [numeroDataset],
  );

  useEffect(() => {
    cargar(pagina).catch(() => {
      /* cargar() ya captura sus propios errores en estadoCarga. */
    });
  }, [cargar, pagina]);

  const cargando = estadoCarga.tipo === "cargando";
  const totalPaginas =
    estadoCarga.tipo === "listo" ? Math.max(1, Math.ceil(estadoCarga.total / LIMITE_PAGINA)) : 1;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-500">
        Solo se muestran citas ya publicadas por curaduría; el texto ya tiene la información
        identificable eliminada.
      </p>

      <div aria-live="polite" aria-atomic="true">
        {cargando && (
          <p role="status" className="text-sm text-slate-500">
            Cargando citas…
          </p>
        )}
        {estadoCarga.tipo === "error" && (
          <p role="alert" className="text-sm text-red-600">
            {estadoCarga.mensaje}
          </p>
        )}
        {estadoCarga.tipo === "listo" && estadoCarga.filas.length === 0 && (
          <p role="status" className="text-sm text-slate-500">
            Todavía no hay citas publicadas para este dataset.
          </p>
        )}
      </div>

      {estadoCarga.tipo === "listo" && estadoCarga.filas.length > 0 && (
        <>
          <ul className="flex flex-col gap-2">
            {estadoCarga.filas.map((fila) => (
              <li key={fila.id} className="rounded border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${
                        fila.codificada
                          ? "border-emerald-300 text-emerald-700"
                          : "border-slate-300 text-slate-700"
                      }`}
                    >
                      {fila.codificada ? "Ya codificada" : "Sin codificar"}
                    </span>
                    {fila.marcadaSinCodigo && (
                      <span className="rounded-full border border-amber-300 px-3 py-1 text-xs font-medium text-amber-800">
                        Sin código aplicable
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(fila.createdAt).toLocaleDateString("es-PE", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                </div>
                {fila.dimensionSegmento && (
                  <p className="mt-1 text-xs text-slate-500">
                    Segmento: {fila.dimensionSegmento} = {fila.valorSegmento}
                  </p>
                )}
                <p className="mt-2 text-sm text-slate-700">{truncarTexto(fila.textoRedactado)}</p>
                <Link
                  href={`/plataforma/investigador/datasets/${numeroDataset}/citas/${fila.id}`}
                  className="mt-2 inline-block rounded px-1 text-sm font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  Ver y codificar
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Paginación de citas" className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPagina((anterior) => Math.max(1, anterior - 1))}
              disabled={cargando || pagina <= 1}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Anterior
            </button>
            <span className="text-sm text-slate-500">
              Página {pagina} de {totalPaginas}
            </span>
            <button
              type="button"
              onClick={() => setPagina((anterior) => Math.min(totalPaginas, anterior + 1))}
              disabled={cargando || pagina >= totalPaginas}
              className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Siguiente
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
