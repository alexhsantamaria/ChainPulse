// Infraestructura -- Incremento 6 (Investigacion), PR10 (ronda de
// correccion de Alex, 2026-12-07): mecanismo que faltaba para PONER una
// DatasetVersion en estado="RETIRADO" -- hueco documentado desde PR9/PR10
// (runbook de aceptacion, paso 13: "no existe todavia... un endpoint o
// script que ponga una DatasetVersion en estado=RETIRADO, solo la
// consecuencia aguas abajo"). Esta funcion cierra exactamente ese hueco,
// de forma minima y generica (reutilizable por cualquier flujo futuro de
// retiro de dataset, no solo el arnes de aceptacion sintetica).
//
// Transicion UNICA soportada: PUBLICADO -> RETIRADO. Condicional sobre
// el estado OBSERVADO (`where: { id, estado: "PUBLICADO" }`), mismo
// criterio de concurrencia ya establecido en
// invalidarExportacionesPorDatasetRetirado()/cancelarSolicitudExportacionInvestigador()
// (exportacionMantenimiento.ts): un updateMany que afecta 0 filas NUNCA
// se interpreta como exito. Eso hace la funcion naturalmente idempotente
// -- si la version ya estaba RETIRADO (o nunca llego a PUBLICADO, p.ej.
// sigue en BORRADOR), una segunda llamada es un no-op seguro
// (`retirado: false`), nunca un error ni una doble escritura.
//
// Deliberadamente NO toca: DatasetContribution (sin FK hacia filas
// identificables -- un dataset ya publicado es, por diseno, un artefacto
// anonimizado e inmutable, ver schema.prisma) ni
// SolicitudExportacionInvestigador (eso lo hace, aparte,
// invalidarExportacionesPorDatasetRetirado(), ya existente, sin cambios
// -- esta funcion solo transiciona la propia DatasetVersion; encadenar
// ambas es responsabilidad del llamador, nunca de este archivo).
//
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio que TxExportacionJob/TxInvestigacion: engineType="client" (ADR-0003) tipa PrismaClient/Tx como any en este entorno.
export type TxRetiroDataset = any;

export interface ResultadoRetiroDataset {
  /** true solo si ESTA llamada transiciono PUBLICADO->RETIRADO. false
   * cubre tanto "ya estaba RETIRADO" (no-op idempotente, correcto) como
   * "no existe o sigue en BORRADOR" (nada que retirar todavia) -- el
   * llamador decide como reportar cada caso segun su propio contexto. */
  readonly retirado: boolean;
}

export async function retirarDatasetVersion(
  tx: TxRetiroDataset,
  datasetVersionId: string,
  ahora: Date,
): Promise<ResultadoRetiroDataset> {
  const resultado = await tx.datasetVersion.updateMany({
    where: { id: datasetVersionId, estado: "PUBLICADO" },
    data: { estado: "RETIRADO", retiradoEn: ahora },
  });
  return { retirado: resultado.count === 1 };
}

