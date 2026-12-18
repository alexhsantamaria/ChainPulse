// Componente — I6-04 (Opcion A): boton de conveniencia, visible solo
// cuando la sugerencia esta APROBADA (el guard de estado vive en
// page.tsx, el padre Server Component). Mismo patron EXACTO que
// CorregirVersionBoton.tsx (rf20/cuestionarios/[codigo]): POST sin
// body real, redirige al editor del borrador nuevo si funciona. No
// repite ninguna logica de ramificacion -- el servidor
// (publicarPreguntaSugeridaComoBorrador()) ya hizo todo el trabajo.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const ETIQUETA_MOTIVO: Record<string, string> = {
  PREGUNTA_SUGERIDA_INEXISTENTE: "La sugerencia ya no existe o no es accesible.",
  PREGUNTA_SUGERIDA_NO_APROBADA: "Esta sugerencia ya no está en estado APROBADA.",
  CUESTIONARIO_INEXISTENTE: "No se encontró ninguna versión del cuestionario de investigación.",
};

export default function PublicarComoPreguntaBoton({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function handleClick() {
    setError(null);
    setCargando(true);

    // try/catch/finally -- mismo criterio que CorregirVersionBoton.tsx:
    // un fallo de red en fetch() (no una respuesta HTTP de error) debe
    // quedar manejado, no solo las respuestas HTTP validas.
    try {
      const respuesta = await fetch(`/api/plataforma/preguntas-sugeridas/${id}/publicar-borrador`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const resultado = await respuesta.json().catch(() => null);

      if (!respuesta.ok || !resultado?.ok) {
        const motivo = resultado?.motivo as string | undefined;
        setError((motivo && ETIQUETA_MOTIVO[motivo]) ?? `No se pudo crear el borrador (HTTP ${respuesta.status}).`);
        return;
      }

      router.push(`/plataforma/rf20/versiones/${resultado.versionId}`);
    } catch {
      setError("No se pudo conectar. Revisá tu conexión e intentá de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={cargando}
        className="rounded border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      >
        {cargando ? "Creando borrador..." : "Agregar al cuestionario (nuevo borrador)"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
