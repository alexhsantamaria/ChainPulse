// Motor (PURO) -- I5-05: "¿Qué acción debería evaluar primero?".
//
// CONTRADICCION DOCUMENTADA (Seccion 3 de la autorizacion: "no
// reinterpretar silenciosamente; si hay contradiccion, documentarla y
// continuar"): Programa ChainPulse 53+ v3 (Punto 2, fila I5-05) propone
// reutilizar ordenarPorPrioridad() de src/engine/v2/prioridad.ts sobre
// "los hallazgos vigentes". Esa funcion opera sobre DiagnosticFinding
// (dimension: DimensionDiagnosticoV2, con los 5 estados de
// EvaluacionExpresV2, el flujo ANONIMO sin empresaId) -- una forma
// incompatible con HallazgoCadena (dimension: DimensionComparacionCadena,
// resultado: ResultadoComparacion), que es el UNICO modelo de "hallazgo"
// con empresaId/cadenaId propio (tenant-scoped) que esta pregunta puede
// consultar. No existe ningun mapeo aprobado entre ambas taxonomias, y
// forzar una conversion inventaria una regla de negocio no pedida. Esta
// pieza por lo tanto NO reutiliza prioridad.ts -- implementa su PROPIO
// orden, explicito y documentado, sobre HallazgoCadena. La dependencia de
// I2-28 declarada en la matriz v6/Programa 53+ v3 NO aplica a esta
// implementacion. Pendiente de decision de Alex: si prefiere que esta
// pregunta NO cuente como INV hasta reconciliar esta diferencia, o si
// confirma que un orden propio sobre HallazgoCadena es aceptable.
//
// S8-03 (2026-12-16) -- REFACTOR DE SEPARACION DE RESPONSABILIDADES, SIN
// CAMBIO DE REGLA DE NEGOCIO: esta pregunta se migro a leer de una tabla
// de agregados precomputada (AccionPrioritariaAgregada, ver
// src/infra/cadena/agregados/accionPrioritariaAgregada.ts y
// src/infra/queries/ejecutores/accionPrioritaria.ts) en vez de hacer
// findMany() en vivo contra HallazgoCadena en cada request -- satisface
// el literal de S8-03 ("capa de analitica: vistas/tablas derivadas
// separadas de OLTP") en su forma "tabla de agregados periodicos" (ver
// microauditoria-s8-03-s8-04-s9-06-s10-04-s11-13-s12-06-2026-10-21.md).
// Esto separa esta pieza en DOS funciones puras en vez de una:
//   - elegirHallazgoMasUrgente(): decide CUAL hallazgo gana el orden de
//     urgencia -- se usa en el momento de ESCRITURA (el job de recomputo,
//     cada vez que persistirHallazgosCadena.ts cambia una fila para esa
//     cadena), nunca en el camino de lectura de la pregunta.
//   - ejecutarAccionPrioritaria(): formatea la RespuestaConsulta a partir
//     del ganador YA DECIDIDO (el que esta guardado en la fila agregada)
//     mas el total de hallazgos vigentes -- se usa en el momento de
//     LECTURA (cargarYEjecutarAccionPrioritaria()), nunca vuelve a
//     ordenar nada.
// El ORDEN DE URGENCIA y el texto de la respuesta son EXACTAMENTE los
// mismos que antes del refactor -- esto es un cambio de arquitectura
// (donde corre el calculo), no de comportamiento observable.
import type { RespuestaConsulta } from "@/domain/queries/tipos";
import { construirComoComprobar, mensajeSinDatos } from "./plantillasExplicacion";

export type ResultadoComparacionConsulta = "ACUERDO" | "ACUERDO_PARCIAL" | "DIFERENCIA" | "SIN_RESPUESTA_SUFICIENTE";

// Orden propio (ver nota de cabecera): DIFERENCIA es lo mas urgente de
// evaluar (una discrepancia real ya detectada), luego ACUERDO_PARCIAL,
// luego SIN_RESPUESTA_SUFICIENTE (falta evidencia, no es automaticamente
// urgente), ACUERDO es lo menos urgente (nada que evaluar).
const ORDEN_URGENCIA: Record<ResultadoComparacionConsulta, number> = {
  DIFERENCIA: 0,
  ACUERDO_PARCIAL: 1,
  SIN_RESPUESTA_SUFICIENTE: 2,
  ACUERDO: 3,
};

