// Componente — I6-24/I6-25, capa 5 (+ I6-25 "notas", 2026-12-16): formulario
// de codificacion para INVESTIGADOR. POST /api/research/datasets/[version]/
// citas/[citaId]/codigos con `{ etiqueta, notas? }` -- `origen` nunca se
// envia desde acá (ver cabecera de esa ruta API): el campo etiqueta se
// precarga con la sugerida por el motor deterministico (capa 2) cuando hay
// una, pero el investigador puede editarla libremente antes de enviar, y el
// servidor recalcula `origen` comparando lo que finalmente se resuelve
// contra esa misma sugerencia -- esta UI nunca afirma "acepté la
// sugerencia", solo manda el texto final. `notas` es SIEMPRE opcional -- se
// omite del body por completo si queda vacio tras trim (nunca se envia
// como cadena vacia).
//
// Mismo patron de foco/aria-live/disabled-durante-envio que
// TransicionarPreguntaPanel.tsx / SolicitarExportacionForm.tsx.
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface Sugerencia {
  readonly codigoId: string;
  readonly etiqueta: string;
  readonly citaIdMasParecida: string;
  readonly similitud: number;
}

const ETIQUETA_MOTIVO: Record<string, string> = {
  CITA_NO_DISPONIBLE: "Esta cita ya no está disponible (puede haber sido rechazada en una nueva revisión).",
  CODIGO_YA_ASIGNADO: "Ese código ya está asignado a esta cita.",
};

const ETIQUETA_ORIGEN: Record<string, string> = {
  SUGERENCIA_ACEPTADA: "se aceptó la sugerencia del sistema tal cual.",
  SUGERENCIA_EDITADA: "se editó la etiqueta sugerida antes de guardar.",
  MANUAL: "se codificó manualmente (sin sugerencia aplicable).",
};

export default function CodificarCitaForm({
  numeroDataset,
  citaId,
  yaCodificada,
  sugerencia,
}: {
  numeroDataset: number;
  citaId: string;
  yaCodificada: boolean;
  sugerencia: Sugerencia | null;
}) {
  const router = useRouter();
  const [etiqueta, setEtiqueta] = useState(sugerencia?.etiqueta ?? "");
  // I6-25 ("notas", matriz v12 S14.2): opcional, se limpia junto con el
  // resto del formulario tras un envio exitoso -- cada asignacion tiene
  // su PROPIA nota (append-only, igual que el resto de esta tabla), asi
  // que no tiene sentido dejar el texto cargado para la proxima.
  const [notas, setNotas] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mensaje) mensajeRef.current?.focus();
  }, [mensaje]);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setMensaje(null);

    if (etiqueta.trim().length === 0) {
      setMensaje({ tipo: "error", texto: "La etiqueta del código no puede quedar vacía." });
      return;
    }

    setEnviando(true);
    try {
      const respuesta = await fetch(`/api/research/datasets/${numeroDataset}/citas/${citaId}/codigos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ etiqueta, ...(notas.trim() ? { notas: notas.trim() } : {}) }),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !cuerpo?.ok) {
        const motivo = cuerpo?.error as string | undefined;
        setMensaje({ tipo: "error", texto: (motivo && ETIQUETA_MOTIVO[motivo]) ?? `No se pudo guardar (HTTP ${respuesta.status}).` });
        return;
      }
      const origen = cuerpo.asignacion?.origen as string | undefined;
      setMensaje({
        tipo: "info",
        texto: `Código "${cuerpo.asignacion.etiqueta}" asignado — ${(origen && ETIQUETA_ORIGEN[origen]) ?? ""}`,
      });
      setNotas("");
      router.refresh();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">Asignar código</h3>

      {yaCodificada && (
        <p className="text-xs text-slate-500">
          Esta cita ya tiene al menos un código asignado — podés agregar otro adicional.
        </p>
      )}

      {sugerencia && (
        <p className="rounded bg-slate-50 p-2 text-xs text-slate-600">
          Sugerencia del sistema: <span className="font-medium">{sugerencia.etiqueta}</span> (similitud con
          otra cita ya codificada: {Math.round(sugerencia.similitud * 100)}%). Podés aceptarla tal cual o
          editarla antes de guardar.
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="etiqueta-codigo" className="text-sm text-slate-700">
            Etiqueta del código
          </label>
          <input
            id="etiqueta-codigo"
            type="text"
            value={etiqueta}
            disabled={enviando}
            onChange={(evento) => setEtiqueta(evento.target.value)}
            maxLength={80}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={enviando}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando ? "Guardando..." : "Guardar código"}
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="notas-codigo" className="text-sm text-slate-700">
          Notas (opcional)
        </label>
        <textarea
          id="notas-codigo"
          value={notas}
          disabled={enviando}
          onChange={(evento) => setNotas(evento.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="Contexto adicional sobre por qué asignaste este código (opcional)."
          className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        />
      </div>

      <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
        {mensaje && (
          <p role={mensaje.tipo === "error" ? "alert" : "status"} className={mensaje.tipo === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
            {mensaje.texto}
          </p>
        )}
      </div>
    </form>
  );
}
