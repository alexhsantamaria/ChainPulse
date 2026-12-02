// Componente (servidor) -- detalle duradero de UNA ObservacionKpi ya
// persistida. Incremento 4 PR1 (Alex, 2026-11-06): compartido por OTIF y
// Fill Rate (los unicos 2 codigos habilitados, ver esCodigoConDetalleHabilitado()
// en src/infra/kpis/estadoVisualizacion.ts) para no duplicar la consulta
// ni el render entre kpis/otif/observaciones/[id]/page.tsx y
// kpis/fill-rate/observaciones/[id]/page.tsx -- cada uno es un wrapper de
// unas pocas lineas que solo fija `codigo`.
//
// Carpeta con guion bajo (mismo patron ya usado en este repo por
// src/app/plataforma/_mfa): Next.js App Router no la trata como un
// segmento de ruta, asi que este archivo nunca queda expuesto como
// pagina propia.
//
// Reutiliza exactamente lo mismo que ya usan kpis/otif/page.tsx y
// kpis/fill-rate/page.tsx -- requireAdminOrRedirect() (mismo rol exigido
// que el historial del que viene el enlace) y tenantClient() (mismo
// aislamiento de tenant, capa 1 RNF1) -- no se agrega ningun mecanismo de
// autorizacion o de alcance de tenant nuevo.
//
// Incremento 4 PR2 (Alex, 2026-11-09): agrega la seccion "Analisis y
// decision" -- tendencia, comparacion contra el periodo anterior, causas
// observables y una recomendacion priorizada (ver src/infra/kpis/
// analisisDecision.ts para el motor puro y el porque de cada decision de
// diseno). La consulta nueva (historico de periodos anteriores de la
// MISMA cadena+definicionKpi) va en su propio try/catch -- mismo
// criterio de "un fallo de LECTURA nunca tira abajo toda la pagina" ya
// aplicado en PR1 a cobertura/importaciones/[id]/page.tsx: el detalle
// principal (formula/valor/numerador/denominador) ya quedo resuelto
// arriba y sigue mostrandose aunque el historico falle.
//
// RONDA 2 (Alex, 2026-11-09): se agrega ruleVersion al select del
// historico y al punto actual -- generarAnalisisObservacionKpi() excluye
// por su cuenta cualquier periodo historico de una ruleVersion distinta
// (nunca se compara contra un motor de calculo diferente). Se renombra
// "Tendencia" a "Evolucion reciente" y "Causas observables" a
// "Descomposicion del cambio" (no se implemento ningun metodo real de
// deteccion de tendencia, ver src/infra/kpis/analisisDecision.ts). El
// texto sobre la migracion de esquema se sustituye por un mensaje
// generico de roadmap -- la propuesta de esquema sigue sin construirse ni
// ejecutarse (ver el reporte de PR2, seccion "Decisiones pendientes").
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAdminOrRedirect } from "@/infra/auth/session";
import AccionesDecisionKpi from "./AccionesDecisionKpi";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { diagnosticoLecturaSeguro } from "@/infra/prisma/errores";
import { clasificarValorObservacionKpi, esCodigoConDetalleHabilitado } from "@/infra/kpis/estadoVisualizacion";
import {
  generarAnalisisObservacionKpi,
  type PuntoObservacionKpi,
  type MotivoInformacionInsuficiente,
} from "@/infra/kpis/analisisDecision";
import { cargarHistoricoObservacionesKpi } from "@/infra/kpis/historicoObservacionKpi";

type CodigoHabilitado =
  | "OTIF"
  | "FILL_RATE"
  | "LEAD_TIME"
  | "STOCKOUT"
  | "VARIABILIDAD_LEAD_TIME"
  | "TIEMPO_DETECCION"
  | "TIEMPO_DECISION"
  | "TIEMPO_RECUPERACION";

