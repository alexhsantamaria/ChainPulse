// Infraestructura (PURA -- sin Prisma) -- validacion y calculo
// compartidos por previsualizar y confirmar una ObservacionKpi de
// Variabilidad de lead time, tercer KPI del pipeline de los seis
// pendientes (orden confirmado en
// docs/engineering/diseno-leadtime-implementacion-2026-11-27.md:10,
// diseno aprobado en
// chainpulse/auditoria-diseno-variabilidad-leadtime-2026-11-28.md,
// decisiones de Alex del 2026-11-28). Mismo patron que
// infra/kpis/leadTime/declarar.ts -- DUPLICADO deliberadamente, no
// importado desde alli (decision de Alex, 2026-11-28, Seccion 4 de la
// auditoria): evita acoplar la evolucion futura de los dos KPIs, aunque
// hoy comparten la misma forma de fila {proceso, inicio, fin}. Este
// archivo se prueba en declarar.test.ts sin ninguna base de datos. La
// orquestacion que SI toca Prisma vive en ./persistir.ts.
//
// Nivel 1 (modo "manual", aprobado 2026-11-28): el usuario captura
// DIRECTAMENTE una desviacion estandar ya calculada externamente
// (`valorDesviacionDias`) -- NUNCA se inventa un numerador/denominador
// sintetico (no hay una fraccion natural para una desviacion estandar,
// ver src/engine/kpis/compartido.ts, calcularDesviacionEstandar()).
// Interpretacion de "positivo y finito" -- CORREGIDO 2026-11-28 (tras el
// reporte de entrega, Alex confirmo la lectura amplia): numero finito y
// NO NEGATIVO (>= 0), igual que Lead time -- 0 es un caso de borde
// valido (dispersion nula, ej. "todos los lead times midieron
// exactamente lo mismo"). La primera entrega de este archivo habia
// interpretado "positivo" de forma estricta (> 0, rechazando 0); esta
// version reemplaza esa interpretacion.
//
// Nivel 2 (modo "pegado"): tabla de MULTIPLES filas {proceso, inicio,
// fin}, calculada fila a fila con calcularVariabilidadLeadTime() (ya
// construida y probada en src/engine/kpis/variabilidadLeadTime.ts, no se
// reescribe aca). El motor YA exige un minimo de 2 filas evaluables para
// devolver una desviacion -- con menos de 2, devuelve valor=null mas una
// advertencia transitoria (nunca persistida como tal, ver
// DetalleObservacionKpi.tsx). Decision de Alex 2026-11-28: NO se agrega
// ningun rechazo adicional en esta capa por "menos de 2 filas
// evaluables" -- se deja pasar tal cual decide el motor, mismo criterio
// de "nunca bloquear por completitud de negocio" ya aplicado en Lead
// time/OTIF/Stockout.
//
// Duplicados dentro de la misma carga: identico criterio que Lead time
// (decision 2026-11-27 replicada aca, nunca una regla propia nueva) --
// un `proceso` es una etiqueta descriptiva que SI puede repetirse
// legitimamente varias veces en el mismo periodo. Advertencia
// HEURISTICA, NO BLOQUEANTE, idem Lead time.
import { calcularVariabilidadLeadTime, type FilaLeadTime } from "@/engine/kpis/variabilidadLeadTime";
import { RULE_VERSION_KPIS, type ResultadoCalculoKpi } from "@/engine/kpis/constantes";
import {
  MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME,
  MAX_LONGITUD_PROCESO,
} from "@/domain/limitesDeclaracionVariabilidadLeadTime";

export type ModoDeclaracionVariabilidadLeadTime = "manual" | "pegado";

export interface FilaVariabilidadLeadTimeEntrada {
  proceso: string;
  inicio: string; // ISO date, AAAA-MM-DD estricto
  fin: string | null; // null = proceso todavia no cerrado
  advertencia?: string;
}

export type EntradaDeclaracionVariabilidadLeadTime =
  | {
      modo: "manual";
      cadenaId: string;
      periodoInicio: string;
      periodoFin: string;
      valorDesviacionDias: number;
    }
  | {
      modo: "pegado";
      cadenaId: string;
      periodoInicio: string;
      periodoFin: string;
      filas: unknown[];
    };

export type FalloValidacionVariabilidadLeadTime =
  | { error: "DATOS_INVALIDOS" }
  | { error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" }
  | { error: "DEMASIADAS_FILAS"; limite: number; recibidas: number };

export type ResultadoPrevisualizarVariabilidadLeadTime =
  | { ok: true; resultado: ResultadoCalculoKpi; filasInterpretadas?: FilaVariabilidadLeadTimeEntrada[] }
  | ({ ok: false } & FalloValidacionVariabilidadLeadTime);

const FILAS_DE_MUESTRA = 10;

export const MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME =
  "Posible duplicado dentro de esta carga; verificar antes de confirmar.";

const FORMATO_FECHA_ESTRICTO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parsearFechaCalendarioEstricta(valor: string): Date | null {
  const coincidencia = FORMATO_FECHA_ESTRICTO.exec(valor);
  if (!coincidencia) return null;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) {
    return null;
  }
  return fecha;
}

function periodoValido(periodoInicio: string, periodoFin: string): { inicio: Date; fin: Date } | null {
  const inicio = parsearFechaCalendarioEstricta(periodoInicio);
  const fin = parsearFechaCalendarioEstricta(periodoFin);
  if (!inicio || !fin) return null;
  if (inicio.getTime() > fin.getTime()) return null;
  return { inicio, fin };
}

