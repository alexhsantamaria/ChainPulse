// Infraestructura (PURA -- sin Prisma) -- validacion y calculo
// compartidos por previsualizar y confirmar una ObservacionKpi de
// Stockout. Autorizado por Alex 2026-11-28 -- ver
// docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md. Mismo
// motivo que src/infra/kpis/leadTime/declarar.ts para no importar Prisma
// aca: se prueba en declarar.test.ts sin ninguna base de datos.
//
// DIFERENCIA DELIBERADA respecto a OTIF/Fill Rate/Lead time: esta funcion
// recibe la zona horaria EFECTIVA ya resuelta (`zonaHorariaEfectiva`)
// como parametro explicito, en vez de resolverla aca -- resolverla
// requiere leer Cadena.zonaHoraria y DefinicionKpi.zonaHoraria (Prisma),
// algo que ninguna otra previsualizacion de este catalogo necesita hacer.
// Esa resolucion (con Prisma) vive en ./persistir.ts, que la pasa ya
// resuelta tanto a la ruta de previsualizar como a la de confirmar -- ver
// el comentario de cabecera de persistir.ts para el porque de esta
// diferencia estructural respecto al patron hermano.
//
// Nivel 1 (modo "manual"): el usuario captura UNA SOLA observacion
// (sku + ubicacion + fecha de corte + stock disponible + activo?) -- los
// mismos 5 campos reales del motor (src/engine/kpis/stockout.ts),
// NUNCA un numerador/denominador sintetico ni un porcentaje ya calculado
// a mano. Decision de diseno (Alex, 2026-11-28, autorizacion de
// implementacion): a diferencia del agregado manual de OTIF/Fill Rate
// (un ratio estimable a ojo) y del promedio ya calculado de Lead time,
// Stockout NO puede aceptar un valor ya agregado sin perder las reglas de
// dedup/conflicto/anomalia del motor -- por eso el modo "manual" se
// alimenta a traves de la MISMA calcularStockout() que el modo "pegado",
// con un array de una sola fila. Esto significa que una unica observacion
// manual SIEMPRE produce cobertura 0 o 1 (nunca una fraccion intermedia),
// y puede devolver `valor: null` si esa unica fila se excluye (stock
// faltante/no numerico o producto inactivo) -- comportamiento correcto y
// esperado del motor, no un caso especial de este archivo.
//
// Nivel 2 (modo "pegado"): tabla de MULTIPLES filas, calculada con
// calcularStockout() (ya construida y probada en
// src/engine/kpis/stockout.ts, NO se reescribe ni se modifica aca --
// "cerrado", ver cabecera de ese archivo). El motor YA resuelve
// duplicados/conflictos/anomalias internamente (a diferencia de Lead
// time, que necesito una advertencia heuristica propia en ESTE archivo) --
// este archivo nunca duplica esa logica, solo valida la FORMA de cada
// fila antes de pasarla al motor.
import { calcularStockout, type FilaStockout } from "@/engine/kpis/stockout";
import { diaEnZona } from "@/engine/kpis/compartido";
import { RULE_VERSION_KPIS, type ResultadoCalculoKpi } from "@/engine/kpis/constantes";
import {
  MAX_FILAS_PEGADO_STOCKOUT,
  MAX_LONGITUD_SKU,
  MAX_LONGITUD_UBICACION,
} from "@/domain/limitesDeclaracionStockout";

// Mismo rotulo que ya usan OTIF/Fill Rate/Lead time para `fuente`.
export type ModoDeclaracionStockout = "manual" | "pegado";

export interface FilaStockoutEntrada {
  sku: string;
  ubicacion: string;
  fechaCorte: string; // ISO date, AAAA-MM-DD estricto, tal como lo ingreso el usuario
  stockDisponible: number | null; // null = faltante/no declarado -- el motor lo excluye y lo informa (regla 3), nunca se convierte en 0
  activo: boolean; // siempre explicito en la entrada devuelta (el motor trata un `activo` ausente como true -- aca se normaliza para que la UI nunca tenga que replicar ese default)
}

