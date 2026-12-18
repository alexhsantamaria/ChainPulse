// Componente — I6-19 (matriz v12 S14.2 "Confirmacion o contradiccion
// posterior"): formulario de seguimiento para INVESTIGADOR sobre POST
// /api/follow-ups (ya existia desde antes de esta sesion -- este
// componente es la pantalla que faltaba para usarlo de verdad, no un
// endpoint nuevo).
//
// Alcance DELIBERADAMENTE acotado al literal de I6-19: solo `nota`
// (obligatoria) + `veredicto` (opcional, CONFIRMA/CONTRADICE) -- nunca
// se expone aca un selector de `estadoNuevo`. El endpoint SI acepta
// estadoNuevo (PR6 original: un investigador puede pedir una transicion
// de PreguntaSugerida.estado), pero esa es una superficie distinta,
// ortogonal al veredicto, que haria que este formulario mezclara dos
// decisiones de producto diferentes en un solo control. Queda fuera de
// este build -- ver nota de alcance en la entrega.
//
// Nunca usa router.refresh(): a diferencia de TransicionarCitaPanel
// (una cita pasa a un estado terminal y la pagina debe reflejarlo), una
// PreguntaSugerida APROBADA sigue APROBADA despues de un seguimiento --
// nada en esta pagina cambia visualmente salvo el propio mensaje de
// confirmacion, y el formulario se limpia para permitir otro
// seguimiento mas tarde (append-only, multiples seguimientos permitidos
// para la misma pregunta).
"use client";

import { useEffect, useRef, useState } from "react";
import { fetchJsonSeguro, type RespuestaApiBase } from "@/infra/http/fetchJsonSeguro";

type Veredicto = "CONFIRMA" | "CONTRADICE" | "";

const ETIQUETA_MOTIVO: Record<string, string> = {
  PREGUNTA_NO_ENCONTRADA: "Esta pregunta sugerida ya no existe o no es accesible.",
  CUERPO_INVALIDO: "La nota no puede estar vacía y no puede superar los 2000 caracteres.",
};

interface RespuestaFollowUp extends RespuestaApiBase {
  seguimiento?: { id: string; veredicto: Veredicto | null };
}

export default function RegistrarSeguimientoForm({ preguntaSugeridaId }: { preguntaSugeridaId: string }) {
  const [nota, setNota] = useState("");
  const [veredicto, setVeredicto] = useState<Veredicto>("");
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mensaje) mensajeRef.current?.focus();
  }, [mensaje]);

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (nota.trim().length === 0) return;

    setMensaje(null);
    setEnviando(true);
    const resultado = await fetchJsonSeguro<RespuestaFollowUp>("/api/follow-ups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        preguntaSugeridaId,
        nota: nota.trim(),
        ...(veredicto ? { veredicto } : {}),
      }),
    });
    setEnviando(false);

    if (!resultado.ok) {
      const motivo = resultado.error;
      setMensaje({
        tipo: "error",
        texto:
          (motivo && ETIQUETA_MOTIVO[motivo]) ??
          (motivo === "ERROR_RED"
            ? "No se pudo conectar. Revisá tu conexión e intentá de nuevo."
            : "No se pudo registrar el seguimiento. Intentá de nuevo."),
      });
      return;
    }

    setMensaje({ tipo: "info", texto: "Seguimiento registrado." });
    setNota("");
    setVeredicto("");
  }

  return (
    <form
      onSubmit={enviar}
      aria-labelledby="titulo-seguimiento"
      className="flex flex-col gap-3 rounded border border-slate-200 p-4"
    >
      <h3 id="titulo-seguimiento" className="text-sm font-medium text-slate-700">
        Registrar seguimiento
      </h3>
      <p className="text-xs text-slate-500">
        Si una evaluación posterior confirmó o contradijo la hipótesis detrás de esta sugerencia, dejalo
        registrado acá. Podés enviar más de un seguimiento a lo largo del tiempo para la misma pregunta.
      </p>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-slate-700">Nota</span>
        <textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          required
          maxLength={2000}
          rows={4}
          className="rounded border border-slate-300 px-3 py-2 text-sm"
          placeholder="Qué observaste y por qué confirma o contradice la hipótesis (opcional)."
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-slate-700">Veredicto (opcional)</span>
        <select
          value={veredicto}
          onChange={(e) => setVeredicto(e.target.value as Veredicto)}
          className="rounded border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">— sin veredicto —</option>
          <option value="CONFIRMA">Confirma la hipótesis</option>
          <option value="CONTRADICE">Contradice la hipótesis</option>
        </select>
      </label>

      <div>
        <button
          type="submit"
          disabled={enviando || nota.trim().length === 0}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando ? "Registrando..." : "Registrar seguimiento"}
        </button>
      </div>

      <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
        {mensaje && (
          <p
            role={mensaje.tipo === "error" ? "alert" : "status"}
            className={mensaje.tipo === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}
          >
            {mensaje.texto}
          </p>
        )}
      </div>
    </form>
  );
}
