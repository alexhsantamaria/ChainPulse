// Componente (cliente) -- asistente de declaracion de Stockout, nivel 1
// (manual, UNA sola observacion con los 5 campos reales del motor) y
// nivel 2 (pegado tabular, N observaciones). Autorizado por Alex
// 2026-11-28 -- ver docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
// Mismo patron general que kpis/lead-time/DeclaracionLeadTimeWizard.tsx:
// cada paso llama exactamente a la ruta que ya existe -- POST
// /api/kpis/stockout/observaciones/previsualizar (pasos 1->2) y POST
// /api/kpis/stockout/observaciones/confirmar (paso 2->3, reenvia el MISMO
// payload que se previsualizo, construido por la MISMA funcion
// construirPayloadStockout() en ambos casos).
//
// Diferencia deliberada respecto a OTIF/Fill Rate/Lead time (decision de
// diseno, autorizacion de Alex 2026-11-28): Stockout NO acepta ningun
// valor ya agregado en modo manual (ni un ratio a ojo, ni un porcentaje
// ya calculado) -- el modo manual captura UNA SOLA observacion real (sku,
// ubicacion, fecha de corte, stock disponible, activo?), la MISMA forma
// de fila que el modo pegado, para no perder las reglas de
// dedup/conflicto/anomalia del motor (ver declarar.ts).
//
// La respuesta de previsualizar/confirmar incluye `zonaHorariaEfectiva`
// (la zona REALMENTE usada para calcular el dia calendario de cada fila,
// resuelta como cadena.zonaHoraria ?? definicionKpi.zonaHoraria) -- se
// muestra siempre, para que quede claro bajo que zona se interpreto la
// tabla, incluida la cadena no tiene una configurada explicitamente.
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

