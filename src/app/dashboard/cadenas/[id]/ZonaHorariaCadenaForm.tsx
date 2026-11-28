// Componente (cliente) -- configuracion ADMIN-GATED de la zona horaria
// IANA opcional de una Cadena. Autorizado por Alex 2026-11-28 -- ver
// docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md. Hoy solo
// la usa Stockout (resolverZonaHorariaEfectiva()) -- se persiste en
// Cadena, no en ningun KPI especifico, para que cualquier KPI futuro
// sensible a zona pueda reutilizarla sin otro campo nuevo.
//
// A diferencia de NuevaCadenaForm.tsx (creacion de Cadena, con su propio
// enviandoRef para evitar un POST duplicado que crearia 2 filas), esta
// forma usa un PATCH IDEMPOTENTE -- enviar el mismo valor dos veces nunca
// crea una fila duplicada ni ningun otro efecto distinto de "dejar la
// configuracion en ese valor" -- asi que no hace falta ese guard: un
// `disabled={cargando}` ordinario alcanza.
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fetchJsonSeguro } from "@/infra/http/fetchJsonSeguro";

// Sugerencias comunes para Latinoamerica -- SOLO un <datalist> (el input
// sigue aceptando cualquier zona IANA real, nunca se restringe a esta
// lista). UX minimalista: un unico campo de texto, nunca un selector de
// pais+ciudad+offset.
const ZONAS_SUGERIDAS = [
  "America/Lima",
  "America/Bogota",
  "America/Mexico_City",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "America/New_York",
];

const MENSAJE_ERROR: Record<string, string> = {
  ZONA_HORARIA_INVALIDA:
    "Esa zona horaria no es un identificador IANA real (ej. \"America/Lima\") -- no se aceptan offsets (\"-05:00\") ni abreviaturas (\"EST\", \"PET\").",
  CADENA_INEXISTENTE: "No se encontró esta cadena.",
  NO_SESION: "Tu sesión expiró -- volvé a iniciar sesión.",
  NO_AUTORIZADO: "Solo un administrador puede configurar la zona horaria de una cadena.",
  ERROR_RED: "No se pudo conectar -- revisá tu conexión e intentá de nuevo.",
  ERROR_INTERNO: "Ocurrió un error inesperado -- intentá de nuevo en un momento.",
  DATOS_INVALIDOS: "Datos inválidos -- intentá de nuevo.",
};
const INESPERADO = "Ocurrió un error inesperado -- intentá de nuevo en un momento.";

export default function ZonaHorariaCadenaForm({ cadenaId, zonaHorariaActual }: { cadenaId: string; zonaHorariaActual: string | null }) {
  const router = useRouter();
  const [valor, setValor] = useState(zonaHorariaActual ?? "");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState(false);
  const [cargando, setCargando] = useState(false);

  async function guardar(zonaHoraria: string | null) {
    setError(null);
    setExito(false);
    setCargando(true);
    const respuesta = await fetchJsonSeguro(`/api/cadenas/${cadenaId}/zona-horaria`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zonaHoraria }),
    });
    setCargando(false);
    if (!respuesta.ok) {
      setError(MENSAJE_ERROR[(respuesta.error as string) ?? ""] ?? INESPERADO);
      return;
    }
    setExito(true);
    router.refresh();
  }

  async function handleSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = valor.trim();
    await guardar(texto === "" ? null : texto);
  }

  async function handleLimpiar() {
    setValor("");
    await guardar(null);
  }

  return (
    <div className="rounded border border-slate-200 p-4">
      <h2 className="font-medium">Zona horaria de esta cadena</h2>
      <p className="mt-1 text-xs text-slate-500">
        Solo administradores pueden cambiarla. Se usa para calcular el día calendario de observaciones sensibles a
        zona (hoy, Stockout) -- si se deja vacía, se usa la zona por defecto del catálogo de KPIs.
      </p>
      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Zona horaria (identificador IANA, ej. &quot;America/Lima&quot;)
          <input
            list="zonas-horarias-sugeridas"
            type="text"
            className="rounded border border-slate-300 px-3 py-2"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="America/Lima"
          />
          <datalist id="zonas-horarias-sugeridas">
            {ZONAS_SUGERIDAS.map((zona) => (
              <option key={zona} value={zona} />
            ))}
          </datalist>
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={cargando} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
            {cargando ? "Guardando..." : "Guardar"}
          </button>
          {zonaHorariaActual !== null && (
            <button
              type="button"
              disabled={cargando}
              onClick={handleLimpiar}
              className="rounded border border-slate-300 px-4 py-2 text-sm disabled:opacity-50"
            >
              Quitar
            </button>
          )}
        </div>
      </form>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {exito && !error && <p className="mt-2 text-sm text-emerald-700">Guardado.</p>}
    </div>
  );
}