const RUTA_HISTORIAL: Record<CodigoHabilitado, string> = {
  OTIF: "/dashboard/kpis/otif",
  FILL_RATE: "/dashboard/kpis/fill-rate",
  // Incremento 5 (Alex, 2026-11-27): Lead time se habilita reutilizando
  // este mismo componente compartido -- requiere ensanchar este tipo y
  // este mapa (desviacion respecto al diseno original, que asumia cero
  // cambios aca; ver el reporte final). La pagina de historial
  // /dashboard/kpis/lead-time todavia no existe en este incremento (ver
  // limitacion documentada en el reporte) -- este enlace queda apuntando
  // a una ruta pendiente hasta ese trabajo de UI.
  LEAD_TIME: "/dashboard/kpis/lead-time",
  // Autorizado por Alex 2026-11-28 (ver
  // docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md): Stockout
  // se habilita con el mismo patron exacto que Lead time -- mismo
  // ensanche de tipo/mapa, mismo componente generico reutilizado sin
  // ningun cambio adicional. A diferencia de Lead time, la pagina de
  // historial /dashboard/kpis/stockout SI existe desde este mismo
  // incremento (ver src/app/dashboard/kpis/stockout/page.tsx) -- este
  // enlace nunca queda apuntando a una ruta pendiente.
  STOCKOUT: "/dashboard/kpis/stockout",
  // Aprobado por Alex 2026-11-28 (ver
  // chainpulse/auditoria-diseno-variabilidad-leadtime-2026-11-28.md):
  // Variabilidad de lead time se habilita con el mismo patron exacto
  // que Lead time/Stockout -- mismo ensanche de tipo/mapa, mismo
  // componente generico reutilizado sin ningun cambio adicional. La
  // pagina de historial /dashboard/kpis/variabilidad-lead-time SI existe
  // desde este mismo incremento (ver
  // src/app/dashboard/kpis/variabilidad-lead-time/page.tsx) -- este
  // enlace nunca queda apuntando a una ruta pendiente.
  VARIABILIDAD_LEAD_TIME: "/dashboard/kpis/variabilidad-lead-time",
  TIEMPO_DETECCION: "/dashboard/kpis/tiempo-deteccion",
  TIEMPO_DECISION: "/dashboard/kpis/tiempo-decision",
  // Corte final de incidentes (Alex, 2026-12-02): Tiempo de recuperacion
  // se habilita con el mismo patron exacto que Deteccion/Decision --
  // mismo ensanche de tipo/mapa, mismo componente generico reutilizado.
  // La pagina de historial /dashboard/kpis/tiempo-recuperacion SI existe
  // desde este mismo corte.
  TIEMPO_RECUPERACION: "/dashboard/kpis/tiempo-recuperacion",
};

// Auditoria transversal final (Alex, 2026-12-02): mensaje especifico de
// CERO_REAL por codigo -- ver el comentario junto a su uso mas abajo.
// Parcial a proposito: cualquier codigo sin entrada aca usa el mensaje
// generico sin ningun cambio -- los otros 4 codigos habilitados en este
// componente (OTIF, Fill Rate, Lead time, Stockout) quedan asi. Cobertura
// y OTIF Proveedor ni siquiera llegan a este componente: usan su propio
// adaptador dedicado (ver auditoria del punto 6).
const MENSAJE_CERO_REAL_POR_CODIGO: Partial<Record<CodigoHabilitado, string>> = {
  VARIABILIDAD_LEAD_TIME: "Variabilidad nula: los lead times evaluados fueron idénticos.",
  TIEMPO_DETECCION:
    "Detección inmediata: los incidentes evaluados fueron detectados en el mismo instante de su ocurrencia.",
  TIEMPO_DECISION:
    "Decisión inmediata: los incidentes evaluados fueron decididos en el mismo instante de su detección.",
  TIEMPO_RECUPERACION:
    "Recuperación inmediata: los incidentes evaluados fueron recuperados en el mismo instante de su interrupción.",
};

const ETIQUETA_ESTADO_DATO: Record<string, string> = {
  DECLARADO: "Declarado",
  INFERIDO: "Inferido",
  VERIFICADO: "Verificado",
};

const ETIQUETA_DIRECCION: Record<string, string> = { MEJORA: "Mejora", EMPEORA: "Empeora", ESTABLE: "Estable" };
const ESTILO_DIRECCION: Record<string, string> = {
  MEJORA: "bg-emerald-100 text-emerald-700",
  EMPEORA: "bg-red-100 text-red-700",
  ESTABLE: "bg-slate-100 text-slate-600",
};
const ETIQUETA_PRIORIDAD: Record<string, string> = { ALTA: "Prioridad alta", MEDIA: "Prioridad media", BAJA: "Prioridad baja" };
const ESTILO_PRIORIDAD: Record<string, string> = {
  ALTA: "bg-red-100 text-red-700",
  MEDIA: "bg-amber-100 text-amber-700",
  BAJA: "bg-slate-100 text-slate-600",
};