export interface FilaStockoutUI {
  sku: string;
  ubicacion: string;
  fechaCorte: string; // AAAA-MM-DD
  stockDisponible: number | null; // null = sin declarar -- el motor lo excluye e informa, nunca lo convierte en 0
  activo: boolean;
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

interface RespuestaConDetalleErrorStockout extends RespuestaApiBase {
  limite?: number;
  recibidas?: number;
  limiteBytes?: number;
}

interface RespuestaPrevisualizar extends RespuestaConDetalleErrorStockout {
  resultado?: ResultadoCalculoKpiUI;
  filasInterpretadas?: FilaStockoutUI[];
  zonaHorariaEfectiva?: string;
}

interface RespuestaConfirmar extends RespuestaConDetalleErrorStockout {
  resultado?: ResultadoCalculoKpiUI;
  observacionId?: string;
  zonaHorariaEfectiva?: string;
}

const MENSAJE_ERROR: Record<string, string> = {
  DATOS_INVALIDOS: "Faltan datos o hay un valor inválido -- revisá el formulario.",
  TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES: "No se interpretó ninguna fila de la tabla pegada.",
  CADENA_INEXISTENTE: "No se encontró la cadena seleccionada.",
  DEFINICION_KPI_NO_DISPONIBLE: "El catálogo de KPIs no está disponible en este momento -- intentá de nuevo en un momento.",
  ZONA_HORARIA_NO_CONFIGURADA:
    "La cadena no tiene una zona horaria configurada y válida, y el catálogo tampoco tiene una de respaldo válida -- configurá la zona horaria de esta cadena (en su página de mapa) antes de declarar Stockout.",
  NO_SESION: "Tu sesión expiró -- volvé a iniciar sesión.",
  NO_AUTORIZADO: "Solo un administrador puede declarar observaciones de Stockout.",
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

export interface DetalleErrorStockoutUI {
  error?: string;
  limite?: number;
  recibidas?: number;
  limiteBytes?: number;
}

// Mismo patron que construirMensajeError() de Lead time/OTIF.
export function construirMensajeError(respuesta: DetalleErrorStockoutUI | undefined): string {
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

// Parser del pegado tabular (nivel 2) -- separador tab o coma, columnas
// fijas: sku, ubicacion, fechaCorte (AAAA-MM-DD), stockDisponible (vacio
// = sin declarar, nunca 0), activo (opcional -- "no"/"inactivo"/"false"/
// "0" = false; cualquier otro valor, o ausente, = true). Un texto no
// numerico en stockDisponible (ej. tipeo erroneo) se convierte en NaN acá
// y JSON.stringify() lo serializa como `null` al enviarlo -- equivalente
// a "sin declarar" (mismo tratamiento permisivo que el motor ya aplica a
// cualquier stock no numerico, regla 3 de stockout.ts), nunca un error
// silencioso de otro tipo.
export function parsearFilasPegadasStockout(texto: string): FilaStockoutUI[] {
  return texto
    .split("\n")
    .map((linea) => linea.trim())
    .filter((linea) => linea.length > 0)
    .map((linea) => {
      const columnas = linea.includes("\t") ? linea.split("\t") : linea.split(",");
      const [sku, ubicacion, fechaCorte, stockTexto, activoTexto] = columnas.map((c) => c.trim());
      const stockLimpio = stockTexto ?? "";
      const stockDisponible = stockLimpio === "" ? null : Number(stockLimpio);
      const activoLimpio = (activoTexto ?? "").toLowerCase();
      const activo = !["no", "inactivo", "false", "0"].includes(activoLimpio);
      return {
        sku: sku ?? "",
        ubicacion: ubicacion ?? "",
        fechaCorte: fechaCorte ?? "",
        stockDisponible,
        activo,
      };
    });
}

export interface DatosFormularioStockout {
  modo: "manual" | "pegado";
  cadenaId: string;
  periodoInicio: string;
  periodoFin: string;
  sku: string;
  ubicacion: string;
  fechaCorte: string;
  stockDisponibleTexto: string;
  activo: boolean;
  textoPegado: string;
}

// Construye el payload exacto que se envia tanto a /previsualizar como a
// /confirmar -- la MISMA funcion en los dos casos (garantia de que
// "confirmar" nunca manda algo distinto de lo que el usuario ya vio).
export function construirPayloadStockout(datos: DatosFormularioStockout): Record<string, unknown> | null {
  if (!datos.cadenaId || !datos.periodoInicio || !datos.periodoFin) return null;

  if (datos.modo === "manual") {
    if (!datos.sku.trim() || !datos.ubicacion.trim() || !datos.fechaCorte) return null;
    const stockTexto = datos.stockDisponibleTexto.trim();
    const stockDisponible = stockTexto === "" ? null : Number(stockTexto);
    if (stockDisponible !== null && !Number.isFinite(stockDisponible)) return null;
    return {
      modo: "manual",
      cadenaId: datos.cadenaId,
      periodoInicio: datos.periodoInicio,
      periodoFin: datos.periodoFin,
      fila: { sku: datos.sku, ubicacion: datos.ubicacion, fechaCorte: datos.fechaCorte, stockDisponible, activo: datos.activo },
    };
  }

  const filas = parsearFilasPegadasStockout(datos.textoPegado);
  if (filas.length === 0) return null;
  return {
    modo: "pegado",
    cadenaId: datos.cadenaId,
    periodoInicio: datos.periodoInicio,
    periodoFin: datos.periodoFin,
    filas,
  };
}

function formatearPorcentaje(valor: number | null): string {
  if (valor === null) return "--";
  return `${(valor * 100).toFixed(1)}%`;
}

export default function DeclaracionStockoutWizard({ cadenas }: { cadenas: CadenaOpcion[] }) {
  const router = useRouter();
  const [paso, setPaso] = useState<"formulario" | "previsualizacion" | "confirmado">("formulario");
  const { headingRef, anuncio, anunciar } = useAccesibilidadPasoKpi<HTMLHeadingElement>(paso);
  const [modo, setModo] = useState<"manual" | "pegado">("manual");
  const [cadenaId, setCadenaId] = useState(cadenas[0]?.id ?? "");
  const [periodoInicio, setPeriodoInicio] = useState("");
  const [periodoFin, setPeriodoFin] = useState("");
  const [sku, setSku] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [fechaCorte, setFechaCorte] = useState("");
  const [stockDisponibleTexto, setStockDisponibleTexto] = useState("");
  const [activo, setActivo] = useState(true);
  const [textoPegado, setTextoPegado] = useState("");
  const [resultado, setResultado] = useState<ResultadoCalculoKpiUI | null>(null);
  const [observacionId, setObservacionId] = useState<string | null>(null);
  const [filasInterpretadas, setFilasInterpretadas] = useState<FilaStockoutUI[] | undefined>(undefined);
  const [zonaHorariaEfectiva, setZonaHorariaEfectiva] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  function datosFormulario(): DatosFormularioStockout {
    return { modo, cadenaId, periodoInicio, periodoFin, sku, ubicacion, fechaCorte, stockDisponibleTexto, activo, textoPegado };
  }

  async function handlePrevisualizar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const payload = construirPayloadStockout(datosFormulario());
    if (!payload) {
      const mensaje = construirMensajeError({ error: "DATOS_INVALIDOS" });
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setCargando(true);
    const respuesta = await fetchJsonSeguro<RespuestaPrevisualizar>("/api/kpis/stockout/observaciones/previsualizar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setCargando(false);
    if (!respuesta.ok || !respuesta.resultado) {
      const mensaje = construirMensajeError(respuesta);
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setResultado(respuesta.resultado);
    setFilasInterpretadas(respuesta.filasInterpretadas);
    setZonaHorariaEfectiva(respuesta.zonaHorariaEfectiva ?? null);
    anunciar("Previsualización calculada.");
    setPaso("previsualizacion");
  }

  async function handleConfirmar() {
    setError(null);
    const payload = construirPayloadStockout(datosFormulario());
    if (!payload) {
      const mensaje = construirMensajeError({ error: "DATOS_INVALIDOS" });
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setCargando(true);
    const respuesta = await fetchJsonSeguro<RespuestaConfirmar>("/api/kpis/stockout/observaciones/confirmar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setCargando(false);
    if (!respuesta.ok || !respuesta.resultado) {
      const mensaje = construirMensajeError(respuesta);
      setError(mensaje);
      anunciar(mensaje);
      return;
    }
    setResultado(respuesta.resultado);
    setObservacionId(respuesta.observacionId ?? null);
    setZonaHorariaEfectiva(respuesta.zonaHorariaEfectiva ?? null);
    anunciar("Observación de Stockout confirmada.");
    setPaso("confirmado");
    router.refresh();
  }

  return (
    <EnvolturaAccesiblePasoKpi anuncio={anuncio}>
      {paso === "confirmado" && resultado ? (
        <div className="flex flex-col gap-3 rounded border border-emerald-200 bg-emerald-50 p-4">
          <h3 ref={headingRef} tabIndex={-1} className="font-medium text-emerald-800">
            Observación de Stockout confirmada.
          </h3>
          <p className="text-sm text-emerald-700">
            Valor: {formatearPorcentaje(resultado.valor)} · zona horaria usada: {zonaHorariaEfectiva ?? "--"} · versión de
            regla: {resultado.ruleVersion}
          </p>
          {observacionId && (
            <Link
              href={`/dashboard/kpis/stockout/observaciones/${observacionId}`}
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
              Valor: {formatearPorcentaje(resultado.valor)} · numerador: {resultado.numerador ?? "--"} · denominador:{" "}
              {resultado.denominador ?? "--"} · cobertura: {(resultado.cobertura * 100).toFixed(0)}% · filas evaluadas:{" "}
              {resultado.filasEvaluadas} · filas excluidas: {resultado.filasExcluidas}
            </p>
            <p className="text-xs text-slate-500">Zona horaria usada para el día calendario: {zonaHorariaEfectiva ?? "--"}</p>
          </div>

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
                    <th className="py-1 pr-3">SKU</th>
                    <th className="py-1 pr-3">Ubicación</th>
                    <th className="py-1 pr-3">Fecha de corte</th>
                    <th className="py-1 pr-3">Stock disponible</th>
                    <th className="py-1 pr-3">Activo</th>
                  </tr>
                </thead>
                <tbody>
                  {filasInterpretadas.map((fila, indice) => (
                    <tr key={indice} className="border-b border-slate-100">
                      <td className="py-1 pr-3">{fila.sku}</td>
                      <td className="py-1 pr-3">{fila.ubicacion}</td>
                      <td className="py-1 pr-3">{fila.fechaCorte}</td>
                      <td className="py-1 pr-3">{fila.stockDisponible ?? "--"}</td>
                      <td className="py-1 pr-3">{fila.activo ? "Sí" : "No"}</td>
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
            <button type="button" className="rounded border border-slate-300 px-3 py-2 text-sm" onClick={() => setPaso("formulario")}>
              Volver a editar
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handlePrevisualizar} className="flex flex-col gap-4 rounded border border-slate-200 p-4">
          <div className="flex gap-4">
            <label className="flex items-center gap-1 text-sm">
              <input type="radio" checked={modo === "manual"} onChange={() => setModo("manual")} />
              Nivel 1 -- manual (una sola observación)
            </label>
            <label className="flex items-center gap-1 text-sm">
              <input type="radio" checked={modo === "pegado"} onChange={() => setModo("pegado")} />
              Nivel 2 -- pegado (varias observaciones)
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            Cadena
            <select className="rounded border border-slate-300 px-2 py-1" value={cadenaId} onChange={(e) => setCadenaId(e.target.value)}>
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
              <input type="date" className="rounded border border-slate-300 px-2 py-1" value={periodoInicio} onChange={(e) => setPeriodoInicio(e.target.value)} required />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Período -- fin
              <input type="date" className="rounded border border-slate-300 px-2 py-1" value={periodoFin} onChange={(e) => setPeriodoFin(e.target.value)} required />
            </label>
          </div>

          {modo === "manual" ? (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm">
                SKU
                <input type="text" className="rounded border border-slate-300 px-2 py-1" value={sku} onChange={(e) => setSku(e.target.value)} required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Ubicación
                <input type="text" className="rounded border border-slate-300 px-2 py-1" value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Fecha de corte
                <input type="date" className="rounded border border-slate-300 px-2 py-1" value={fechaCorte} onChange={(e) => setFechaCorte(e.target.value)} required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Stock disponible (vacío = no declarado para esta observación)
                <input
                  type="number"
                  step="any"
                  className="rounded border border-slate-300 px-2 py-1"
                  value={stockDisponibleTexto}
                  onChange={(e) => setStockDisponibleTexto(e.target.value)}
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
                Producto activo
              </label>
            </div>
          ) : (
            <label className="flex flex-col gap-1 text-sm">
              Pegá la tabla (una fila por observación -- columnas: sku, ubicación, fecha de corte (AAAA-MM-DD), stock
              disponible (vacío si no se declaró), activo (opcional -- &quot;no&quot; para inactivo))
              <textarea
                className="h-32 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                value={textoPegado}
                onChange={(e) => setTextoPegado(e.target.value)}
                placeholder={"SKU-001\tTienda Norte\t2026-11-15\t12"}
                required
              />
            </label>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <button type="submit" className="self-start rounded bg-slate-800 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={cargando}>
            {cargando ? "Calculando…" : "Previsualizar"}
          </button>
        </form>
      )}
    </EnvolturaAccesiblePasoKpi>
  );
}
