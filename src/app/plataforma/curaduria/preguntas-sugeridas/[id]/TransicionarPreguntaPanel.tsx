// Componente — P1 (flujo seguro de PreguntaSugerida): transición de
// estado para CURADOR_METODOLOGICO. Mismo patron EXACTO que
// PublicarRetirarPanel.tsx (rf20/versiones/[versionId]) y SolicitudCard.tsx
// (investigador/solicitudes): try/catch/finally alrededor del fetch,
// boton deshabilitado durante la operacion, región aria-live="polite"
// para el mensaje de resultado, router.refresh() tras un exito para que
// el Server Component padre vuelva a leer el estado actual desde la
// base (nunca se asume el nuevo estado en el cliente sin refetch).
//
// Correccion de ronda de revision (2026-12-13): la auditoria afirmaba
// "foco gestionado al resultado de una transicion" pero el componente
// solo actualizaba una region viva, sin mover el foco del teclado. El
// nodo del mensaje ahora es permanente (nunca se desmonta), recibe
// tabIndex={-1} para ser enfocable programaticamente sin entrar en el
// orden de tabulacion normal, y un useEffect lo enfoca cada vez que
// aparece un resultado (exito o error) -- asi un usuario de lector de
// pantalla o navegacion por teclado llega directo al mensaje sin tener
// que buscarlo.
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ESTADOS_PREGUNTA_SUGERIDA, type EstadoPreguntaSugerida } from "@/domain/investigacion/seguimientoPregunta";

const ETIQUETA_MOTIVO: Record<string, string> = {
  PREGUNTA_NO_ENCONTRADA: "La pregunta ya no existe o no es accesible.",
  TRANSICION_INVALIDA: "Ese ya es el estado actual de la pregunta.",
  CONFLICTO_CONCURRENCIA: "Otra persona cambió el estado de esta pregunta justo ahora. Recargá e intentá de nuevo.",
};

export default function TransicionarPreguntaPanel({ id, estadoActual }: { id: string; estadoActual: string }) {
  const router = useRouter();
  const [estadoNuevo, setEstadoNuevo] = useState<EstadoPreguntaSugerida>(
    (ESTADOS_PREGUNTA_SUGERIDA.find((estado) => estado !== estadoActual) ?? ESTADOS_PREGUNTA_SUGERIDA[0]) as EstadoPreguntaSugerida,
  );
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mensaje) {
      mensajeRef.current?.focus();
    }
  }, [mensaje]);

  async function transicionar() {
    setMensaje(null);
    setEnviando(true);
    try {
      const respuesta = await fetch(`/api/plataforma/preguntas-sugeridas/${id}/transicion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estadoNuevo }),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !cuerpo?.ok) {
        const motivo = cuerpo?.error as string | undefined;
        setMensaje({ tipo: "error", texto: (motivo && ETIQUETA_MOTIVO[motivo]) ?? `No se pudo transicionar (HTTP ${respuesta.status}).` });
        return;
      }
      setMensaje({ tipo: "info", texto: `Transición aplicada: ${cuerpo.pregunta.estadoAnterior} → ${cuerpo.pregunta.estadoNuevo}.` });
      router.refresh();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">Transicionar estado</h3>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="estado-nuevo" className="text-sm text-slate-700">
            Nuevo estado
          </label>
          <select
            id="estado-nuevo"
            value={estadoNuevo}
            disabled={enviando}
            onChange={(evento) => setEstadoNuevo(evento.target.value as EstadoPreguntaSugerida)}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {ESTADOS_PREGUNTA_SUGERIDA.map((estado) => (
              <option key={estado} value={estado}>
                {estado}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={transicionar}
          disabled={enviando || estadoNuevo === estadoActual}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando ? "Transicionando..." : "Confirmar transición"}
        </button>
      </div>

      <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
        {mensaje && (
          <p role={mensaje.tipo === "error" ? "alert" : "status"} className={mensaje.tipo === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
            {mensaje.texto}
          </p>
        )}
      </div>
    </div>
  );
}
