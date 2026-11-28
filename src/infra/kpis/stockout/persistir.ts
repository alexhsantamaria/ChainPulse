// Infraestructura -- orquestacion de previsualizarObservacionStockoutConZona()
// y confirmarObservacionStockout(): toca Prisma (tenantClient + prisma
// base), a diferencia de declarar.ts (puro). Autorizado por Alex
// 2026-11-28 -- ver docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
//
// DIFERENCIA ESTRUCTURAL DELIBERADA respecto a OTIF/Fill Rate/Lead time:
// en ese patron hermano, SOLO confirmar toca Prisma -- previsualizar es
// enteramente pura (ver el comentario de cabecera de
// otif/declarar.ts/leadTime/declarar.ts: "la existencia de la cadena se
// valida recien al confirmar"). En Stockout, la PREVISUALIZACION MISMA
// necesita la zona horaria efectiva (Cadena.zonaHoraria ??
// DefinicionKpi.zonaHoraria) para calcular correctamente el dia
// calendario de cada fila -- sin ese dato resuelto, calcularStockout() no
// puede ni empezar. Por eso este archivo expone
// previsualizarObservacionStockoutConZona() (usada por la ruta de
// previsualizar) ADEMAS de confirmarObservacionStockout() -- ambas
// comparten resolverContextoStockout() de mas abajo para no resolver la
// zona por dos caminos distintos.
//
// ZONA HISTORICA INMUTABLE (correccion de Alex, 2026-11-28, segunda
// ronda de revision -- reemplaza el criterio de la primera entrega, ver
// el historial de persistir.test.ts): la PRIMERA entrega de este archivo
// interpretaba "historico inmutable" como "la fila se recalcula con la
// configuracion VIGENTE en cada reconfirmacion" (igual que valor/
// numerador/ruleVersion). Alex corrigio ese criterio explicitamente: una
// observacion YA EXISTENTE (identificada por su clave unica de upsert)
// que YA tiene una zonaHorariaReferencia persistida debe CONSERVAR esa
// zona para siempre, tanto al previsualizar como al reconfirmar -- un
// cambio posterior en Cadena.zonaHoraria o DefinicionKpi.zonaHoraria
// NUNCA debe alterar el dia calendario ya usado para calcular una
// observacion existente. Precedencia completa, en orden:
//
//   observacion existente.zonaHorariaReferencia
//   ?? cadena.zonaHoraria
//   ?? definicionKpi.zonaHoraria
//
// Solo una observacion NUEVA (ninguna fila con esa clave unica todavia)
// o una fila HEREDADA cuya zonaHorariaReferencia sea null resuelve desde
// la configuracion vigente -- y esa resolucion queda fijada para siempre
// en esa fila a partir de su primera confirmacion. resolverContextoStockout()
// de mas abajo implementa esta precedencia completa (busca la fila
// existente ANTES de resolver Cadena/DefinicionKpi).
import { EstadoDato } from "@prisma/client";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { resolverZonaHorariaEfectiva } from "@/domain/zonaHoraria";
import {
  previsualizarObservacionStockout,
  parsearPeriodoEstrictoUTC,
  type EntradaDeclaracionStockout,
  type FalloValidacionStockout,
  type FilaStockoutEntrada,
} from "./declarar";
import type { ModoDeclaracionStockout } from "./declarar";
import type { ResultadoCalculoKpi } from "@/engine/kpis/constantes";

export interface ContextoStockout {
  empresaId: string;
}

type FalloResolverContexto =
  | { ok: false; error: "CADENA_INEXISTENTE" }
  | { ok: false; error: "DEFINICION_KPI_NO_DISPONIBLE" }
  | { ok: false; error: "ZONA_HORARIA_NO_CONFIGURADA" }
  // Periodo con formato invalido o periodoInicio > periodoFin -- se
  // detecta aca (antes de lo que antes era el UNICO lugar,
  // previsualizarObservacionStockout() en declarar.ts) porque
  // resolverContextoStockout() ahora necesita el periodo YA parseado
  // para buscar la observacion existente por su clave unica (ver abajo).
  // previsualizarObservacionStockout() sigue validando el periodo de
  // nuevo por su cuenta (nunca confia en que este archivo ya lo hizo) --
  // la duplicacion es intencional, mismo criterio de "cada capa valida
  // lo suyo" que el resto del catalogo.
  | { ok: false; error: "DATOS_INVALIDOS" };

interface ContextoResueltoStockout {
  definicionKpiId: string;
  zonaHorariaEfectiva: string;
}

type ResultadoResolverContexto = { ok: true; contexto: ContextoResueltoStockout } | FalloResolverContexto;

