// Componente (cliente) -- asistente de declaracion de Variabilidad de
// lead time, nivel 1 (manual, una unica desviacion estandar ya
// calculada) y nivel 2 (pegado tabular por proceso). Tercer KPI activado
// de los seis pendientes (orden confirmado en
// docs/engineering/diseno-leadtime-implementacion-2026-11-27.md:10),
// diseno aprobado en
// chainpulse/auditoria-diseno-variabilidad-leadtime-2026-11-28.md,
// decisiones de Alex del 2026-11-28. Mismo patron que
// kpis/lead-time/DeclaracionLeadTimeWizard.tsx: cada paso llama
// exactamente a la ruta que ya existe -- POST
// /api/kpis/variabilidad-lead-time/observaciones/previsualizar (pasos
// 1→2) y POST /api/kpis/variabilidad-lead-time/observaciones/confirmar
// (paso 2→3, reenvia el MISMO payload que se previsualizo, construido
// por la MISMA funcion construirPayloadVariabilidadLeadTime() en ambos
// casos -- ver mas abajo).
//
// Diferencias deliberadas respecto a Lead time (decisiones de Alex,
// 2026-11-28):
//   1. El modo manual captura `valorDesviacionDias` (una desviacion
//      estandar ya calculada externamente), NO un promedio -- la unidad
//      ("dias") se muestra FIJA y NO editable, igual que Lead time.
//      numerador/denominador del resultado SIEMPRE salen null (tanto en
//      modo manual como en modo pegado -- a diferencia de Lead time, que
//      SI tiene numerador/denominador reales en su modo pegado; ver
//      src/engine/kpis/compartido.ts, calcularDesviacionEstandar(): no
//      hay una fraccion natural para una desviacion estandar).
//   2. "Positivo y finito" se interpreta como NO NEGATIVO (>= 0) --
//      CORREGIDO 2026-11-28: mismo criterio que Lead time, que acepta 0
//      como caso de borde valido (dispersion nula). La validacion real
//      ocurre en el servidor (ver declarar.ts).
//   3. El modo pegado NUNCA bloquea por tener menos de 2 filas
//      evaluables -- el motor decide (valor=null + advertencia
//      transitoria, nunca persistida de forma duradera). Esta UI no
//      agrega ninguna validacion extra sobre esto.
//
// Nota de infraestructura de pruebas (igual que Lead time/OTIF/Fill
// Rate): la logica que de verdad importa se exporta como funciones puras
// de modulo, probadas aisladas en
// __tests__/construirMensajeError.test.ts.
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fetchJsonSeguro, type RespuestaApiBase } from "@/infra/http/fetchJsonSeguro";
import { useAccesibilidadPasoKpi } from "@/app/dashboard/kpis/_compartido/useAccesibilidadPasoKpi";
import { EnvolturaAccesiblePasoKpi } from "@/app/dashboard/kpis/_compartido/EnvolturaAccesiblePasoKpi";

interface CadenaOpcion {
  id: string;
  nombre: string;
}

export interface FilaVariabilidadLeadTimeUI {
  proceso: string;
  inicio: string; // AAAA-MM-DD
  fin: string | null; // AAAA-MM-DD, o null = proceso aun no cerrado
  advertencia?: string;
}

export interface ResultadoCalculoKpiUI {
  valor: number | null;
  numerador: number | null;
  denominador: number | null;
  filasEvaluadas: number;
  filasExcluidas: number;
  cobertura: number;
  advertencias: string[];
  ruleVersion: string;
}

interface RespuestaConDetalleErrorVariabilidadLeadTime extends RespuestaApiBase {
  limite?: number;
  recibidas?: number;
  limiteBytes?: number;
}

interface RespuestaPrevisualizar extends RespuestaConDetalleErrorVariabilidadLeadTime {
  resultado?: ResultadoCalculoKpiUI;
  filasInterpretadas?: FilaVariabilidadLeadTimeUI[];
}

interface RespuestaConfirmar extends RespuestaConDetalleErrorVariabilidadLeadTime {
  resultado?: ResultadoCalculoKpiUI;
  observacionId?: string;
}

