// Incremento 6 -- Investigacion, dato investigable I6-12 (MVP-DEFINITIVO.md
// Seccion 6.5, §14.2: "Tiempos y abandono"). Dominio PURO: sin Prisma, sin
// Next, sin I/O -- misma regla que anonimizacion.ts (este archivo la
// reutiliza explicitamente, nunca duplica su logica de umbral).
//
// Decision de diseno (documentada aca porque §14.2 del requisito no la
// especifica a nivel de campo): esto se publica como UN AGREGADO por
// DatasetVersion (dentro de manifiesto.tiemposAbandono, mismo patron ya
// usado por MetricaConstruccion/EvaluacionManifiesto en
// construccionDataset.ts), nunca como filas individuales en
// DatasetContribution. Dos razones:
//  1. "Abandono" no tiene, por definicion, ningun HallazgoExpres que
//     extraer -- el job de construccion de contribuciones de
//     construccionDataset.ts itera `hallazgos_expres`, asi que una
//     evaluacion abandonada (cero hallazgos) nunca aparece en ese bucle;
//     requiere su propia fuente (EvaluacionExpresV2 directamente).
//  2. Publicar "tiempo tomado" o "abandonada: true/false" por organizacion
//     individual (en vez de agregado) es una superficie de
//     re-identificacion nueva que el diseno original de DatasetContribution
//     no tiene para ningun otro campo -- "agregados" es ademas el termino
//     que usa el propio §14.2 para el dato hermano (I6-16, "KPIs
//     agregados").
//
// "Fallar cerrado" (misma regla que anonimizacion.ts): cada metrica de
// este archivo se evalua contra UMBRAL_K_ANONIMATO_DEFAULT de forma
// INDEPENDIENTE (la tasa de abandono puede tener suficientes
// organizaciones para publicarse aunque la duracion promedio no, o
// viceversa) -- una metrica sin el umbral nunca se expone, ni siquiera el
// conteo exacto que no lo alcanza.
import { contarOrganizacionesUnicas, UMBRAL_K_ANONIMATO_DEFAULT, type UnidadAnonimizable } from "./anonimizacion";

export const TIEMPOS_ABANDONO_RULE_VERSION = "investigacion-tiempos-abandono-v1" as const;

/** Ventana de gracia antes de contar una evaluacion sin hallazgos como
 * "abandonada": por debajo de este umbral se considera "todavia en
 * progreso", nunca abandonada -- evita contar como abandono a alguien que
 * simplemente esta respondiendo el cuestionario en este momento. Mismo
 * orden de magnitud que la purga de huellaOrigen (RF25/RF26, 48-72h), pero
 * deliberadamente mas corta: el cuestionario en si se disena para 60-90
 * segundos (I2-23), asi que 2 horas sin completar ya es una senal fuerte
 * de abandono real, no de una sesion lenta. */
export const VENTANA_GRACIA_ABANDONO_MS = 2 * 60 * 60 * 1000; // 2 horas

export interface RegistroTiempoEvaluacion extends UnidadAnonimizable {
  readonly creadaEn: Date;
  /** Instante del primer HallazgoExpres de esta evaluacion (proxy de
   * "completada": `complete/route.ts` crea los hallazgos de forma
   * atomica e idempotente -- ver su comentario de cabecera). `null` si
   * todavia no tiene ningun hallazgo. */
  readonly primerHallazgoEn: Date | null;
}

export type ClasificacionEvaluacion = "COMPLETADA" | "ABANDONADA" | "EN_PROGRESO";

/** Clasifica una sola evaluacion. Pura, determinista: misma entrada +
 * mismo `ahora` siempre produce la misma clasificacion -- nunca usa
 * `Date.now()` internamente (ver `ahora` como parametro obligatorio). */
export function clasificarEvaluacion(
  registro: Pick<RegistroTiempoEvaluacion, "creadaEn" | "primerHallazgoEn">,
  ahora: Date,
  ventanaGraciaMs: number = VENTANA_GRACIA_ABANDONO_MS,
): ClasificacionEvaluacion {
  if (registro.primerHallazgoEn !== null) return "COMPLETADA";
  const transcurridoMs = ahora.getTime() - registro.creadaEn.getTime();
  return transcurridoMs >= ventanaGraciaMs ? "ABANDONADA" : "EN_PROGRESO";
}

