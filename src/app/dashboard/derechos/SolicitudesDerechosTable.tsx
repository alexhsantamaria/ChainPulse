"use client";

// Componente -- RF24 (derechos ARCO / Ley 29733), PR-D: UI admin minima
// del canal SOLICITUD_SOPORTE. Lista las SolicitudDerechos en estado
// PENDIENTE (pasadas por la Server Component padre, ya que requiere el
// cliente base `prisma`, no disponible en el navegador) y permite
// resolver cada una invocando /api/admin/derechos/procesar-manual
// (via resolverSolicitudSoporte()).
//
// A diferencia del formulario publico (SolicitudDerechosForm), aqui SI
// se muestra el resultado real ("procesada": true/false) porque es un
// canal autenticado e interno, no el embudo publico anonimo -- la regla
// anti-enumeracion de la Seccion 15 no aplica aqui.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { resolverSolicitudSoporte } from "@/lib/derechos/api";

export interface SolicitudPendiente {
  id: string;
  evaluacionExpresV2Id: string;
  tipo: string;
  alcanceRetiro: string | null;
  createdAt: string;
  expiraEn: string;
}

const ETIQUETAS_TIPO: Record<string, string> = {
  RETIRO_CONSENTIMIENTO: "Retiro de consentimiento",
  ELIMINACION_CONTACTO: "Eliminación de contacto",
  RETIRO_Y_ELIMINACION: "Retiro y eliminación",
};

const ETIQUETAS_ALCANCE: Record<string, string> = {
  DIAGNOSTICO: "Diagnóstico",
  INVESTIGACION: "Investigación",
  AMBAS_FINALIDADES: "Ambas finalidades",
};

type EstadoFila = { fase: "inactivo" } | { fase: "enviando" } | { fase: "resuelta"; procesada: boolean } | { fase: "error"; error: string };

function formatearFecha(iso: string): string {
  return new Date(iso).toLocaleString("es-PE");
}

export default function SolicitudesDerechosTable({
  solicitudes,
  canalHabilitado,
}: {
  solicitudes: SolicitudPendiente[];
  canalHabilitado: boolean;
}) {
  const router = useRouter();
  const [estados, setEstados] = useState<Record<string, EstadoFila>>({});

  async function resolver(id: string) {
    setEstados((previo) => ({ ...previo, [id]: { fase: "enviando" } }));
    const resultado = await resolverSolicitudSoporte(id);
    if (resultado.ok) {
      setEstados((previo) => ({ ...previo, [id]: { fase: "resuelta", procesada: resultado.procesada } }));
      router.refresh();
    } else {
      setEstados((previo) => ({ ...previo, [id]: { fase: "error", error: resultado.error } }));
    }
  }

  if (solicitudes.length === 0) {
    return <p className="text-sm text-slate-500">No hay solicitudes pendientes.</p>;
  }

  return (
    <ul className="divide-y rounded border">
      {solicitudes.map((solicitud) => {
        const estado = estados[solicitud.id] ?? { fase: "inactivo" as const };
        const resolviendo = estado.fase === "enviando";
        const yaResuelta = estado.fase === "resuelta";
        return (
          <li key={solicitud.id} className="flex flex-col gap-2 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div>
                <strong>{ETIQUETAS_TIPO[solicitud.tipo] ?? solicitud.tipo}</strong>
                {solicitud.alcanceRetiro ? ` · ${ETIQUETAS_ALCANCE[solicitud.alcanceRetiro] ?? solicitud.alcanceRetiro}` : null}
              </div>
              <div className="text-xs text-slate-500">
                Solicitud {solicitud.id} · Evaluación {solicitud.evaluacionExpresV2Id}
              </div>
              <div className="text-xs text-slate-500">
                Creada {formatearFecha(solicitud.createdAt)} · Expira {formatearFecha(solicitud.expiraEn)}
              </div>
              <div aria-live="polite" aria-atomic="true" className="text-xs">
                {estado.fase === "resuelta" ? (
                  <span role="status" className={estado.procesada ? "text-emerald-700" : "text-amber-700"}>
                    {estado.procesada
                      ? "Resuelta."
                      : "La función no encontró nada que aplicar (ya resuelta, cancelada o expirada)."}
                  </span>
                ) : null}
                {estado.fase === "error" ? (
                  <span role="alert" className="text-red-700">
                    Error: {estado.error}
                  </span>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => resolver(solicitud.id)}
              disabled={!canalHabilitado || resolviendo || yaResuelta}
              className="shrink-0 rounded bg-slate-900 px-3 py-2 text-xs text-white disabled:opacity-50"
            >
              {resolviendo ? "Resolviendo…" : yaResuelta ? "Resuelta" : "Resolver"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