/**
 * Resuelve, DENTRO del scope de tenant (`cliente`), la DefinicionKpi
 * STOCKOUT publicada y la zona horaria EFECTIVA a usar para `entrada` --
 * compartido por previsualizar y confirmar para que ninguna de las dos
 * rutas resuelva la zona por un camino distinto. cadenaId se resuelve
 * DENTRO del tenantClient (mismo criterio de aislamiento que
 * confirmarObservacionLeadTime()/confirmarObservacionOtif()).
 *
 * ZONA HISTORICA INMUTABLE (ver comentario de cabecera del archivo): SI
 * ya existe una ObservacionKpi para la clave unica EXACTA de `entrada`
 * (cadenaId+definicionKpiId+periodoInicio+periodoFin+fuente) y esa fila
 * YA tiene una zonaHorariaReferencia persistida, esa zona se reutiliza
 * tal cual -- Cadena.zonaHoraria/DefinicionKpi.zonaHoraria NUNCA se
 * consultan para decidir la zona en ese caso (solo se leen para tenerlas
 * disponibles por si hiciera falta el fallback). Esto requiere parsear el
 * periodo y calcular `fuente` ANTES de poder hacer esa busqueda -- por
 * eso esta funcion ahora recibe `entrada` completa, no solo `cadenaId`.
 */
async function resolverContextoStockout(
  cliente: ReturnType<typeof tenantClient>,
  entrada: EntradaDeclaracionStockout,
): Promise<ResultadoResolverContexto> {
  if (!entrada.cadenaId) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const cadena = await cliente.cadena.findUnique({ where: { id: entrada.cadenaId }, select: { zonaHoraria: true } });
  if (!cadena) {
    return { ok: false, error: "CADENA_INEXISTENTE" };
  }

  const definicionKpi = await prisma.definicionKpi.findFirst({
    where: { codigo: "STOCKOUT", estado: "PUBLICADA" },
    orderBy: { numero: "desc" },
    select: { id: true, zonaHoraria: true },
  });
  if (!definicionKpi) {
    // prisma/seedDefinicionesKpi.ts ya declara la entrada STOCKOUT -- si
    // todavia no llego a estado PUBLICADA en este entorno, fallar con un
    // mensaje claro en vez de un 500 opaco (mismo criterio que OTIF/Lead
    // time).
    logError("infra/kpis/stockout/persistir", new Error("DefinicionKpi STOCKOUT no encontrada o no publicada"));
    return { ok: false, error: "DEFINICION_KPI_NO_DISPONIBLE" };
  }

  // Mismo parser ESTRICTO que previsualizarObservacionStockout() (declarar.ts)
  // vuelve a aplicar sobre la misma entrada -- replicado aca en vez de
  // exportado porque periodoValido() de declarar.ts es privado por
  // convencion en TODOS los modulos hermanos (leadTime/otif/fillRate/otif
  // tampoco lo exportan).
  const periodoInicio = parsearPeriodoEstrictoUTC(entrada.periodoInicio);
  const periodoFin = parsearPeriodoEstrictoUTC(entrada.periodoFin);
  if (!periodoInicio || !periodoFin || periodoInicio.getTime() > periodoFin.getTime()) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const fuente: ModoDeclaracionStockout = entrada.modo === "manual" ? "manual" : "pegado";

  const existente = await cliente.observacionKpi.findUnique({
    where: {
      cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: {
        cadenaId: entrada.cadenaId,
        definicionKpiId: definicionKpi.id,
        periodoInicio,
        periodoFin,
        fuente,
      },
    },
    select: { zonaHorariaReferencia: true },
  });

  if (existente?.zonaHorariaReferencia) {
    return {
      ok: true,
      contexto: { definicionKpiId: definicionKpi.id, zonaHorariaEfectiva: existente.zonaHorariaReferencia },
    };
  }

  // Sin fila existente (observacion NUEVA), o fila heredada con
  // zonaHorariaReferencia todavia null -- en ambos casos se resuelve
  // desde la configuracion VIGENTE, igual que antes de esta correccion.
  const resuelto = resolverZonaHorariaEfectiva({
    cadenaZonaHoraria: cadena.zonaHoraria,
    definicionKpiZonaHoraria: definicionKpi.zonaHoraria,
  });
  if (!resuelto.ok) {
    return { ok: false, error: "ZONA_HORARIA_NO_CONFIGURADA" };
  }

  return { ok: true, contexto: { definicionKpiId: definicionKpi.id, zonaHorariaEfectiva: resuelto.zonaHoraria } };
}

export type ResultadoPrevisualizarStockoutConZona =
  | { ok: true; resultado: ResultadoCalculoKpi; filasInterpretadas?: FilaStockoutEntrada[]; zonaHorariaEfectiva: string }
  | ({ ok: false } & FalloValidacionStockout)
  | FalloResolverContexto;

/**
 * Resuelve la zona horaria efectiva (Prisma) y PREVISUALIZA (nunca
 * persiste) una observacion Stockout -- usada por
 * api/kpis/stockout/observaciones/previsualizar/route.ts. cadenaId se
 * valida barato ANTES de tocar la base (mismo criterio de "no gastar una
 * consulta en un payload obviamente invalido" que el resto del
 * catalogo) -- el resto de la validacion de forma (periodo/filas) ocurre
 * DESPUES de resolver la zona, dentro de previsualizarObservacionStockout()
 * (declarar.ts), que SI puede gastar esa consulta porque ya sabemos que
 * hay, al menos, una cadena real detras del cadenaId recibido.
 */