const MENSAJE_ERROR: Record<string, string> = {
  DATOS_INVALIDOS: "Faltan datos o hay un valor inválido -- revisá el formulario.",
  TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES: "No se interpretó ninguna fila de la tabla pegada.",
  CADENA_INEXISTENTE: "No se encontró la cadena seleccionada.",
  DEFINICION_KPI_NO_DISPONIBLE: "El catálogo de KPIs no está disponible en este momento -- intentá de nuevo en un momento.",
  NO_SESION: "Tu sesión expiró -- volvé a iniciar sesión.",
  NO_AUTORIZADO: "Solo un administrador puede declarar observaciones de Variabilidad de lead time.",
  ERROR_RED: "No se pudo conectar -- revisá tu conexión e intentá de nuevo.",
  ERROR_INTERNO: "Ocurrió un error inesperado -- intentá de nuevo en un momento.",
  CUERPO_INVALIDO: "La solicitud no tiene un formato válido -- recargá la página e intentá de nuevo.",
};

const INESPERADO = "Ocurrió un error inesperado -- intentá de nuevo en un momento.";

function formatearBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return `${bytes} bytes`;
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    const kb = bytes / 1024;
    return `${Number.isInteger(kb) ? kb : kb.toFixed(1)} KB`;
  }
  return `${bytes} bytes`;
}

export interface DetalleErrorVariabilidadLeadTimeUI {
  error?: string;
  limite?: number;
  recibidas?: number;
  limiteBytes?: number;
}

export function construirMensajeError(respuesta: DetalleErrorVariabilidadLeadTimeUI | undefined): string {
  const codigo = respuesta?.error;
  if (!codigo) return MENSAJE_ERROR.ERROR_INTERNO ?? INESPERADO;

  if (codigo === "DEMASIADAS_FILAS") {
    const { limite, recibidas } = respuesta ?? {};
    if (typeof limite === "number" && typeof recibidas === "number") {
      return `La tabla pegada tiene demasiadas filas: se recibieron ${recibidas}, el límite es ${limite}. Dividi la carga en partes más chicas.`;
    }
    return "La tabla pegada tiene demasiadas filas. Dividi la carga en partes más chicas.";
  }

  if (codigo === "CUERPO_DEMASIADO_GRANDE") {
    const limiteBytes = respuesta?.limiteBytes;
    if (typeof limiteBytes === "number") {
      return `Los datos enviados son demasiado grandes (límite: ${formatearBytes(limiteBytes)}). Dividi la carga en partes más chicas.`;
    }
    return "Los datos enviados son demasiado grandes. Dividi la carga en partes más chicas.";
  }

  return MENSAJE_ERROR[codigo] ?? INESPERADO;
}

export function parsearFilasPegadasVariabilidadLeadTime(texto: string): FilaVariabilidadLeadTimeUI[] {
  return texto
    .split("\n")
    .map((linea) => linea.trim())
    .filter((linea) => linea.length > 0)
    .map((linea) => {
      const columnas = linea.includes("\t") ? linea.split("\t") : linea.split(",");
      const [proceso, inicio, fin] = columnas.map((c) => c.trim());
      return {
        proceso: proceso ?? "",
        inicio: inicio ?? "",
        fin: fin ? fin : null,
      };
    });
}

export interface DatosFormularioVariabilidadLeadTime {
  modo: "manual" | "pegado";
  cadenaId: string;
  periodoInicio: string;
  periodoFin: string;
  valorDesviacionDiasTexto: string; // input crudo del campo numerico, modo manual
  textoPegado: string; // textarea cruda, modo pegado
}

export function construirPayloadVariabilidadLeadTime(
  datos: DatosFormularioVariabilidadLeadTime,
): Record<string, unknown> | null {
  if (!datos.cadenaId || !datos.periodoInicio || !datos.periodoFin) return null;

  if (datos.modo === "manual") {
    const texto = datos.valorDesviacionDiasTexto.trim();
    if (texto === "") return null;
    const valor = Number(texto);
    if (!Number.isFinite(valor)) return null;
    return {
      modo: "manual",
      cadenaId: datos.cadenaId,
      periodoInicio: datos.periodoInicio,
      periodoFin: datos.periodoFin,
      valorDesviacionDias: valor,
    };
  }

  const filas = parsearFilasPegadasVariabilidadLeadTime(datos.textoPegado);
  if (filas.length === 0) return null;
  return {
    modo: "pegado",
    cadenaId: datos.cadenaId,
    periodoInicio: datos.periodoInicio,
    periodoFin: datos.periodoFin,
    filas,
  };
}

function formatearDias(valor: number | null): string {
  if (valor === null) return "--";
  return `${valor.toFixed(1)} días`;
}