export interface HallazgoCadenaParaConsulta {
  id: string;
  dimension: string;
  resultado: ResultadoComparacionConsulta;
  createdAt: Date;
}

/**
 * Pura -- decide cual de los hallazgos vigentes de una cadena es el mas
 * urgente de evaluar (ver ORDEN_URGENCIA). `undefined` si `hallazgos` esta
 * vacio. Orden total y determinista: urgencia asc, luego mas reciente
 * primero, luego id como desempate final estable (I5-26: reproducible
 * byte a byte independientemente de si el motor JS garantiza sort()
 * estable).
 *
 * Se usa EXCLUSIVAMENTE en el momento de escritura del agregado (S8-03,
 * ver cabecera del archivo) -- nunca en el camino de lectura de la
 * pregunta, que lee el ganador ya decidido desde la fila precomputada.
 */
export function elegirHallazgoMasUrgente(
  hallazgos: readonly HallazgoCadenaParaConsulta[],
): HallazgoCadenaParaConsulta | undefined {
  return [...hallazgos].sort((a, b) => {
    const porUrgencia = ORDEN_URGENCIA[a.resultado] - ORDEN_URGENCIA[b.resultado];
    if (porUrgencia !== 0) return porUrgencia;
    const porFecha = b.createdAt.getTime() - a.createdAt.getTime();
    if (porFecha !== 0) return porFecha;
    return a.id.localeCompare(b.id);
  })[0];
}

export interface DatosAccionPrioritaria {
  // El ganador ya decidido por elegirHallazgoMasUrgente() en el momento
  // de escritura (null cuando `total` es 0 -- cadena sin hallazgos
  // vigentes todavia). Esta funcion NUNCA vuelve a ordenar nada.
  masUrgente: HallazgoCadenaParaConsulta | null;
  // Total de hallazgos vigentes considerados al elegir `masUrgente` --
  // necesario para el texto de interpretacion ("entre las N vigentes
  // hoy"), independiente de si N es 1 o 1000.
  total: number;
}

export function ejecutarAccionPrioritaria(datos: DatosAccionPrioritaria): RespuestaConsulta {
  const { masUrgente, total } = datos;
  if (total === 0 || !masUrgente) {
    return {
      ok: false,
      catalogoId: "ACCION_PRIORITARIA",
      error: "SIN_DATOS_SUFICIENTES",
      mensaje: mensajeSinDatos("no hay hallazgos vigentes registrados para esta cadena"),
      camposFaltantes: ["al menos un hallazgo vigente (HallazgoCadena)"],
      comoIngresarlos: "Completa las comparaciones de cadena/conexión para que el sistema registre hallazgos vigentes.",
    };
  }

  return {
    ok: true,
    catalogoId: "ACCION_PRIORITARIA",
    respuestaDirecta: `La acción más urgente de evaluar es el hallazgo de dimensión "${masUrgente.dimension}" (resultado: ${masUrgente.resultado}).`,
    periodo: { inicio: "no aplica", fin: "no aplica" },
    filtros: {},
    fuente: "HallazgoCadena (vigentes)",
    formula: "Orden de urgencia propio: DIFERENCIA > ACUERDO_PARCIAL > SIN_RESPUESTA_SUFICIENTE > ACUERDO, más reciente primero",
    numerador: null,
    denominador: null,
    calidad: { faltantes: [], cobertura: 1 },
    hecho: `Hallazgo más urgente: id=${masUrgente.id}, dimensión=${masUrgente.dimension}, resultado=${masUrgente.resultado}, registrado el ${masUrgente.createdAt.toISOString()}.`,
    interpretacion: `Este hallazgo representa la discrepancia o falta de evidencia más urgente entre las ${total} vigente(s) hoy, según el orden de urgencia documentado (ver fórmula).`,
    accion: `Evalúa primero el hallazgo de dimensión "${masUrgente.dimension}" (id ${masUrgente.id}).`,
    comoComprobar: construirComoComprobar(`revisa el hallazgo id ${masUrgente.id} en el mapa de la cadena.`),
    ruleVersion: "consultas-v1",
  };
}
