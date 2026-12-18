// Componente — I6-24/I6-25, capa 5: edicion de texto/segmento para
// CURADOR_METODOLOGICO. Solo se renderiza (ver page.tsx) mientras la cita
// sigue PENDIENTE_REVISION -- el propio PATCH tambien lo exige del lado
// servidor (editarCitaCualitativaCurador, infra), asi que esto es una
// conveniencia de UX, nunca el unico control.
//
// Mismo patron de foco/aria-live/disabled-durante-envio que
// TransicionarPreguntaPanel.tsx. PATCH reenvia el estado COMPLETO
// (texto + segmento) en cada llamada -- mismo criterio "fallar cerrado"
// que editarCitaCualitativaSchema (dominio): nunca un merge parcial
// silencioso.
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { DIMENSIONES_SEGMENTO_CITA, type DimensionSegmentoCita } from "@/domain/investigacion/segmentoCitaCualitativa";

const ETIQUETA_DIMENSION: Record<DimensionSegmentoCita, string> = {
  pais: "País",
  sector: "Sector",
  tecnologia: "Tecnología",
  periodo: "Periodo",
};

const ETIQUETA_MOTIVO: Record<string, string> = {
  CITA_NO_ENCONTRADA: "La cita ya no existe o no es accesible.",
  CITA_NO_EDITABLE: "Esta cita ya fue revisada (publicada o rechazada) y ya no se puede editar. Recargá la página.",
};

export default function EditarCitaPanel({
  id,
  textoInicial,
  dimensionInicial,
  valorInicial,
}: {
  id: string;
  textoInicial: string;
  dimensionInicial: DimensionSegmentoCita | null;
  valorInicial: string | null;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState(textoInicial);
  const [dimension, setDimension] = useState<DimensionSegmentoCita | "">(dimensionInicial ?? "");
  const [valor, setValor] = useState(valorInicial ?? "");
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mensaje) mensajeRef.current?.focus();
  }, [mensaje]);

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setMensaje(null);

    if (dimension !== "" && valor.trim().length === 0) {
      setMensaje({ tipo: "error", texto: "Si elegís una dimensión, el valor del segmento no puede quedar vacío." });
      return;
    }

    setEnviando(true);
    try {
      const respuesta = await fetch(`/api/plataforma/citas-cualitativas/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          textoRedactado: texto,
          dimensionSegmento: dimension === "" ? null : dimension,
          valorSegmento: dimension === "" ? null : valor.trim(),
        }),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !cuerpo?.ok) {
        const motivo = cuerpo?.error as string | undefined;
        setMensaje({ tipo: "error", texto: (motivo && ETIQUETA_MOTIVO[motivo]) ?? `No se pudo guardar (HTTP ${respuesta.status}).` });
        return;
      }
      setMensaje({ tipo: "info", texto: "Cambios guardados." });
      router.refresh();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">Editar texto y segmento</h3>

      <div className="flex flex-col gap-1">
        <label htmlFor="texto-redactado" className="text-sm text-slate-700">
          Texto redactado
        </label>
        <textarea
          id="texto-redactado"
          value={texto}
          disabled={enviando}
          onChange={(evento) => setTexto(evento.target.value)}
          rows={4}
          maxLength={2000}
          className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="dimension-segmento" className="text-sm text-slate-700">
            Dimensión de segmento (opcional)
          </label>
          <select
            id="dimension-segmento"
            value={dimension}
            disabled={enviando}
            onChange={(evento) => setDimension(evento.target.value as DimensionSegmentoCita | "")}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <option value="">Ninguna</option>
            {DIMENSIONES_SEGMENTO_CITA.map((d) => (
              <option key={d} value={d}>
                {ETIQUETA_DIMENSION[d]}
              </option>
            ))}
          </select>
        </div>

        {dimension !== "" && (
          <div className="flex flex-col gap-1">
            <label htmlFor="valor-segmento" className="text-sm text-slate-700">
              Valor del segmento
            </label>
            <input
              id="valor-segmento"
              type="text"
              value={valor}
              disabled={enviando}
              onChange={(evento) => setValor(evento.target.value)}
              maxLength={120}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {enviando ? "Guardando..." : "Guardar cambios"}
        </button>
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