function esObjetoFilaCandidato(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

interface FilaVariabilidadLeadTimeValidada {
  motor: FilaLeadTime;
  entrada: FilaVariabilidadLeadTimeEntrada;
  claveDuplicado: string;
}

function construirFilaVariabilidadLeadTime(filaCruda: unknown): FilaVariabilidadLeadTimeValidada | null {
  if (!esObjetoFilaCandidato(filaCruda)) return null;

  if (typeof filaCruda.proceso !== "string") return null;
  const procesoOriginal = filaCruda.proceso;
  const proceso = procesoOriginal.trim();
  if (proceso.length === 0 || proceso.length > MAX_LONGITUD_PROCESO) return null;

  if (typeof filaCruda.inicio !== "string") return null;
  const inicioTexto = filaCruda.inicio;
  const inicio = parsearFechaCalendarioEstricta(inicioTexto);
  if (!inicio) return null;

  const finCrudo = filaCruda.fin;
  if (finCrudo !== null && typeof finCrudo !== "string") return null;
  let fin: Date | null = null;
  let finTexto: string | null = null;
  if (finCrudo !== null) {
    fin = parsearFechaCalendarioEstricta(finCrudo);
    if (!fin) return null;
    finTexto = finCrudo;
  }

  const claveDuplicado = `${proceso}\u0000${inicio.getTime()}\u0000${fin === null ? "null" : fin.getTime()}`;

  return {
    motor: { proceso, inicio, fin },
    entrada: { proceso: procesoOriginal, inicio: inicioTexto, fin: finTexto },
    claveDuplicado,
  };
}

/**
 * Valida y calcula una observacion Variabilidad de lead time a partir
 * del payload del cliente -- NUNCA persiste. Reutilizada tal cual por
 * confirmarObservacionVariabilidadLeadTime() (persistir.ts).
 *
 * Manual: `valorDesviacionDias` debe ser un numero finito y NO NEGATIVO
 * (>= 0 -- ver nota de cabecera sobre la interpretacion de "positivo",
 * corregida 2026-11-28). El resultado se construye DIRECTAMENTE (nunca pasa por
 * calcularVariabilidadLeadTime(), que exigiria al menos 2 filas) --
 * decision confirmada 2026-11-28: numerador/denominador quedan `null`,
 * igual que en modo pegado.
 *
 * Pegado: calcularVariabilidadLeadTime() decide fila por fila que se
 * excluye por datos de negocio incompletos, y exige internamente un
 * minimo de 2 filas evaluables para devolver una desviacion (si hay
 * menos, valor=null + advertencia, NUNCA un rechazo de la carga completa
 * -- decision de Alex 2026-11-28, no se agrega ninguna regla de minimo
 * en esta capa). CUALQUIER problema de FORMATO (no de negocio) rechaza
 * la carga COMPLETA, mismo criterio que Lead time/OTIF.
 */
export function previsualizarObservacionVariabilidadLeadTime(
  entrada: EntradaDeclaracionVariabilidadLeadTime,
): ResultadoPrevisualizarVariabilidadLeadTime {
  if (!entrada.cadenaId) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const periodo = periodoValido(entrada.periodoInicio, entrada.periodoFin);
  if (!periodo) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  if (entrada.modo === "manual") {
    if (!Number.isFinite(entrada.valorDesviacionDias) || entrada.valorDesviacionDias < 0) {
      return { ok: false, error: "DATOS_INVALIDOS" };
    }

    const resultado: ResultadoCalculoKpi = {
      valor: entrada.valorDesviacionDias,
      numerador: null,
      denominador: null,
      filasEvaluadas: 1,
      filasExcluidas: 0,
      cobertura: 1,
      advertencias: [],
      ruleVersion: RULE_VERSION_KPIS,
    };
    return { ok: true, resultado };
  }

  // modo "pegado"
  if (!Array.isArray(entrada.filas) || entrada.filas.length === 0) {
    return { ok: false, error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" };
  }

  if (entrada.filas.length > MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME) {
    return {
      ok: false,
      error: "DEMASIADAS_FILAS",
      limite: MAX_FILAS_PEGADO_VARIABILIDAD_LEAD_TIME,
      recibidas: entrada.filas.length,
    };
  }

  const filasMotor: FilaLeadTime[] = [];
  const filasValidadas: FilaVariabilidadLeadTimeEntrada[] = [];
  const clavesDuplicado: string[] = [];
  for (const filaCruda of entrada.filas) {
    const filaConstruida = construirFilaVariabilidadLeadTime(filaCruda);
    if (!filaConstruida) {
      return { ok: false, error: "DATOS_INVALIDOS" };
    }
    filasMotor.push(filaConstruida.motor);
    filasValidadas.push(filaConstruida.entrada);
    clavesDuplicado.push(filaConstruida.claveDuplicado);
  }

  const conteoClaves = new Map<string, number>();
  for (const clave of clavesDuplicado) {
    conteoClaves.set(clave, (conteoClaves.get(clave) ?? 0) + 1);
  }
  for (let i = 0; i < filasValidadas.length; i++) {
    const claveDuplicado = clavesDuplicado[i];
    const filaValidada = filasValidadas[i];

    if (claveDuplicado === undefined || filaValidada === undefined) {
      continue;
    }

    if ((conteoClaves.get(claveDuplicado) ?? 0) > 1) {
      filasValidadas[i] = {
        ...filaValidada,
        advertencia: MENSAJE_ADVERTENCIA_DUPLICADO_VARIABILIDAD_LEAD_TIME,
      };
    }
  }

  const resultado = calcularVariabilidadLeadTime(filasMotor);
  return { ok: true, resultado, filasInterpretadas: filasValidadas.slice(0, FILAS_DE_MUESTRA) };
}