// ============================================================
// Quinta ronda de correccion de PR10 (Alex, 2026-12-07) -- otro hueco
// mas, simetrico al de arriba: tampoco existia una transicion para
// retirar una DatasetVersion que se quedo en BORRADOR y se demuestra
// totalmente vacia -- sin ninguna DatasetContribution ni
// SolicitudExportacionInvestigador asociada.
//
// SEXTA ronda de correccion (Alex, 2026-12-07), el mismo dia -- bloqueo
// P1 de concurrencia sobre el diseno de la quinta ronda: la version
// original de esta funcion SOLO transicionaba condicional sobre el
// estado (`where: { id, estado: "BORRADOR" }`), confiando en que el
// LLAMADOR (dataset-sintetico-aceptacion.ts ->
// evaluarLimpiezaSinSnapshot()) ya habia verificado 0 contribuciones y 0
// solicitudes ANTES de abrir esta transaccion. Eso es un TOCTOU real:
// entre ese chequeo externo y este updateMany, el job de construccion
// real puede insertar una DatasetContribution (manteniendo la
// DatasetVersion en BORRADOR hasta el final de
// construirODecidirPublicacion()) -- el retiro de aqui tendria exito
// igual, y el llamador borraria despues la fuente sintetica y el archivo
// de estado de un dataset que, para ese momento, ya dejo de estar vacio.
// ============================================================
//
// Transicion UNICA soportada: BORRADOR -> RETIRADO. Deliberadamente NO es
// una generalizacion de retirarDatasetVersion() (esa sigue intacta,
// PUBLICADO -> RETIRADO exclusivamente, para no ensanchar el radio de un
// mecanismo ya usado por el flujo real de retiro de datasets publicados)
// sino una funcion NUEVA y estrictamente acotada a un unico caso de uso
// MUY especifico: abandonar de forma segura y auditable una DatasetVersion
// BORRADOR que nunca llego a tener trabajo real.
//
// Correccion (sexta ronda): la funcion publica YA NO confia en conteos
// hechos previamente por el llamador -- reverifica todo DENTRO de su
// propia transaccion, en este orden estricto:
// 1. `SELECT ... FOR UPDATE` sobre la fila exacta de la DatasetVersion --
//    mismo patron ya establecido en reclamarDatasetVersion()
//    (construccionDataset.ts) e importar.ts (cobertura). Mientras esta
//    transaccion sostenga ese lock, Postgres bloquea tambien cualquier
//    INSERT concurrente de DatasetContribution que referencie este id: la
//    restriccion de clave foranea obliga a esa insercion a tomar un lock
//    FOR KEY SHARE sobre la fila padre, que conflictua con nuestro FOR
//    UPDATE -- la insercion concurrente queda bloqueada hasta que esta
//    transaccion termine (commit o rollback). Esto es lo que cierra el
//    TOCTOU, no una promesa de diseno: es una garantia que da el propio
//    motor de base de datos.
// 2. Confirmar que la fila existe y que su estado es BORRADOR (si no,
//    motivo NO_ENCONTRADA/ESTADO_INESPERADO -- nunca se asume ninguno de
//    los dos).
// 3. Con la fila ya bloqueada (ninguna contribucion nueva puede colarse
//    desde este punto), CONTAR DatasetContribution/
//    SolicitudExportacionInvestigador reales para este id -- nunca los
//    conteos que el llamador haya hecho antes de abrir esta transaccion.
//    Cualquiera de los dos > 0 aborta (CONTRIBUCIONES_PRESENTES/
//    SOLICITUDES_PRESENTES), sin tocar el estado.
// 4. Solo entonces, transicionar a RETIRADO -- el mismo `where`
//    condicional de siempre (defensa en profundidad: con el lock ya
//    sostenido este updateMany nunca deberia afectar 0 filas, pero nunca
//    se asume exito sin que el conteo afectado lo confirme; 0 filas aqui
//    es CARRERA_PERDIDA, nunca un exito silencioso).
//
// Por que RETIRADO y no un hard-delete ni un cuarto valor de enum: el
// schema no permite borrar una DatasetVersion (DatasetContribution tiene
// FK hacia su id, SolicitudExportacionInvestigador tambien con
// onDelete:Restrict) y esta ronda, como todas las anteriores, NO toca
// prisma/schema.prisma ni corre una migracion. "Retirada sin haber sido
// publicada nunca" es una lectura perfectamente valida del MISMO estado
// terminal RETIRADO que ya existe para "publicada y luego retirada" -- en
// ambos casos el significado operativo es identico: cerrada, nunca vuelve
// a usarse.
export type MotivoRetiroBorradorVacioFallido =
  | "NO_ENCONTRADA"
  | "ESTADO_INESPERADO"
  | "CONTRIBUCIONES_PRESENTES"
  | "SOLICITUDES_PRESENTES"
  | "CARRERA_PERDIDA";

export type ResultadoRetiroBorradorVacio =
  | { readonly retirado: true }
  | { readonly retirado: false; readonly motivo: MotivoRetiroBorradorVacioFallido };

interface FilaDatasetVersionBloqueadaBorradorVacio {
  id: string;
  estado: string;
}

/**
 * Debe llamarse dentro de una transaccion ya abierta (`cliente.$transaction`)
 * -- el `SELECT ... FOR UPDATE` solo protege mientras esa transaccion siga
 * abierta, y la reverificacion de contribuciones/solicitudes que hace esta
 * funcion solo es confiable bajo ese mismo lock (ver nota de cabecera de
 * esta seccion, sexta ronda de correccion). El llamador puede seguir
 * haciendo su propio chequeo previo FUERA de esta transaccion (para
 * mensajes de diagnostico antes de abrir una transaccion/lock
 * innecesariamente) -- pero la decision irreversible la toma SIEMPRE esta
 * funcion, nunca el chequeo externo.
 */
export async function retirarDatasetVersionBorradorVacio(
  tx: TxRetiroDataset,
  datasetVersionId: string,
  ahora: Date,
): Promise<ResultadoRetiroBorradorVacio> {
  const filas: FilaDatasetVersionBloqueadaBorradorVacio[] = await tx.$queryRaw`
    SELECT "id", "estado"
    FROM "dataset_versiones"
    WHERE "id" = ${datasetVersionId}
    FOR UPDATE
  `;
  const fila = filas[0];
  if (!fila) {
    return { retirado: false, motivo: "NO_ENCONTRADA" };
  }
  if (fila.estado !== "BORRADOR") {
    return { retirado: false, motivo: "ESTADO_INESPERADO" };
  }

  // La fila ya esta bloqueada -- ninguna insercion concurrente de
  // DatasetContribution referenciando este id puede completarse hasta que
  // esta transaccion termine. Reverificar aqui, nunca confiar en conteos
  // tomados antes de este lock.
  const [totalContribuciones, totalSolicitudes] = await Promise.all([
    tx.datasetContribution.count({ where: { datasetVersionId } }),
    tx.solicitudExportacionInvestigador.count({ where: { datasetVersionId } }),
  ]);
  if (totalContribuciones > 0) {
    return { retirado: false, motivo: "CONTRIBUCIONES_PRESENTES" };
  }
  if (totalSolicitudes > 0) {
    return { retirado: false, motivo: "SOLICITUDES_PRESENTES" };
  }

  const resultado = await tx.datasetVersion.updateMany({
    where: { id: datasetVersionId, estado: "BORRADOR" },
    data: { estado: "RETIRADO", retiradoEn: ahora },
  });
  if (resultado.count !== 1) {
    return { retirado: false, motivo: "CARRERA_PERDIDA" };
  }
  return { retirado: true };
}
