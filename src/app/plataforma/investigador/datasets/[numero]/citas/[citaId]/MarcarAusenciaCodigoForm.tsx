// Componente -- I6-25 "casos negativos" (matriz v12 S14.2, decision de
// Alex via AskUserQuestion): formulario para que el investigador
// registre EXPLICITAMENTE que ninguno de los codigos del catalogo
// aplica a esta cita. POST /api/research/datasets/[version]/citas/
// [citaId]/sin-codigo-aplicable con `{ notas? }` -- nunca envia un
// `etiqueta`, esta accion nunca asigna un codigo.
//
// Accion deliberadamente separada de CodificarCitaForm (no un toggle
// dentro del mismo formulario): son dos decisiones distintas del
// investigador ("este codigo aplica" vs. "ninguno aplica"), cada una
// con su propio endpoint y su propia tabla -- mismo patron de
// foco/aria-live/disabled-durante-envio que ese componente.
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const ETIQUETA_MOTIVO: Record<string, string> = {
  CITA_NO_DISPONIBLE: "Esta cita ya no está disponible (puede haber sido rechazada en una nueva revisión).",
  AUSENCIA_YA_REGISTRADA: "Ya registraste antes que ningún código aplica a esta cita.",
};

export default function MarcarAusenciaCodigoForm({
  numeroDataset,
  citaId,
  yaMarcadaSinCodigo,
}: {
  numeroDataset: number;
  citaId: string;
  yaMarcadaSinCodigo: boolean;
}) {
  const router = useRouter();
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
    setEnviando(true);
    try {
      const respuesta = await fetch(
        `/api/research/datasets/${numeroDataset}/citas/${citaId}/sin-codigo-aplicable`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(notas.trim() ? { notas: notas.trim() } : {}),
        },
      );
      const cuerpo = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !cuerpo?.ok) {
        const motivo = cuerpo?.error as string | undefined;
        setMensaje({ tipo: "error", texto: (motivo && ETIQUETA_MOTIVO[motivo]) ?? `No se pudo guardar (HTTP ${respuesta.status}).` });
        return;
      }
      setMensaje({ tipo: "info", texto: "Registrado: ningún código aplica a esta cita." });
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
      <h3 className="text-sm font-medium text-slate-700">Ningún código aplica</h3>
      <p className="text-xs text-slate-500">
        Usá esto cuando revisaste el catálogo de códigos y ninguno describe esta cita —
        distinto de dejarla sin revisar.
      </p>

      {yaMarcadaSinCodigo && (
        <p className="text-xs text-slate-500">
          Ya registraste esta decisión para esta cita — podés volver a registrarla si querés
          dejar una nota nueva, pero no es necesario.
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="notas-ausencia" className="text-sm text-slate-700">
          Notas (opcional)
        </label>
        <textarea
          id="notas-ausencia"
          value={notas}
          disabled={enviando}
          onChange={(evento) => setNotas(evento.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="Por qué ningún código aplica (opcional)."
          className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        />
      </div>

      <button
        type="submit"
        disabled={enviando}
        className="w-fit rounded border border-slate-400 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      >
        {enviando ? "Guardando..." : "Marcar que ningún código aplica"}
      </button>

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