// RONDA 3 (Alex, 2026-11-09, punto 2): el mensaje de "informacion
// insuficiente" ahora distingue POR QUE, en vez de un texto generico
// unico -- "no existe periodo anterior" (SIN_HISTORICO) es una situacion
// MUY distinta de "existe, pero es de otra version de calculo"
// (RULE_VERSION_INCOMPATIBLE). Se usa el MISMO motivo para la seccion de
// "Evolucion reciente" y la de "Comparacion" porque, en este dominio, la
// unica causa que afecta a AMBAS a la vez es la incompatibilidad de
// ruleVersion (ver generarAnalisisObservacionKpi() -- un historico
// filtrado por version vacia deja ambas secciones sin datos por igual);
// SIN_DATOS_PERIODO_ANTERIOR solo afecta a la comparacion (la evolucion
// reciente puede seguir siendo suficiente con otros puntos, ver la
// prueba "tendencia y comparacion son independientes" del modulo).
const MENSAJE_INSUFICIENTE_POR_MOTIVO: Partial<Record<NonNullable<MotivoInformacionInsuficiente>, string>> = {
  RULE_VERSION_INCOMPATIBLE:
    "Información insuficiente: los períodos anteriores usan otra versión de cálculo y no son comparables.",
  SIN_DATOS_PERIODO_ANTERIOR: "Información insuficiente: el período anterior no tiene un valor declarado para comparar.",
};
const MENSAJE_EVOLUCION_POR_DEFECTO =
  "Información insuficiente: todavía no hay suficientes períodos con dato para mostrar una evolución reciente.";
const MENSAJE_COMPARACION_POR_DEFECTO = "Información insuficiente: no hay un período anterior con dato para comparar.";

function mensajeInsuficiente(motivo: MotivoInformacionInsuficiente, porDefecto: string): string {
  return (motivo && MENSAJE_INSUFICIENTE_POR_MOTIVO[motivo]) ?? porDefecto;
}