export async function previsualizarObservacionStockoutConZona(
  entrada: EntradaDeclaracionStockout,
  contexto: ContextoStockout,
): Promise<ResultadoPrevisualizarStockoutConZona> {
  if (!entrada.cadenaId) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const cliente = tenantClient(contexto.empresaId);
  const resolucion = await resolverContextoStockout(cliente, entrada);
  if (!resolucion.ok) {
    return resolucion;
  }

  return previsualizarObservacionStockout(entrada, resolucion.contexto.zonaHorariaEfectiva);
}

export type ResultadoConfirmarStockout =
  | { ok: true; resultado: ResultadoCalculoKpi; observacionId: string; zonaHorariaEfectiva: string }
  | ({ ok: false } & FalloValidacionStockout)
  | FalloResolverContexto;

/**
 * Recalcula server-side (nunca confia en un `valor` enviado por el
 * cliente) y hace upsert de la ObservacionKpi por la clave unica ya
 * existente en el schema (@@unique([cadenaId, definicionKpiId,
 * periodoInicio, periodoFin, fuente])) -- mismo RF-K2 de idempotencia que
 * OTIF/Lead time: confirmar el mismo periodo+fuente dos veces actualiza
 * la MISMA fila.
 *
 * zonaHorariaReferencia (persistencia para auditoria, regla explicita de
 * Alex 2026-11-28 "persistir en cada observacion Stockout la zona
 * efectiva utilizada"): se guarda el valor que resolverContextoStockout()
 * resolvio para ESTA llamada -- que, por la precedencia de "zona
 * historica inmutable" (ver comentario de cabecera del archivo), YA es
 * la zona preservada de la fila existente cuando la hay. CORREGIDO
 * (Alex, 2026-11-28, segunda ronda): la version anterior de este
 * comentario describia que RECONFIRMAR la misma observacion actualizaba
 * zonaHorariaReferencia a la configuracion vigente en cada llamada,
 * igual que valor/numerador/ruleVersion -- ese criterio era INCORRECTO y
 * fue corregido por Alex: valor/numerador/denominador/ruleVersion SI se
 * recalculan en cada reconfirmacion (son el resultado del calculo), pero
 * zonaHorariaReferencia NO es un resultado de calculo, es la zona CON LA
 * QUE se calculo -- cambiar de que la observacion depende (la
 * configuracion de Cadena/DefinicionKpi) nunca debe alterar, con
 * caracter retroactivo, el dia calendario que una fila YA confirmada usa
 * para agrupar sus datos. Ver persistir.test.ts, describe "zona
 * historica inmutable", para las pruebas que fijan este comportamiento:
 * crear con una zona, cambiar la cadena de zona, reconfirmar la MISMA
 * observacion -- la zona original se conserva; una observacion NUEVA (o
 * una fila heredada con zonaHorariaReferencia null) si usa la
 * configuracion vigente.
 */
export async function confirmarObservacionStockout(
  entrada: EntradaDeclaracionStockout,
  contexto: ContextoStockout,
): Promise<ResultadoConfirmarStockout> {
  if (!entrada.cadenaId) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const cliente = tenantClient(contexto.empresaId);
  const resolucion = await resolverContextoStockout(cliente, entrada);
  if (!resolucion.ok) {
    return resolucion;
  }

  const validacion = previsualizarObservacionStockout(entrada, resolucion.contexto.zonaHorariaEfectiva);
  if (!validacion.ok) {
    return validacion;
  }

  // Mismo parser ESTRICTO que ya valido estas mismas fechas arriba (via
  // previsualizarObservacionStockout()) -- nunca un `new Date(string)`
  // directo, mas laxo.
  const periodoInicio = parsearPeriodoEstrictoUTC(entrada.periodoInicio);
  const periodoFin = parsearPeriodoEstrictoUTC(entrada.periodoFin);
  if (!periodoInicio || !periodoFin) {
    // No deberia pasar -- ya se valido arriba con el mismo parser. Error
    // de programacion, no de usuario; se trata como DATOS_INVALIDOS en
    // vez de persistir con una fecha invalida.
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const fuente = entrada.modo === "manual" ? "manual" : "pegado";
  const { resultado } = validacion;

  const datosObservacion = {
    valor: resultado.valor,
    numerador: resultado.numerador,
    denominador: resultado.denominador,
    estado: EstadoDato.DECLARADO,
    ruleVersion: resultado.ruleVersion,
    zonaHorariaReferencia: resolucion.contexto.zonaHorariaEfectiva,
  };

  const observacion = await cliente.observacionKpi.upsert({
    where: {
      cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente: {
        cadenaId: entrada.cadenaId,
        definicionKpiId: resolucion.contexto.definicionKpiId,
        periodoInicio,
        periodoFin,
        fuente,
      },
    },
    create: {
      empresaId: contexto.empresaId,
      cadenaId: entrada.cadenaId,
      definicionKpiId: resolucion.contexto.definicionKpiId,
      periodoInicio,
      periodoFin,
      fuente,
      ...datosObservacion,
    },
    update: datosObservacion,
  });

  return {
    ok: true,
    resultado,
    observacionId: observacion.id,
    zonaHorariaEfectiva: resolucion.contexto.zonaHorariaEfectiva,
  };
}