export default function DeclaracionVariabilidadLeadTimeWizard({ cadenas }: { cadenas: CadenaOpcion[] }) {
  const router = useRouter();
  const [paso, setPaso] = useState<"formulario" | "previsualizacion" | "confirmado">("formulario");
  const { headingRef, anuncio, anunciar } = useAccesibilidadPasoKpi<HTMLHeadingElement>(paso);
  const [modo, setModo] = useState<"manual" | "pegado">("manual");
  const [cadenaId, setCadenaId] = useState(cadenas[0]?.id ?? "");
  const [periodoInicio, setPeriodoInicio] = useState("");
  const [periodoFin, setPeriodoFin] = useState("");
  const [valorDesviacionDiasTexto, setValorDesviacionDiasTexto] = useState("");
  const [textoPegado, setTextoPegado] = useState("");
  const [resultado, setResultado] = useState<ResultadoCalculoKpiUI | null>(null);
  const [observacionId, setObservacionId] = useState<string | null>(null);
  const [filasInterpretadas, setFilasInterpretadas] = useState<FilaVariabilidadLeadTimeUI[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  function datosFormulario(): DatosFormularioVariabilidadLeadTime {
    return { modo, cadenaId, periodoInicio, periodoFin, valorDesviacionDiasTexto, textoPegado };
  }

  async function handlePrevisualizar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const payload = construirPayloadVariabilidadLeadTime(datosFormulario());
    if (!payload) {
      const mensaje = construirMensajeError({ error: "DATOS_INVALIDOS" });
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setCargando(true);
    const respuesta = await fetchJsonSeguro<RespuestaPrevisualizar>(
      "/api/kpis/variabilidad-lead-time/observaciones/previsualizar",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    setCargando(false);
    if (!respuesta.ok || !respuesta.resultado) {
      const mensaje = construirMensajeError(respuesta);
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setResultado(respuesta.resultado);
    setFilasInterpretadas(respuesta.filasInterpretadas);
    anunciar("Previsualización calculada.");
    setPaso("previsualizacion");
  }

  async function handleConfirmar() {
    setError(null);
    const payload = construirPayloadVariabilidadLeadTime(datosFormulario());
    if (!payload) {
      const mensaje = construirMensajeError({ error: "DATOS_INVALIDOS" });
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setCargando(true);
    const respuesta = await fetchJsonSeguro<RespuestaConfirmar>(
      "/api/kpis/variabilidad-lead-time/observaciones/confirmar",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    setCargando(false);
    if (!respuesta.ok || !respuesta.resultado) {
      const mensaje = construirMensajeError(respuesta);
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setResultado(respuesta.resultado);
    setObservacionId(respuesta.observacionId ?? null);
    anunciar("Observación de Variabilidad de lead time confirmada.");
    setPaso("confirmado");
    router.refresh();
  }

  const filasConAdvertencia = (filasInterpretadas ?? []).filter((f) => f.advertencia).length;

  return (
    <EnvolturaAccesiblePasoKpi anuncio={anuncio}>
      {paso === "confirmado" && resultado ? (
        <div className="flex flex-col gap-3 rounded border border-emerald-200 bg-emerald-50 p-4">
          <h3 ref={headingRef} tabIndex={-1} className="font-medium text-emerald-800">
            Observación de Variabilidad de lead time confirmada.
          </h3>
          <p className="text-sm text-emerald-700">
            Valor: {formatearDias(resultado.valor)} · versión de regla: {resultado.ruleVersion}
          </p>
          {observacionId && (
            <Link
              href={`/dashboard/kpis/variabilidad-lead-time/observaciones/${observacionId}`}
              className="self-start text-sm text-emerald-800 underline"
            >
              Ver detalle duradero →
            </Link>
          )}
          <button
            type="button"
            className="self-start rounded bg-slate-800 px-3 py-2 text-sm text-white"
            onClick={() => {
              setPaso("formulario");
              setResultado(null);
              setObservacionId(null);
              setFilasInterpretadas(undefined);
            }}
          >
            Declarar otra observación
          </button>
        </div>
      ) : paso === "previsualizacion" && resultado ? (
        <div className="flex flex-col gap-4 rounded border border-slate-200 p-4">
          <div>
            <h3 ref={headingRef} tabIndex={-1} className="font-medium">
              Previsualización
            </h3>
            <p className="text-sm text-slate-600">
              Valor: {formatearDias(resultado.valor)} · numerador: {resultado.numerador ?? "--"} · denominador:{" "}
              {resultado.denominador ?? "--"} · cobertura: {(resultado.cobertura * 100).toFixed(0)}% · filas evaluadas:{" "}
              {resultado.filasEvaluadas} · filas excluidas: {resultado.filasExcluidas}
            </p>
          </div>

          {filasConAdvertencia > 0 && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {filasConAdvertencia} fila(s) con posible duplicado dentro de esta carga -- revisalas abajo antes de
              confirmar. Esto no impide confirmar: todas las filas se conservan tal cual.
            </p>
          )}

          {resultado.advertencias.length > 0 && (
            <ul className="list-inside list-disc text-sm text-amber-700">
              {resultado.advertencias.map((advertencia, indice) => (
                <li key={indice}>{advertencia}</li>
              ))}
            </ul>
          )}

          {filasInterpretadas && filasInterpretadas.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1 pr-3">Proceso</th>
                    <th className="py-1 pr-3">Inicio</th>
                    <th className="py-1 pr-3">Fin</th>
                    <th className="py-1 pr-3">Advertencia</th>
                  </tr>
                </thead>
                <tbody>
                  {filasInterpretadas.map((fila, indice) => (
                    <tr key={indice} className={"border-b border-slate-100" + (fila.advertencia ? " bg-amber-50" : "")}>
                      <td className="py-1 pr-3">{fila.proceso}</td>
                      <td className="py-1 pr-3">{fila.inicio}</td>
                      <td className="py-1 pr-3">{fila.fin ?? "--"}</td>
                      <td className="py-1 pr-3 text-amber-700">{fila.advertencia ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50"
              onClick={handleConfirmar}
              disabled={cargando}
            >
              {cargando ? "Confirmando…" : "Confirmar y guardar"}
            </button>
            <button
              type="button"
              className="rounded border border-slate-300 px-3 py-2 text-sm"
              onClick={() => setPaso("formulario")}
            >
              Volver a editar
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handlePrevisualizar} className="flex flex-col gap-4 rounded border border-slate-200 p-4">
          <div className="flex gap-4">
            <label className="flex items-center gap-1 text-sm">
              <input type="radio" checked={modo === "manual"} onChange={() => setModo("manual")} />
              Nivel 1 -- manual (una única desviación estándar ya calculada)
            </label>
            <label className="flex items-center gap-1 text-sm">
              <input type="radio" checked={modo === "pegado"} onChange={() => setModo("pegado")} />
              Nivel 2 -- pegado (varios procesos comparables)
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            Cadena
            <select
              className="rounded border border-slate-300 px-2 py-1"
              value={cadenaId}
              onChange={(e) => setCadenaId(e.target.value)}
            >
              {cadenas.map((cadena) => (
                <option key={cadena.id} value={cadena.id}>
                  {cadena.nombre}
                </option>
              ))}
            </select>
          </label>

          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Período -- inicio
              <input
                type="date"
                className="rounded border border-slate-300 px-2 py-1"
                value={periodoInicio}
                onChange={(e) => setPeriodoInicio(e.target.value)}
                required
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Período -- fin
              <input
                type="date"
                className="rounded border border-slate-300 px-2 py-1"
                value={periodoFin}
                onChange={(e) => setPeriodoFin(e.target.value)}
                required
              />
            </label>
          </div>

          {modo === "manual" ? (
            <label className="flex flex-col gap-1 text-sm">
              Desviación estándar (ya calculada)
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="rounded border border-slate-300 px-2 py-1"
                  value={valorDesviacionDiasTexto}
                  onChange={(e) => setValorDesviacionDiasTexto(e.target.value)}
                  required
                />
                {/* Unidad FIJA y NO editable -- restriccion de UI, no de
                    datos. El valor debe ser finito y NO NEGATIVO (corregido
                    2026-11-28, mismo criterio que Lead time); esa validacion
                    final ocurre en el servidor, nunca solo aca. */}
                <span className="rounded bg-slate-100 px-2 py-1 text-sm text-slate-600">días</span>
              </div>
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-sm">
              Pegá la tabla (una fila por proceso comparable -- columnas: proceso, inicio (AAAA-MM-DD), fin (AAAA-MM-DD,
              vacío si aún no cerró))
              <textarea
                className="h-32 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                value={textoPegado}
                onChange={(e) => setTextoPegado(e.target.value)}
                placeholder={"Recepcion de mercaderia\t2026-01-01\t2026-01-03"}
                required
              />
            </label>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button
            type="submit"
            className="self-start rounded bg-slate-800 px-3 py-2 text-sm text-white disabled:opacity-50"
            disabled={cargando}
          >
            {cargando ? "Calculando…" : "Previsualizar"}
          </button>
        </form>
      )}
    </EnvolturaAccesiblePasoKpi>
  );
}