/** Un resultado agregado individual (una de las dos metricas de este
 * archivo), ya evaluado contra el umbral de k-anonimato. Misma forma que
 * `ResultadoGeneralizacion` de anonimizacion.ts -- nunca expone el valor
 * ni el conteo cuando `publicable` es `false`. */
export type MetricaAgregada =
  | { readonly publicable: true; readonly valor: number }
  | { readonly publicable: false };

export interface ResultadoTiemposAbandono {
  readonly ruleVersion: typeof TIEMPOS_ABANDONO_RULE_VERSION;
  /** Tasa de abandono en [0, 1] -- abandonadas / (abandonadas + completadas).
   * Las EN_PROGRESO quedan fuera del denominador (todavia no se sabe su
   * desenlace), igual que un evento censurado se excluye de una tasa, no
   * se cuenta como ninguno de los dos casos. */
  readonly tasaAbandono: MetricaAgregada;
  /** Mediana (no promedio) de segundos entre creadaEn y primerHallazgoEn
   * de las COMPLETADA -- la mediana es mas resistente que el promedio a
   * una sola sesion atipicamente larga (alguien que dejo la pestaña
   * abierta), que distorsionaria el promedio sin reflejar la experiencia
   * tipica que I2-23 quiere medir (60-90 segundos objetivo). */
  readonly duracionMedianaSegundos: MetricaAgregada;
  readonly totalCompletadas: number;
  readonly totalAbandonadas: number;
  readonly totalEnProgreso: number;
}

function mediana(valores: readonly number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 0) {
    return (ordenados[mitad - 1]! + ordenados[mitad]!) / 2;
  }
  return ordenados[mitad]!;
}

/**
 * Calcula el agregado de tiempos y abandono de I6-12 a partir de
 * evaluaciones YA filtradas por consentimiento vigente de INVESTIGACION
 * (el filtro de consentimiento es responsabilidad de la capa de
 * infraestructura que llama a esta funcion, mismo criterio que
 * `evaluarCeldas` en construccionDataset.ts recibe contribuciones ya
 * filtradas -- este archivo nunca decide consentimiento, solo agrega).
 */
export function calcularTiemposYAbandono(
  registros: readonly RegistroTiempoEvaluacion[],
  ahora: Date,
  umbral: number = UMBRAL_K_ANONIMATO_DEFAULT,
  ventanaGraciaMs: number = VENTANA_GRACIA_ABANDONO_MS,
): ResultadoTiemposAbandono {
  const completadas: RegistroTiempoEvaluacion[] = [];
  const abandonadas: RegistroTiempoEvaluacion[] = [];
  let totalEnProgreso = 0;

  for (const registro of registros) {
    const clasificacion = clasificarEvaluacion(registro, ahora, ventanaGraciaMs);
    if (clasificacion === "COMPLETADA") completadas.push(registro);
    else if (clasificacion === "ABANDONADA") abandonadas.push(registro);
    else totalEnProgreso += 1;
  }

  const poolTasa = [...completadas, ...abandonadas];
  const orgsPoolTasa = contarOrganizacionesUnicas(poolTasa);
  const tasaAbandono: MetricaAgregada =
    orgsPoolTasa >= umbral && poolTasa.length > 0
      ? { publicable: true, valor: abandonadas.length / poolTasa.length }
      : { publicable: false };

  const orgsCompletadas = contarOrganizacionesUnicas(completadas);
  const duracionMedianaSegundos: MetricaAgregada =
    orgsCompletadas >= umbral
      ? {
          publicable: true,
          valor: mediana(
            completadas.map((r) => (r.primerHallazgoEn!.getTime() - r.creadaEn.getTime()) / 1000),
          ),
        }
      : { publicable: false };

  return {
    ruleVersion: TIEMPOS_ABANDONO_RULE_VERSION,
    tasaAbandono,
    duracionMedianaSegundos,
    totalCompletadas: completadas.length,
    totalAbandonadas: abandonadas.length,
    totalEnProgreso,
  };
}
