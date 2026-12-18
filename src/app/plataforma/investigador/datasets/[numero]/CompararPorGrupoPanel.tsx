// Componente -- Incremento 6 (Investigacion), I6-14/I6-23 ("diferencias
// entre roles" / "comparaciones entre grupos", MVP-DEFINITIVO.md
// §14.2/§14.3). Lee GET /api/research/datasets/[version]/comparacion-grupos
// (ya precomputado por el job de construccion, ver comparacionGrupos.ts/
// comparacionGruposAgregado.ts -- este componente NUNCA calcula nada de
// k-anonimato, solo elige que dimension ya calculada mostrar).
//
// Decision de producto (consultada con Alex, 2026-12-15): "tabla simple
// -- un selector + una fila por valor", UX minimalista (hard constraint
// de Alex): un <select> con las 6 dimensiones, una tabla con una fila
// por cada valor DE ESA dimension que aparece en el dataset -- incluida
// una fila por cada valor que NO alcanzo el umbral de k-anonimato (se ve
// que el grupo existe, nunca el conteo exacto bajo el umbral, mismo
// criterio "fallar cerrado por grupo" que evaluarGruposPorUmbral).
"use client";

import { useEffect, useState } from "react";

const DIMENSIONES = [
  { clave: "rolParticipante", etiqueta: "Rol del participante" },
  { clave: "pais", etiqueta: "País" },
  { clave: "sector", etiqueta: "Sector" },
  { clave: "rangoTamano", etiqueta: "Rango de tamaño" },
  { clave: "tecnologia", etiqueta: "Tecnología" },
  { clave: "periodo", etiqueta: "Periodo" },
] as const;

type ClaveDimension = (typeof DIMENSIONES)[number]["clave"];

type ResultadoSegmento =
  | { readonly publicable: true; readonly totalOrganizaciones: number; readonly totalContribuciones: number }
  | { readonly publicable: false; readonly motivo: "BAJO_UMBRAL_K_ANONIMATO" };

interface ComparacionGruposRespuesta {
  readonly ruleVersion: string;
  readonly porDimension: Record<string, Record<string, ResultadoSegmento>>;
}

/** "∅" es el sentinela de "sin dato" que usa normalizarClaveSegmento()
 * (anonimizacion.ts) -- nunca coincide con un valor real de dominio, se
 * traduce aqui a texto legible solo para mostrar. */
function etiquetaValor(valor: string): string {
  return valor === "∅" ? "(sin dato)" : valor;
}

export default function CompararPorGrupoPanel({ numeroDataset }: { numeroDataset: number }) {
  const [dimension, setDimension] = useState<ClaveDimension>("rolParticipante");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState<ComparacionGruposRespuesta | null>(null);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setError(null);

    fetch(`/api/research/datasets/${numeroDataset}/comparacion-grupos`)
      .then(async (respuesta) => {
        if (!respuesta.ok) {
          throw new Error("respuesta no ok");
        }
        const cuerpo = (await respuesta.json()) as { ok: boolean; comparacionGrupos?: ComparacionGruposRespuesta };
        if (!cuerpo.ok || !cuerpo.comparacionGrupos) {
          throw new Error("cuerpo invalido");
        }
        if (!cancelado) setDatos(cuerpo.comparacionGrupos);
      })
      .catch(() => {
        if (!cancelado) setError("No se pudo cargar la comparación. Intentá de nuevo en unos minutos.");
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });

    return () => {
      cancelado = true;
    };
  }, [numeroDataset]);

  const grupos = datos?.porDimension[dimension] ?? {};
  const filas = Object.entries(grupos).sort(([valorA], [valorB]) => (valorA < valorB ? -1 : valorA > valorB ? 1 : 0));

  return (
    <section aria-labelledby="titulo-comparar-grupos" className="flex flex-col gap-3">
      <h3 id="titulo-comparar-grupos" className="text-sm font-medium text-slate-700">
        Comparar por grupo
      </h3>

      <label className="flex w-fit flex-col gap-1 text-sm">
        <span className="text-slate-600">Agrupar por</span>
        <select
          value={dimension}
          onChange={(evento) => setDimension(evento.target.value as ClaveDimension)}
          className="rounded border border-slate-300 px-2 py-1"
        >
          {DIMENSIONES.map((d) => (
            <option key={d.clave} value={d.clave}>
              {d.etiqueta}
            </option>
          ))}
        </select>
      </label>

      {cargando && <p className="text-sm text-slate-500">Cargando…</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {!cargando && !error && filas.length === 0 && (
        <p className="text-sm text-slate-500">Sin datos para esta dimensión.</p>
      )}

      {!cargando && !error && filas.length > 0 && (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th scope="col" className="py-1 pr-2">
                Valor
              </th>
              <th scope="col" className="py-1 pr-2">
                Organizaciones
              </th>
              <th scope="col" className="py-1">
                Contribuciones
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map(([valor, resultado]) => (
              <tr key={valor} className="border-b border-slate-100">
                <td className="py-1 pr-2">{etiquetaValor(valor)}</td>
                {resultado.publicable ? (
                  <>
                    <td className="py-1 pr-2">{resultado.totalOrganizaciones}</td>
                    <td className="py-1">{resultado.totalContribuciones}</td>
                  </>
                ) : (
                  <td colSpan={2} className="py-1 text-slate-400">
                    No alcanza el mínimo de organizaciones para publicarse
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