function formatearFechaHora(fecha: Date): string {
  return fecha.toLocaleString("es-PE", { year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Correccion de validacion real en Windows (2026-11-16): esta funcion
 * solo formatea campos date-only (periodoInicio/periodoFin, siempre
 * persistidos a medianoche UTC exacta -- ver
 * parsearFechaCalendarioEstricta() en src/infra/kpis/otif/declarar.ts).
 * Sin timeZone, toLocaleDateString usa la zona del host; en una zona con
 * offset negativo (ej. America/Lima) la medianoche UTC cae un dia
 * calendario antes en hora local. timeZone: "UTC" fuerza leer el mismo
 * dia que se guardo. formatearFechaHora() (abajo) formatea timestamps
 * reales (createdAt) y queda intencionalmente sin tocar: ahi si
 * corresponde mostrar la hora local del que mira la pantalla. */
function formatearFecha(fecha: Date): string {
  return fecha.toLocaleDateString("es-PE", { year: "numeric", month: "short", day: "2-digit", timeZone: "UTC" });
}

// `unidad` viene de DefinicionKpi.unidad -- hoy siempre "%" para OTIF y
// Fill Rate (ver prisma/seedDefinicionesKpi.ts), pero esta funcion no lo
// asume: si unidad no es "%", muestra el numero crudo con la unidad al
// lado, para que un futuro KPI con otra unidad (ej. "días") no quede mal
// formateado por accidente.
function formatearValorConUnidad(valor: number, unidad: string): string {
  if (unidad === "%") return `${(valor * 100).toFixed(1)}%`;
  return `${valor.toFixed(2)} ${unidad}`;
}

// Mismo criterio que formatearValorConUnidad -- si la unidad no es "%"
// no se asume nada, se muestra la diferencia cruda con la unidad al
// lado.
function formatearDeltaConUnidad(deltaAbsoluto: number, unidad: string): string {
  if (unidad === "%") {
    const puntos = deltaAbsoluto * 100;
    const signo = puntos >= 0 ? "+" : "";
    return `${signo}${puntos.toFixed(1)} puntos`;
  }
  const signo = deltaAbsoluto >= 0 ? "+" : "";
  return `${signo}${deltaAbsoluto.toFixed(2)} ${unidad}`;
}

// Correccion de ronda de revision (bloqueante 1): cargarHistoricoObservacionesKpi()
// se movio a src/infra/kpis/historicoObservacionKpi.ts -- la misma funcion
// ahora la reutiliza tambien derivarOrigenActual.ts para derivar
// ruleVersionOrigen/prioridadOrigen en el servidor, sin duplicar la consulta.

export default async function DetalleObservacionKpi({ codigo, id }: { codigo: CodigoHabilitado; id: string }) {
  if (!esCodigoConDetalleHabilitado(codigo)) {
    // Defensivo -- hoy solo los 2 wrappers de OTIF/Fill Rate llaman a
    // este componente con un codigo fijo en el propio codigo fuente, asi
    // que esto nunca deberia dispararse en producción; existe para que un
    // futuro wrapper de uno de los 7 KPIs sin flujo completo no quede
    // expuesto por accidente antes de construirle su propia pagina.
    notFound();
  }

  const sesion = await requireAdminOrRedirect();
  const client = tenantClient(sesion.empresaId);

  // findFirst (no findUnique) a proposito: permite combinar el id con el
  // filtro de `definicionKpi.codigo` en el mismo WHERE sin pelear con la
  // restriccion de Prisma de que un findUnique solo acepte columnas de
  // una clave unica real -- el aislamiento de tenant lo sigue agregando
  // tenantClient() (injectTenantFilter, src/infra/prisma/tenantScope.ts)
  // exactamente igual que en cualquier otra consulta de este archivo, sin
  // ningun mecanismo nuevo.
  const observacion = await client.observacionKpi.findFirst({
    where: { id, definicionKpi: { codigo } },
    include: {
      cadena: { select: { nombre: true } },
      definicionKpi: { select: { nombre: true, formula: true, unidad: true } },
    },
  });

  if (!observacion) {
    notFound();
  }

  const estadoVisual = clasificarValorObservacionKpi(observacion.valor);
  const unidad = observacion.definicionKpi.unidad;

  let historico: PuntoObservacionKpi[] = [];
  let errorLecturaHistorico = false;
  try {
    historico = await cargarHistoricoObservacionesKpi(client, observacion.cadenaId, observacion.definicionKpiId, observacion.periodoInicio);
  } catch (error) {
    // Mismo ALLOWLIST ya reutilizado en PR1/PR2 (diagnosticoLecturaSeguro(),
    // src/infra/prisma/errores.ts) -- nunca el objeto `error` completo ni
    // su message/stack/query/params/detail/hint.
    const diagnostico = diagnosticoLecturaSeguro(error);
    console.error("KPI_HISTORICO_LECTURA_FALLIDA", {
      observacionId: id,
      nombreClase: diagnostico.nombreClase,
      codigo: diagnostico.codigo,
    });
    errorLecturaHistorico = true;
  }

  const puntoActual: PuntoObservacionKpi = {
    id: observacion.id,
    periodoInicio: observacion.periodoInicio,
    periodoFin: observacion.periodoFin,
    valor: observacion.valor,
    numerador: observacion.numerador,
    denominador: observacion.denominador,
    ruleVersion: observacion.ruleVersion,
  };

  const analisis = errorLecturaHistorico ? null : generarAnalisisObservacionKpi(puntoActual, historico);

  // Incremento 4 PR3 -- candidatos a responsable/creador/finalizador para
  // el formulario de AccionesDecisionKpi.tsx (nunca el componente cliente
  // consulta usuarios por su cuenta). Propio try/catch -- mismo criterio
  // "un fallo de LECTURA nunca tira abajo toda la pagina" ya aplicado al
  // historico de arriba: sin usuarios, el componente simplemente no deja
  // elegir responsable (ver AccionesDecisionKpi.tsx), el resto de la
  // pagina sigue mostrandose igual.
  let usuariosEmpresa: { id: string; nombre: string; email: string }[] = [];
  try {
    usuariosEmpresa = await client.usuario.findMany({
      select: { id: true, nombre: true, email: true },
      orderBy: { nombre: "asc" },
    });
  } catch (error) {
    const diagnostico = diagnosticoLecturaSeguro(error);
    console.error("KPI_USUARIOS_LECTURA_FALLIDA", {
      observacionId: id,
      nombreClase: diagnostico.nombreClase,
      codigo: diagnostico.codigo,
    });
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href={RUTA_HISTORIAL[codigo]} className="text-sm text-slate-500 underline">
          ← Volver a {observacion.definicionKpi.nombre}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">
          {observacion.definicionKpi.nombre} — {observacion.cadena.nombre}
        </h1>
        <p className="text-sm text-slate-600">
          {formatearFecha(observacion.periodoInicio)} – {formatearFecha(observacion.periodoFin)}
        </p>
      </div>

      <div className="rounded border border-slate-200 p-4">
        <p className="text-sm text-slate-500">Fórmula</p>
        <p className="text-sm">{observacion.definicionKpi.formula}</p>
      </div>

      <div className="rounded border border-slate-200 p-4">
        <p className="text-sm text-slate-500">Valor</p>
        {estadoVisual === "SIN_DATOS" ? (
          <>
            <p className="text-3xl font-semibold text-slate-400">--</p>
            <p className="mt-2 text-xs text-amber-700">
              {/* Corregido 2026-11-28 (ronda de correcciones, tras el
                  reporte de entrega): el mensaje original ("no hubo
                  ninguna fila evaluable") es preciso para los 5 KPIs
                  cuyo minimo es 1 fila evaluable -- Variabilidad de lead
                  time es el UNICO que exige un minimo de 2 (ver
                  src/engine/kpis/compartido.ts,
                  calcularDesviacionEstandar()), asi que necesita su
                  propio texto en vez de un mensaje compartido forzado a
                  los 6 por igual. */}
              {codigo === "VARIABILIDAD_LEAD_TIME"
                ? "Sin datos suficientes: se necesitan al menos dos filas evaluables para calcular este indicador."
                : "Sin datos suficientes: no hubo ninguna fila evaluable al confirmar esta observación. No es un valor de cero -- es la ausencia de un resultado calculable."}
            </p>
          </>
        ) : (
          <>
            <p className="text-3xl font-semibold">{formatearValorConUnidad(observacion.valor as number, unidad)}</p>
            {estadoVisual === "CERO_REAL" && (
              <p className="mt-2 text-xs text-amber-700">
                {/* Corregido 2026-11-30 (Variabilidad) y 2026-12-02
                    (auditoria transversal final, los tres KPI de tiempo
                    de incidentes): el mensaje original de CERO_REAL
                    ("ninguna fila evaluada cumplio el criterio") describe
                    correctamente a OTIF/Fill Rate/Stockout/Lead time (una
                    tasa, conteo o promedio de cantidades en 0), pero es
                    impreciso para cualquier KPI de TIEMPO: ahi un valor 0
                    significa "el intervalo entre los dos hitos fue
                    instantaneo", nunca "ninguna fila cumplio un
                    criterio". MENSAJE_CERO_REAL_POR_CODIGO cubre los 4
                    casos especiales conocidos (Variabilidad + los 3 KPI
                    de tiempo de incidentes); cualquier otro codigo sigue
                    usando el mensaje generico de abajo sin ningun
                    cambio. */}
                {MENSAJE_CERO_REAL_POR_CODIGO[codigo] ??
                  "Este valor es 0 porque ninguna fila evaluada cumplió el criterio del KPI en este período -- es un resultado real, no una ausencia de datos."}
              </p>
            )}
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-500">Numerador</p>
          <p className="text-lg">{observacion.numerador === null ? "--" : observacion.numerador}</p>
        </div>
        <div className="rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-500">Denominador</p>
          <p className="text-lg">{observacion.denominador === null ? "--" : observacion.denominador}</p>
        </div>
      </div>

      <div className="rounded border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
        Filas evaluadas/excluidas y las advertencias del cálculo no están disponibles aquí: esos datos solo existen
        de forma transitoria durante la previsualización y la confirmación (no se persisten en esta tabla hoy).
        Verlos de forma duradera requeriría agregar esas columnas al esquema -- fuera del alcance de este cambio, sin
        una migración autorizada.
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-slate-500">Estado del dato</p>
          <p>{ETIQUETA_ESTADO_DATO[observacion.estado] ?? observacion.estado}</p>
        </div>
        <div>
          <p className="text-slate-500">Fuente</p>
          <p>{observacion.fuente}</p>
        </div>
        <div>
          <p className="text-slate-500">Declarada el</p>
          <p>{formatearFechaHora(observacion.createdAt)}</p>
        </div>
        <div>
          <p className="text-slate-500">Versión de regla</p>
          <p>{observacion.ruleVersion}</p>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Esta observación se calculó y persistió de forma síncrona al confirmarla -- no existe, para este KPI, un paso
        de procesamiento asíncrono separado (sin cola de trabajos de por medio), así que no aplican aquí los estados
        de &quot;procesamiento pendiente&quot; ni &quot;procesamiento con errores&quot;.
      </p>

      <div className="rounded border border-slate-200 p-4">
        <h2 className="mb-3 font-medium">Análisis y decisión</h2>

        {errorLecturaHistorico ? (
          <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <p className="font-medium">No se pudo cargar el análisis histórico. Intenta nuevamente.</p>
            <a
              href={`${RUTA_HISTORIAL[codigo]}/observaciones/${id}`}
              className="mt-2 inline-block rounded border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-900 underline"
            >
              Reintentar
            </a>
          </div>
        ) : (
          analisis && (
            <div className="flex flex-col gap-4 text-sm">
              <div>
                <p className="text-slate-500">
                  Evolución reciente ({analisis.tendencia.length} período{analisis.tendencia.length === 1 ? "" : "s"})
                </p>
                {analisis.tendenciaInformacionInsuficiente ? (
                  <p className="mt-1 text-xs text-slate-500">
                    {mensajeInsuficiente(analisis.motivoInformacionInsuficiente, MENSAJE_EVOLUCION_POR_DEFECTO)}
                  </p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-0.5 text-xs text-slate-600">
                    {analisis.tendencia.map((punto) => (
                      <li key={punto.id}>
                        {formatearFecha(punto.periodoInicio)} – {formatearFecha(punto.periodoFin)}:{" "}
                        {punto.valor === null ? "sin datos" : formatearValorConUnidad(punto.valor, unidad)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-slate-500">Comparación contra el período anterior</p>
                {analisis.comparacionInformacionInsuficiente || analisis.variacion === null ? (
                  <p className="mt-1 text-xs text-slate-500">
                    {mensajeInsuficiente(analisis.motivoInformacionInsuficiente, MENSAJE_COMPARACION_POR_DEFECTO)}
                  </p>
                ) : (
                  <div className="mt-1 flex items-center gap-2">
                    <span className={"rounded px-2 py-0.5 text-xs font-medium " + ESTILO_DIRECCION[analisis.variacion.direccion]}>
                      {ETIQUETA_DIRECCION[analisis.variacion.direccion]}
                    </span>{" "}
                    <span className="text-xs text-slate-600">{formatearDeltaConUnidad(analisis.variacion.deltaAbsoluto, unidad)}</span>
                  </div>
                )}
              </div>

              <div>
                <p className="text-slate-500">Descomposición del cambio</p>
                {analisis.causasInformacionInsuficiente ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Información insuficiente: el numerador o el denominador no están disponibles en alguno de los 2
                    períodos para descomponer la variación.
                  </p>
                ) : (
                  <ul className="mt-1 list-disc pl-5 text-xs text-slate-600">
                    {analisis.causasObservables.map((causa, indice) => (
                      <li key={indice}>{causa}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="text-slate-500">Recomendación</p>
                {analisis.recomendacion === null ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Información insuficiente: no hay una comparación posible contra el período anterior.
                  </p>
                ) : (
                  <div className="mt-1 flex flex-col gap-1">
                    <span
                      className={
                        "self-start rounded px-2 py-0.5 text-xs font-medium " + ESTILO_PRIORIDAD[analisis.recomendacion.prioridad]
                      }
                    >
                      {ETIQUETA_PRIORIDAD[analisis.recomendacion.prioridad]}
                    </span>{" "}
                    <span className="text-xs text-slate-600">{analisis.recomendacion.texto}</span>
                  </div>
                )}
              </div>

              {/* Correccion de ronda de revision (bloqueante 4): el
                  historial de acciones ya registradas se muestra SIEMPRE
                  que esta seccion de analisis este disponible -- antes,
                  todo el componente (historial incluido) se ocultaba si
                  el motor no sugeria una accion nueva en ESTE momento,
                  lo cual escondia acciones ya registradas en un analisis
                  anterior. Ahora SOLO el formulario de alta ("Registrar
                  accion") se condiciona a que haya una recomendacion
                  actual de prioridad ALTA/MEDIA -- `recomendacionActual`
                  es null en cualquier otro caso (ver AccionesDecisionKpi.tsx). */}
              <AccionesDecisionKpi
                origen={{ tipo: "OBSERVACION_KPI", observacionKpiId: observacion.id }}
                recomendacionActual={
                  analisis.siguienteAccionPropuesta && analisis.recomendacion
                    ? {
                        prioridad: analisis.recomendacion.prioridad,
                        ruleVersion: observacion.ruleVersion,
                        descripcionSugerida: analisis.siguienteAccionPropuesta,
                      }
                    : null
                }
                usuarios={usuariosEmpresa}
              />
            </div>
          )
        )}
      </div>
    </main>
  );
}
