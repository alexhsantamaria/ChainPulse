// Componente — I6-24/I6-25, capa 5: listado paginado y filtrable por
// estado de CitaCualitativa, exclusivo de CURADOR_METODOLOGICO (el guard
// ya corrio en curaduria/layout.tsx). Consume GET
// /api/plataforma/citas-cualitativas -- mismo patron EXACTO que
// ListadoPreguntasSugeridasCliente.tsx (fetch + disabled-durante-carga +
// región viva + paginación con botones Anterior/Siguiente).
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ESTADOS_CITA_CUALITATIVA, type EstadoCitaCualitativa } from "@/domain/investigacion/curaduriaCitaCualitativa";

interface FilaListado {
  readonly id: string;
  readonly textoRedactado: string;
  readonly dimensionSegmento: string | null;
  readonly valorSegmento: string | null;
  readonly estado: string;
  readonly createdAt: string;
  readonly revisadaEn: string | null;
}

type EstadoCarga =
  | { tipo: "cargando" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "listo"; filas: readonly FilaListado[]; total: number };

const LIMITE_PAGINA = 20;

function truncarTexto(texto: string, maximo = 160): string {
  return texto.length > maximo ? `${texto.slice(0, maximo)}…` : texto;
}

export default function ListadoCitasCualitativasCliente() {
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoCitaCualitativa | "">("PENDIENTE_REVISION");
  const [pagina, setPagina] = useState(1);
  const [estadoCarga, setEstadoCarga] = useState<EstadoCarga>({ tipo: "cargando" });

  const cargar = useCallback(async (estado: EstadoCitaCualitativa | "", page: number) => {
    setEstadoCarga({ tipo: "cargando" });
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMITE_PAGINA) });
      if (estado) params.set("estado", estado);
      const respuesta = await fetch(`/api/plataforma/citas-cualitativas?${params.toString()}`);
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
  }, []);

  useEffect(() => {
    cargar(estadoFiltro, pagina).catch(() => {
      /* cargar() ya captura sus propios errores en estadoCarga; este catch
         solo evita un rechazo de promesa sin manejar si algo inesperado
         escapa del try/catch interno. */
    });
  }, [cargar, estadoFiltro, pagina]);

  const cargando = estadoCarga.tipo === "cargando";
  const totalPaginas =
    estadoCarga.tipo === "listo" ? Math.max(1, Math.ceil(estadoCarga.total / LIMITE_PAGINA)) : 1;

  return (
    <section aria-labelledby="titulo-listado-citas" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-listado-citas" className="text-lg font-medium">
          Citas cualitativas
        </h2>
        <p className="text-sm text-slate-500">
          Listado cerrado: solo el texto ya redactado (PII eliminada) y el segmento opcional, nunca el
          dataset de origen.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="filtro-estado-cita" className="text-sm font-medium text-slate-700">
            Filtrar por estado
          </label>
          <select
            id="filtro-estado-cita"
            value={estadoFiltro}
            disabled={cargando}
            onChange={(evento) => {
              setPagina(1);
              setEstadoFiltro(evento.target.value as EstadoCitaCualitativa | "");
            }}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <option value="">Todos los estados</option>
            {ESTADOS_CITA_CUALITATIVA.map((estado) => (
              <option key={estado} value={estado}>
                {estado}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {cargando && (
          <p role="status" className="text-sm text-slate-500">
            Cargando citas cualitativas…
          </p>
        )}
        {estadoCarga.tipo === "error" && (
          <p role="alert" className="text-sm text-red-600">
            {estadoCarga.mensaje}
          </p>
        )}
        {estadoCarga.tipo === "listo" && estadoCarga.filas.length === 0 && (
          <p role="status" className="text-sm text-slate-500">
            No hay citas cualitativas{estadoFiltro ? ` en estado ${estadoFiltro}` : ""}.
          </p>
        )}
      </div>

      {estadoCarga.tipo === "listo" && estadoCarga.filas.length > 0 && (
        <>
          <ul className="flex flex-col gap-2">
            {estadoCarga.filas.map((fila) => (
              <li key={fila.id} className="rounded border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700">
                    {fila.estado}
                  </span>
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
                  href={`/plataforma/curaduria/citas-cualitativas/${fila.id}`}
                  className="mt-2 inline-block rounded px-1 text-sm font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  Ver detalle y revisar
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Paginación de citas cualitativas" className="flex items-center justify-between gap-3">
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
    </section>
  );
}
