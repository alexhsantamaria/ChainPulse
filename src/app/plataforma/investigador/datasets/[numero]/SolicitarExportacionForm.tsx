// Componente — solicita una exportacion CSV/JSON de un dataset
// (Incremento 6, PR9, alcance #4). POST /api/research/datasets/
// [version]/export (PR6/PR7): content-type explicito (lo exige
// validarSolicitudEscrituraPlataforma) + header Idempotency-Key
// obligatorio (PR6, validarClaveIdempotencia).
//
// "Idempotency-Key estable por intento": la clave se genera UNA SOLA VEZ
// por "intento" -- entendido como el ciclo de vida de ESTE componente
// montado (useState perezoso, nunca recalculado en cada render). Un
// reintento del MISMO envio (p.ej. tras un error de red, sin cambiar
// propósito/formato) reusa la MISMA clave a proposito -- eso es
// exactamente lo que hace que ese reintento sea idempotente en el
// servidor (PR6). Solo se genera una clave NUEVA despues de una creacion
// o reutilizacion EXITOSA, porque a partir de ahi cualquier envio
// siguiente es, por definicion, un intento distinto.
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  interpretarRespuestaSolicitudExportacion,
  type ResultadoSolicitudInterpretado,
} from "./interpretarRespuestaSolicitudExportacion";

const FORMATOS = ["CSV", "JSON"] as const;

function generarClaveIdempotencia(): string {
  return crypto.randomUUID();
}

export default function SolicitarExportacionForm({ numeroDataset }: { numeroDataset: number }) {
  const [proposito, setProposito] = useState("");
  const [formato, setFormato] = useState<(typeof FORMATOS)[number]>("CSV");
  const [claveIdempotencia, setClaveIdempotencia] = useState(generarClaveIdempotencia);
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoSolicitudInterpretado | null>(null);

  async function handleSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setResultado(null);
    setCargando(true);

    // try/catch/finally -- mismo criterio que CrearCuestionarioForm.tsx/
    // PublicarRetirarPanel.tsx: un fallo de RED (fetch() rechaza, no una
    // respuesta HTTP de error) nunca debe dejar el boton trabado ni la
    // promesa sin manejar. Nunca se expone el detalle crudo del error.
    try {
      const respuesta = await fetch(`/api/research/datasets/${numeroDataset}/export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": claveIdempotencia,
        },
        body: JSON.stringify({ formato, proposito }),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      const interpretado = interpretarRespuestaSolicitudExportacion(respuesta.status, cuerpo);
      setResultado(interpretado);

      if (interpretado.tipo !== "error") {
        // Intento terminado con exito -- el PROXIMO envio (si lo hay) es
        // un intento distinto, le corresponde una clave nueva.
        setClaveIdempotencia(generarClaveIdempotencia());
      }
    } catch {
      setResultado({ tipo: "error", mensaje: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded border border-slate-200 p-4">
      <h3 className="text-sm font-medium text-slate-700">Solicitar exportación</h3>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <fieldset disabled={cargando} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm" htmlFor="solicitud-formato">
            Formato
            <select
              id="solicitud-formato"
              value={formato}
              onChange={(e) => setFormato(e.target.value as (typeof FORMATOS)[number])}
              className="rounded border border-slate-300 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {FORMATOS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm" htmlFor="solicitud-proposito">
            Propósito (obligatorio, hasta 500 caracteres)
            <textarea
              id="solicitud-proposito"
              required
              maxLength={500}
              value={proposito}
              onChange={(e) => setProposito(e.target.value)}
              className="min-h-20 rounded border border-slate-300 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            />
          </label>

          <button
            type="submit"
            disabled={proposito.trim().length === 0}
            className="self-start rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {cargando ? "Enviando..." : "Solicitar exportación"}
          </button>
        </fieldset>
      </form>

      <div aria-live="polite" className="text-sm">
        {resultado?.tipo === "error" && (
          <p role="alert" className="text-red-600">
            {resultado.mensaje}
          </p>
        )}
        {resultado && resultado.tipo !== "error" && (
          <div className="text-emerald-700">
            <p>
              {resultado.tipo === "creada"
                ? "Solicitud creada."
                : "Ya existía una solicitud idéntica pendiente — se reutilizó, no se creó una nueva."}
            </p>
            <p>
              Estado actual: <strong>{resultado.solicitud.estado}</strong>. Nunca se afirma que el archivo esté listo
              hasta que el estado sea <code>COMPLETADA</code>.{" "}
              <Link href="/plataforma/investigador/solicitudes" className="underline">
                Ver en Mis solicitudes
              </Link>
              .
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
