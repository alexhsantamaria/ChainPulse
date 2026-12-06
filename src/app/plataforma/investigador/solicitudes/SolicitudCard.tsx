// Componente — una solicitud de exportacion propia, con su estado y las
// acciones que el contrato actual permite (Incremento 6, PR9, alcance
// #5/#6/#7).
"use client";

import { useState } from "react";
import type { SolicitudExportacionListada } from "@/infra/investigacion/listadosInvestigador";
import {
  interpretarRespuestaCancelacion,
  interpretarRespuestaConsultaSolicitud,
  interpretarRespuestaDescarga,
} from "./interpretarRespuestasSolicitud";

const ESTADOS_CANCELABLES = new Set(["PENDIENTE", "PROCESANDO"]);

const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE: "Pendiente",
  PROCESANDO: "Procesando",
  COMPLETADA: "Completada",
  FALLIDA: "Fallida",
  EXPIRADA: "Expirada",
  CANCELADA: "Cancelada",
};

type Accion = "actualizar" | "cancelar" | "descargar" | null;

export default function SolicitudCard({ solicitud }: { solicitud: SolicitudExportacionListada }) {
  const [estadoActual, setEstadoActual] = useState(solicitud.estado);
  const [accionEnCurso, setAccionEnCurso] = useState<Accion>(null);
  const [mensaje, setMensaje] = useState<{ tipo: "error" | "info"; texto: string } | null>(null);

  const cancelable = ESTADOS_CANCELABLES.has(estadoActual);
  const descargable = estadoActual === "COMPLETADA";

  async function actualizarEstado() {
    setMensaje(null);
    setAccionEnCurso("actualizar");
    try {
      const respuesta = await fetch(`/api/research/exports/${solicitud.id}`);
      const cuerpo = await respuesta.json().catch(() => null);
      const interpretado = interpretarRespuestaConsultaSolicitud(respuesta.status, cuerpo);
      if (interpretado.tipo === "error") {
        setMensaje({ tipo: "error", texto: interpretado.mensaje });
        return;
      }
      setEstadoActual(interpretado.solicitud.estado);
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setAccionEnCurso(null);
    }
  }

  async function cancelar() {
    setMensaje(null);
    setAccionEnCurso("cancelar");
    try {
      const respuesta = await fetch(`/api/research/exports/${solicitud.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const cuerpo = await respuesta.json().catch(() => null);
      const interpretado = interpretarRespuestaCancelacion(respuesta.status, cuerpo);
      if (interpretado.tipo === "error") {
        setMensaje({ tipo: "error", texto: interpretado.mensaje });
        return;
      }
      setEstadoActual(interpretado.solicitud.estado);
      setMensaje({ tipo: "info", texto: "Solicitud cancelada." });
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setAccionEnCurso(null);
    }
  }

  async function descargar() {
    setMensaje(null);
    setAccionEnCurso("descargar");
    try {
      const respuesta = await fetch(`/api/research/exports/${solicitud.id}/download`);
      const cuerpo = await respuesta.json().catch(() => null);
      const interpretado = interpretarRespuestaDescarga(respuesta.status, cuerpo);
      if (interpretado.tipo === "error") {
        setMensaje({ tipo: "error", texto: interpretado.mensaje });
        return;
      }
      // La URL firmada se consume UNA SOLA VEZ, aca mismo, para iniciar la
      // descarga de inmediato -- nunca se guarda en localStorage/
      // sessionStorage/cookies, nunca en estado de React (persistido ni
      // de otro tipo), nunca en un log ni en un console.*.
      window.location.assign(interpretado.url);
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo conectar. Revisá tu conexión e intentá de nuevo." });
    } finally {
      setAccionEnCurso(null);
    }
  }

  return (
    <li className="flex flex-col gap-2 rounded border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-sm text-slate-500">
            Solicitud {solicitud.id} · dataset v{solicitud.datasetVersionNumero}
          </p>
          <p className="text-sm text-slate-700">
            {solicitud.formato} · creada el {new Date(solicitud.createdAt).toLocaleDateString("es-PE")}
          </p>
        </div>
        <span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700">
          {ETIQUETA_ESTADO[estadoActual] ?? estadoActual}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={actualizarEstado}
          disabled={accionEnCurso !== null}
          className="rounded border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {accionEnCurso === "actualizar" ? "Actualizando..." : "Actualizar estado"}
        </button>

        {cancelable && (
          <button
            type="button"
            onClick={cancelar}
            disabled={accionEnCurso !== null}
            className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {accionEnCurso === "cancelar" ? "Cancelando..." : "Cancelar"}
          </button>
        )}

        {descargable && (
          <button
            type="button"
            onClick={descargar}
            disabled={accionEnCurso !== null}
            className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {accionEnCurso === "descargar" ? "Preparando descarga..." : "Descargar"}
          </button>
        )}
      </div>

      <div aria-live="polite">
        {mensaje && (
          <p role={mensaje.tipo === "error" ? "alert" : "status"} className={mensaje.tipo === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}>
            {mensaje.texto}
          </p>
        )}
      </div>
    </li>
  );
}
