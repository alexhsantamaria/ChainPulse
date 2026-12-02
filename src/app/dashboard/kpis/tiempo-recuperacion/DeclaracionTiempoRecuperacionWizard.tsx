"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface Resultado { valor: number | null; filasEvaluadas: number; filasExcluidas: number }

export default function DeclaracionTiempoRecuperacionWizard({ cadenas }: { cadenas: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [cadenaId, setCadenaId] = useState(cadenas[0]?.id ?? "");
  const [periodoInicio, setPeriodoInicio] = useState("");
  const [periodoFin, setPeriodoFin] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [incidentes, setIncidentes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const payload = { cadenaId, periodoInicio, periodoFin };
  async function llamar(ruta: "previsualizar" | "confirmar") {
    setError(null);
    setCargando(true);
    try {
      const respuesta = await fetch(`/api/kpis/tiempo-recuperacion/observaciones/${ruta}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const cuerpo = (await respuesta.json()) as {
        ok?: boolean;
        resultado?: Resultado;
        incidentesConsiderados?: number;
        error?: string;
      };
      if (!respuesta.ok || !cuerpo.ok || !cuerpo.resultado) {
        setError(cuerpo.error ?? "ERROR_INTERNO");
        return;
      }
      setResultado(cuerpo.resultado);
      setIncidentes(cuerpo.incidentesConsiderados ?? 0);
      if (ruta === "confirmar") router.refresh();
    } catch {
      setError("ERROR_RED");
    } finally {
      setCargando(false);
    }
  }
  async function previsualizar(evento: FormEvent) {
    evento.preventDefault();
    await llamar("previsualizar");
  }

  return (
    <form onSubmit={previsualizar} className="grid gap-3 rounded border p-4">
      <label className="grid gap-1 text-sm">
        Cadena
        <select value={cadenaId} onChange={(evento) => setCadenaId(evento.target.value)} className="rounded border p-2">
          {cadenas.map((cadena) => <option key={cadena.id} value={cadena.id}>{cadena.nombre}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm">Desde<input type="date" value={periodoInicio} onChange={(evento) => setPeriodoInicio(evento.target.value)} className="rounded border p-2" /></label>
        <label className="grid gap-1 text-sm">Hasta<input type="date" value={periodoFin} onChange={(evento) => setPeriodoFin(evento.target.value)} className="rounded border p-2" /></label>
      </div>
      {error && <p className="text-sm text-red-700">No se pudo calcular: {error}</p>}
      {resultado && (
        <div className="rounded bg-slate-50 p-3 text-sm">
          <p>Incidentes considerados: {incidentes}</p>
          <p>Evaluados: {resultado.filasEvaluadas} · incompletos: {resultado.filasExcluidas}</p>
          <p className="font-medium">Tiempo promedio: {resultado.valor === null ? "--" : `${resultado.valor.toFixed(1)} horas`}</p>
          <button type="button" onClick={() => llamar("confirmar")} disabled={cargando} className="mt-2 rounded bg-emerald-700 px-3 py-2 text-white">Confirmar observación</button>
        </div>
      )}
      <button disabled={cargando || !cadenaId || !periodoInicio || !periodoFin} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Previsualizar</button>
    </form>
  );
}
