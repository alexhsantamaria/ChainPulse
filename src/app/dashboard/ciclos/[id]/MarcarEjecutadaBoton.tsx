// Componente — boton para marcar la recomendacion (RF8) de una conexion
// como ejecutada (RNF9). El padre solo lo renderiza para administradores
// y solo en conexiones con recomendacion (eslabones mas debiles del
// ciclo) -- este componente asume ambas condiciones ya validadas.
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchJsonSeguro } from "@/infra/http/fetchJsonSeguro";
import { formatearFechaLocal } from "@/domain/fechaLocal";

export default function MarcarEjecutadaBoton({
  cicloId,
  conexionId,
  yaEjecutada,
}: {
  cicloId: string;
  conexionId: string;
  /** Instante real en que se marco ejecutada, o null si todavia no se
   * marco. S10-09: se formatea ACA (no en el Componente de Servidor
   * padre) porque este componente ya es "use client" y corre en el
   * navegador -- toLocaleDateString usa entonces la zona de quien mira,
   * no la del servidor. */
  yaEjecutada: Date | string | null;
}) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (yaEjecutada) {
    return (
      <p className="text-xs text-emerald-700">
        Ejecutada el {formatearFechaLocal(yaEjecutada, "es-AR")}
      </p>
    );
  }

  async function marcar() {
    setCargando(true);
    setError(null);
    const resultado = await fetchJsonSeguro(
      `/api/ciclos/${cicloId}/recomendaciones/${conexionId}/ejecutar`,
      { method: "POST" },
    );
    setCargando(false);
    if (resultado.ok) {
      router.refresh();
      return;
    }
    setError("No se pudo marcar. Intentá de nuevo.");
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={marcar}
        disabled={cargando}
        className="self-start rounded border border-amber-300 px-2 py-1 text-xs text-amber-800 hover:border-amber-500 disabled:opacity-50"
      >
        {cargando ? "Marcando..." : "Marcar como ejecutada"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
