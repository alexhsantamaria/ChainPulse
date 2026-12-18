// Componente — I6-24/I6-25, capa 5: aprobar/rechazar para
// CURADOR_METODOLOGICO. A diferencia de TransicionarPreguntaPanel.tsx
// (PreguntaSugerida tiene varios estados intermedios, asi que ese panel
// usa un <select>), CitaCualitativa solo admite DOS destinos desde
// PENDIENTE_REVISION (PUBLICADA/RECHAZADA, ambos terminales) -- la UI
// refleja esa restriccion con dos botones explicitos en vez de un
// selector + confirmar, para que la decision binaria sea obvia de un
// vistazo. Mismo patron de foco/aria-live que el resto del modulo.
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const ETIQUETA_MOTIVO: Record<string, string> = {
  CITA_NO_ENCONTRADA: "La cita ya no existe o no es accesible.",
  TRANSICION_INVALIDA: "Esta cita ya fue revisada (publicada o rechazada) -- esa decisión no se puede deshacer por acá.",
  CONFLICTO_CONCURRENCIA: "Otra persona cambió el estado de esta cita justo ahora. Recargá e intentá de nuevo.",
};

export default function TransicionarCitaPanel({ id }: { id: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState<"PUBLICADA" | "RECHAZADA" | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mensaje) mensajeRef.current?.focus();
  }, [mensaje]);

  async function transicionar(estadoNuevo: "PUBLICADA" | "RECHAZADA") {
    setMensaje(null);
    setEnviando(estadoNuevo);
    try {
      const respuesta = await fetch(`/api/plataforma/citas-cualitativas/${id}/transicion`, {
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
      setMensaje({ tipo: "info", texto: `Transición aplicada: ${cuerpo.cita.estadoAnterior} → ${cuerpo.cita.estadoNuevo}.` });
      router.refresh();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setEnviando(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">Decisión de curaduría</h3>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => transicionar("PUBLICADA")}
          disabled={enviando !== null}
          className="rounded bg-emerald-700 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando === "PUBLICADA" ? "Publicando..." : "Aprobar y publicar"}
        </button>
        <button
          type="button"
          onClick={() => transicionar("RECHAZADA")}
          disabled={enviando !== null}
          className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando === "RECHAZADA" ? "Rechazando..." : "Rechazar"}
        </button>
      </div>
      <p className="text-xs text-slate-500">Ambas decisiones son definitivas: no se puede volver a PENDIENTE_REVISION por acá.</p>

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
