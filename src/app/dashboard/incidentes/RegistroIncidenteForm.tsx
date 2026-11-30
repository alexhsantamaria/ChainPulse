"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function RegistroIncidenteForm({ cadenas }: { cadenas: { id: string; nombre: string }[] }) {
  const router = useRouter();
  const [cadenaId, setCadenaId] = useState(cadenas[0]?.id ?? "");
  const [referencia, setReferencia] = useState("");
  const [titulo, setTitulo] = useState("");
  const [ocurrioEn, setOcurrioEn] = useState("");
  const [interrumpioEn, setInterrumpioEn] = useState("");
  const [detectadoEn, setDetectadoEn] = useState("");
  const [decididoEn, setDecididoEn] = useState("");
  const [recuperadoEn, setRecuperadoEn] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    if (!cadenaId || !referencia.trim() || !titulo.trim() || !ocurrioEn) {
      setError("Completá todos los campos obligatorios.");
      return;
    }
    setGuardando(true);
    try {
      const respuesta = await fetch("/api/incidentes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cadenaId,
          referencia,
          titulo,
          ocurrioEn: new Date(ocurrioEn).toISOString(),
          interrumpioEn: interrumpioEn ? new Date(interrumpioEn).toISOString() : null,
          detectadoEn: detectadoEn ? new Date(detectadoEn).toISOString() : null,
          decididoEn: decididoEn ? new Date(decididoEn).toISOString() : null,
          recuperadoEn: recuperadoEn ? new Date(recuperadoEn).toISOString() : null,
        }),
      });
      const cuerpo = (await respuesta.json()) as { ok?: boolean; error?: string };
      if (!respuesta.ok || !cuerpo.ok) {
        setError(cuerpo.error === "REFERENCIA_DUPLICADA" ? "Ya existe esa referencia en la cadena." : "No se pudo registrar el incidente.");
        return;
      }
      setReferencia("");
      setTitulo("");
      setOcurrioEn("");
      setInterrumpioEn("");
      setDetectadoEn("");
      setDecididoEn("");
      setRecuperadoEn("");
      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-3 rounded border border-slate-200 p-4">
      <label className="grid gap-1 text-sm">
        Cadena
        <select value={cadenaId} onChange={(e) => setCadenaId(e.target.value)} className="rounded border p-2">
          {cadenas.map((cadena) => <option key={cadena.id} value={cadena.id}>{cadena.nombre}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Referencia estable<input value={referencia} onChange={(e) => setReferencia(e.target.value)} maxLength={120} className="rounded border p-2" /></label>
      <label className="grid gap-1 text-sm">Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={240} className="rounded border p-2" /></label>
      <label className="grid gap-1 text-sm">Ocurrencia<input type="datetime-local" value={ocurrioEn} onChange={(e) => setOcurrioEn(e.target.value)} className="rounded border p-2" /></label>
      <fieldset className="grid gap-3 rounded border border-slate-200 p-3">
        <legend className="px-1 text-sm font-medium">Línea temporal (opcional al crear)</legend>
        <label className="grid gap-1 text-sm">Interrupción<input type="datetime-local" value={interrumpioEn} onChange={(e) => setInterrumpioEn(e.target.value)} className="rounded border p-2" /></label>
        <label className="grid gap-1 text-sm">Detección<input type="datetime-local" value={detectadoEn} onChange={(e) => setDetectadoEn(e.target.value)} className="rounded border p-2" /></label>
        <label className="grid gap-1 text-sm">Decisión<input type="datetime-local" value={decididoEn} onChange={(e) => setDecididoEn(e.target.value)} className="rounded border p-2" /></label>
        <label className="grid gap-1 text-sm">Recuperación<input type="datetime-local" value={recuperadoEn} onChange={(e) => setRecuperadoEn(e.target.value)} className="rounded border p-2" /></label>
      </fieldset>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button disabled={guardando} className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{guardando ? "Guardando…" : "Registrar incidente"}</button>
    </form>
  );
}