export type EntradaDeclaracionStockout =
  | {
      modo: "manual";
      cadenaId: string;
      periodoInicio: string; // ISO date, AAAA-MM-DD estricto -- periodo de la observacion (Capa A), independiente de la fecha de corte de la fila (Capa B)
      periodoFin: string;
      // Payload de RED tal cual llega (JSON.parse), nunca validado
      // todavia -- construirFilaStockout() (mas abajo) es el UNICO lugar
      // que valida su forma real, elemento por elemento. Mismo criterio
      // que entrada.filas del modo "pegado": un objeto, nunca un array.
      fila: unknown;
    }
  | {
      modo: "pegado";
      cadenaId: string;
      periodoInicio: string;
      periodoFin: string;
      filas: unknown[];
    };

// Fallos de validacion con detalle estructurado -- mismo criterio que
// FalloValidacionLeadTime: nunca datos sensibles (solo limites/conteos).
export type FalloValidacionStockout =
  | { error: "DATOS_INVALIDOS" }
  | { error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" }
  | { error: "DEMASIADAS_FILAS"; limite: number; recibidas: number }
  // Devuelto ANTES de calcular/persistir, nunca reflejando el valor
  // recibido (ver src/domain/zonaHoraria.ts, resolverZonaHorariaEfectiva()).
  | { error: "ZONA_HORARIA_NO_CONFIGURADA" };

export type ResultadoPrevisualizarStockout =
  | { ok: true; resultado: ResultadoCalculoKpi; filasInterpretadas?: FilaStockoutEntrada[]; zonaHorariaEfectiva: string }
  | ({ ok: false } & FalloValidacionStockout);

// Mismo numero y mismo criterio que FILAS_DE_MUESTRA de Lead time/OTIF --
// nunca el array completo, solo para que la UI confirme "asi se va a
// interpretar tu tabla" antes de confirmar.
const FILAS_DE_MUESTRA = 10;

const FORMATO_FECHA_ESTRICTO = /^(\d{4})-(\d{2})-(\d{2})$/;

function fechaValidaEnCalendario(anio: number, mes: number, dia: number, fecha: Date): boolean {
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

/**
 * Parsea una fecha calendario AAAA-MM-DD ESTRICTA, anclada a MEDIANOCHE
 * UTC -- mismo criterio que parsearFechaCalendarioEstricta() de Lead
 * time/OTIF, usado SOLO para periodoInicio/periodoFin (Capa A: el
 * periodo declarado de la observacion, mostrado siempre con
 * timeZone:"UTC" en la UI -- nunca la fecha de corte por fila, que es
 * Capa B y usa el ancla de MEDIODIA de abajo).
 */
export function parsearPeriodoEstrictoUTC(valor: string): Date | null {
  const coincidencia = FORMATO_FECHA_ESTRICTO.exec(valor);
  if (!coincidencia) return null;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (!fechaValidaEnCalendario(anio, mes, dia, fecha)) return null;
  return fecha;
}

/**
 * Offset (en minutos) de `zona` respecto a UTC en el instante exacto
 * `instanteMs` -- SIN aritmetica manual de offsets fijos: se deriva
 * formateando ese instante con Intl.DateTimeFormat en `zona`,
 * reinterpretando los componentes resultantes como si fueran UTC, y
 * restando el instante original. Positivo si `zona` esta ADELANTE de UTC
 * (ej. Pacific/Kiritimati), negativo si esta ATRAS (ej. America/Lima).
 * Varia segun DST donde aplique -- por eso se evalua en el instante
 * concreto en cada llamada, nunca con una tabla fija por zona.
 */
function offsetMinutosEnInstante(instanteMs: number, zona: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: zona,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const partes = formatter.formatToParts(new Date(instanteMs));
  const obtener = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value ?? NaN);
  const anio = obtener("year");
  const mes = obtener("month");
  const dia = obtener("day");
  // Defensivo: hourCycle "h23" deberia formatear medianoche como "00", no
  // "24" -- verificado empiricamente (node -e, 2026-11-28) en las zonas
  // usadas por este modulo antes de escribir esta funcion. Si algun
  // entorno llegara a devolver "24" de todos modos, se normaliza aca en
  // vez de propagar una hora fuera de rango a Date.UTC.
  const horaCruda = obtener("hour");
  const hora = horaCruda === 24 ? 0 : horaCruda;
  const minuto = obtener("minute");
  const segundo = obtener("second");
  const comoUtc = Date.UTC(anio, mes - 1, dia, hora, minuto, segundo);
  return (comoUtc - instanteMs) / 60000;
}

// Fixed-point: 1-2 iteraciones bastan en la practica (un solo cruce de
// DST entre el candidato ingenuo y el real); 4 deja margen amplio sin
// costo real (son unas pocas llamadas a Intl.DateTimeFormat, nunca una
// consulta ni E/S).
const INTENTOS_CONVERGENCIA_OFFSET = 4;

/**
 * Resuelve la fecha de corte AAAA-MM-DD ESTRICTA de UNA fila (Capa B) a
 * un instante (Date) que, reinterpretado en `zona` via diaEnZona() (el
 * MISMO helper que calcularStockout() ya usa internamente para agrupar
 * por dia calendario -- src/engine/kpis/compartido.ts), reproduce
 * EXACTAMENTE ese mismo dia calendario -- para CUALQUIER zona horaria
 * IANA aceptada (ver src/domain/zonaHoraria.ts), no solo un rango de
 * offsets asumido.
 *
 * CORRECCION (Alex, 2026-11-28, segunda ronda de revision): la primera
 * entrega de este modulo anclaba SIEMPRE a mediodia UTC fijo (replicando
 * el patron de Cobertura, fechaCorteDesdeIso() en
 * src/domain/interpretarFilaCoberturaCsv.ts), asumiendo que eso bastaba
 * para cualquier zona entre UTC-12 y UTC+11 -- un supuesto INCORRECTO
 * para zonas con offset mayor (ej. Pacific/Kiritimati, UTC+14: mediodia
 * UTC cae en la madrugada del dia SIGUIENTE alla, corriendo la fecha un
 * dia). Esta version ancla a MEDIODIA LOCAL EN LA ZONA DE DESTINO (nunca
 * UTC fijo), calculando el offset REAL de esa zona en ese instante via
 * Intl.DateTimeFormat (offsetMinutosEnInstante(), arriba) -- nunca una
 * tabla de offsets fija ni aritmetica manual -- y convergiendo en un
 * punto fijo (maximo INTENTOS_CONVERGENCIA_OFFSET iteraciones). Mediodia
 * (en vez de medianoche) se conserva como punto de partida porque evita
 * casi cualquier hueco de transicion de DST (la inmensa mayoria ocurre
 * entre medianoche y las 4am local) -- pero la garantia real no es la
 * hora elegida, es la VERIFICACION explicita de abajo via diaEnZona().
 *
 * Si el dia calendario pedido simplemente NO es representable en esa
 * zona, esta funcion devuelve null en vez de un instante que en realidad
 * representa OTRO dia -- el caller lo trata como DATOS_INVALIDOS, igual
 * que cualquier otra fila con forma invalida. Casos reales encontrados
 * durante las pruebas (ver declarar.test.ts): una fecha de calendario
 * inexistente (ej. 2026-02-30) y un cambio HISTORICO de linea de fecha
 * que elimina un dia calendario completo en una zona (Pacific/Apia salto
 * del 2011-12-29 directo al 2011-12-31 -- el 2011-12-30 nunca existio
 * alli).
 */
export function resolverFechaCorteEnZona(valor: string, zona: string): Date | null {
  const coincidencia = FORMATO_FECHA_ESTRICTO.exec(valor);
  if (!coincidencia) return null;
  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;

  const objetivoComoUtc = Date.UTC(anio, mes - 1, dia, 12, 0, 0, 0);
  let candidato = objetivoComoUtc;
  for (let intento = 0; intento < INTENTOS_CONVERGENCIA_OFFSET; intento++) {
    const offsetMin = offsetMinutosEnInstante(candidato, zona);
    const nuevoCandidato = objetivoComoUtc - offsetMin * 60000;
    if (nuevoCandidato === candidato) break;
    candidato = nuevoCandidato;
  }

  const fecha = new Date(candidato);
  if (diaEnZona(fecha, zona) !== valor) return null;
  return fecha;
}

function periodoValido(periodoInicio: string, periodoFin: string): { inicio: Date; fin: Date } | null {
  const inicio = parsearPeriodoEstrictoUTC(periodoInicio);
  const fin = parsearPeriodoEstrictoUTC(periodoFin);
  if (!inicio || !fin) return null;
  if (inicio.getTime() > fin.getTime()) return null;
  return { inicio, fin };
}

// Objeto simple (nunca null, nunca un array) -- mismo criterio que
// esObjetoFilaCandidato() de Lead time/OTIF.
function esObjetoFilaCandidato(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

interface FilaStockoutValidada {
  motor: FilaStockout;
  entrada: FilaStockoutEntrada;
}

/**
 * Valida la forma de una fila cruda de Stockout -- cada propiedad se
 * valida por tipo ANTES de usarla, nunca lanza, nunca deja pasar un valor
 * a medio validar (mismo criterio que construirFilaLeadTime()/
 * construirFilaOtif()).
 *
 * `stockDisponible`: AUSENTE (undefined) rechaza la fila como
 * DATOS_INVALIDOS -- NO se trata como equivalente a `null` (mismo
 * criterio que el campo `fin` de Lead time: un campo que falta por
 * completo es un error de FORMATO del payload, nunca un dato de negocio).
 * `stockDisponible: null` explicito SI es un dato de negocio valido
 * (stock no declarado para esta observacion) -- se pasa tal cual al
 * motor, que decide excluirlo del calculo (regla 3 de stockout.ts). Un
 * valor numerico NO finito (NaN) se acepta en esta validacion de FORMA
 * (es de tipo "number") y se deja que el motor lo excluya por su propia
 * regla (esValorValido() en stockout.ts ya rechaza no-finitos) -- esta
 * funcion nunca duplica esa decision.
 *
 * `activo`: opcional -- AUSENTE es valido y se normaliza a `true` aca
 * mismo (el motor trata un `activo` ausente como true por su cuenta,
 * pero esta funcion lo normaliza para que `entrada.activo` nunca sea
 * `undefined` de cara a la UI). Presente pero de otro tipo que boolean
 * rechaza la fila.
 */
function construirFilaStockout(filaCruda: unknown, zona: string): FilaStockoutValidada | null {
  if (!esObjetoFilaCandidato(filaCruda)) return null;

  if (typeof filaCruda.sku !== "string") return null;
  const skuOriginal = filaCruda.sku;
  const sku = skuOriginal.trim();
  if (sku.length === 0 || sku.length > MAX_LONGITUD_SKU) return null;

  if (typeof filaCruda.ubicacion !== "string") return null;
  const ubicacionOriginal = filaCruda.ubicacion;
  const ubicacion = ubicacionOriginal.trim();
  if (ubicacion.length === 0 || ubicacion.length > MAX_LONGITUD_UBICACION) return null;

  if (typeof filaCruda.fechaCorte !== "string") return null;
  const fechaCorteTexto = filaCruda.fechaCorte;
  const fechaCorte = resolverFechaCorteEnZona(fechaCorteTexto, zona);
  if (!fechaCorte) return null;

  // stockDisponible: AUSENTE rechaza (ver comentario de cabecera de esta
  // funcion) -- `in` distingue "la clave no esta" de "la clave esta con
  // valor undefined" de la misma forma, ambas se tratan igual aca
  // (cualquiera de las dos es un payload con forma invalida).
  if (!("stockDisponible" in filaCruda)) return null;
  const stockCrudo = filaCruda.stockDisponible;
  if (stockCrudo !== null && typeof stockCrudo !== "number") return null;
  const stockDisponible: number | null = stockCrudo;

  let activo = true;
  if ("activo" in filaCruda && filaCruda.activo !== undefined) {
    if (typeof filaCruda.activo !== "boolean") return null;
    activo = filaCruda.activo;
  }

  return {
    motor: { sku, ubicacion, fecha: fechaCorte, stockDisponible, activo },
    entrada: { sku: skuOriginal, ubicacion: ubicacionOriginal, fechaCorte: fechaCorteTexto, stockDisponible, activo },
  };
}

/**
 * Valida y calcula una observacion Stockout a partir del payload del
 * cliente y la zona horaria YA RESUELTA por el caller (ver comentario de
 * cabecera) -- NUNCA persiste. Reutilizada tal cual por
 * confirmarObservacionStockout() (persistir.ts) para recalcular
 * server-side antes de guardar.
 */
export function previsualizarObservacionStockout(
  entrada: EntradaDeclaracionStockout,
  zonaHorariaEfectiva: string,
): ResultadoPrevisualizarStockout {
  if (!entrada.cadenaId) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const periodo = periodoValido(entrada.periodoInicio, entrada.periodoFin);
  if (!periodo) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  if (entrada.modo === "manual") {
    const filaConstruida = construirFilaStockout(entrada.fila, zonaHorariaEfectiva);
    if (!filaConstruida) {
      return { ok: false, error: "DATOS_INVALIDOS" };
    }
    const resultado = calcularStockout([filaConstruida.motor], zonaHorariaEfectiva);
    return { ok: true, resultado, filasInterpretadas: [filaConstruida.entrada], zonaHorariaEfectiva };
  }

  // modo "pegado"
  if (!Array.isArray(entrada.filas) || entrada.filas.length === 0) {
    return { ok: false, error: "TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES" };
  }

  if (entrada.filas.length > MAX_FILAS_PEGADO_STOCKOUT) {
    return { ok: false, error: "DEMASIADAS_FILAS", limite: MAX_FILAS_PEGADO_STOCKOUT, recibidas: entrada.filas.length };
  }

  const filasMotor: FilaStockout[] = [];
  const filasValidadas: FilaStockoutEntrada[] = [];
  for (const filaCruda of entrada.filas) {
    const filaConstruida = construirFilaStockout(filaCruda, zonaHorariaEfectiva);
    if (!filaConstruida) {
      // Error de FORMATO del payload -- rechaza la peticion COMPLETA,
      // mismo criterio que Lead time/OTIF. NUNCA excluye una fila en
      // silencio ni intenta seguir con las demas.
      return { ok: false, error: "DATOS_INVALIDOS" };
    }
    filasMotor.push(filaConstruida.motor);
    filasValidadas.push(filaConstruida.entrada);
  }

  // calcularStockout() YA resuelve duplicados (colapso/conflicto) y
  // anomalias (negativos) internamente -- esta funcion nunca re-implementa
  // ni anticipa esa logica, solo pasa las filas validadas tal cual.
  const resultado = calcularStockout(filasMotor, zonaHorariaEfectiva);
  return { ok: true, resultado, filasInterpretadas: filasValidadas.slice(0, FILAS_DE_MUESTRA), zonaHorariaEfectiva };
}

// Reexportado para que persistir.ts nunca tenga que reconstruir RULE_VERSION_KPIS
// por su cuenta -- igual patron que leadTime/otif ya hacen vía
// ResultadoCalculoKpi.ruleVersion (ver comentario en persistir.ts).
export { RULE_VERSION_KPIS };
