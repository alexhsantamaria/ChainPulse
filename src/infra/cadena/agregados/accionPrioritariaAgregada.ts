// Infraestructura tenant-scoped -- S8-03: recomputa y persiste la fila
// agregada (1 por Cadena) de AccionPrioritariaAgregada a partir de las
// filas VIGENTES de HallazgoCadena para esa cadena. Esta es la UNICA
// funcion del proyecto que hace el findMany() en vivo contra
// HallazgoCadena para I5-05 -- corre en el momento de ESCRITURA (encolada
// por responder/route.ts cada vez que persistirHallazgosCadena.ts cambia
// una fila), nunca en el camino de lectura de la pregunta (ver
// src/infra/queries/ejecutores/accionPrioritaria.ts, que a partir de este
// refactor solo lee la fila ya precomputada).
//
// Satisface el literal de S8-03 ("capa de analitica: vistas/tablas
// derivadas separadas de OLTP") en su forma "tabla de agregados
// periodicos" (ver microauditoria-s8-03-s8-04-s9-06-s10-04-s11-13-s12-06-2026-10-21.md,
// que da como minimo aceptable migrar AL MENOS UNA de las 6 preguntas de
// Incremento 5 -- I5-05/ACCION_PRIORITARIA es la elegida por ser la mas
// simple de las 6: una sola tabla de origen, sin filtros de periodo).
import type { TenantPrismaClient } from "@/infra/prisma/tenantClient";
import { MAX_FILAS_CONSULTA } from "@/domain/limitesConsultas";
import { elegirHallazgoMasUrgente, type HallazgoCadenaParaConsulta } from "@/engine/queries/accionPrioritaria";

export interface ResultadoRecomputoAccionPrioritaria {
  cadenaId: string;
  totalHallazgos: number;
  hallazgoGanadorId: string | null;
}

/**
 * Lee las filas vigentes de HallazgoCadena para `cadenaId` (todas son
 * vigentes por construccion -- persistirHallazgosCadena.ts borra la fila
 * en cuanto una dimension deja de ser DIFERENCIA, ver el comentario del
 * modelo en schema.prisma), decide el ganador con la misma regla pura de
 * siempre (elegirHallazgoMasUrgente()) y hace upsert de la fila agregada
 * de esa cadena -- create si es la primera vez, update si ya existia
 * (@@unique en cadenaId: 1 fila por cadena).
 *
 * `cliente` debe venir scoped a la empresa dueña de `cadenaId`
 * (tenantClient(empresaId), ver recomputoAccionPrioritariaJob.ts) -- esta
 * funcion no valida pertenencia de tenant por si misma, confia en el
 * filtro ya inyectado por tenantClient/RLS en cada operacion.
 */
export async function recomputarAccionPrioritariaAgregada(
  cliente: TenantPrismaClient,
  empresaId: string,
  cadenaId: string,
): Promise<ResultadoRecomputoAccionPrioritaria> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de tenantClient.ts
  const filas = await (cliente as any).hallazgoCadena.findMany({
    where: { cadenaId },
    take: MAX_FILAS_CONSULTA,
    select: { id: true, dimension: true, resultado: true, createdAt: true },
  });

  const hallazgos: HallazgoCadenaParaConsulta[] = filas.map(
    (f: { id: string; dimension: string; resultado: string; createdAt: Date }) => ({
      id: f.id,
      dimension: f.dimension,
      resultado: f.resultado as HallazgoCadenaParaConsulta["resultado"],
      createdAt: f.createdAt,
    }),
  );

  const ganador = elegirHallazgoMasUrgente(hallazgos);

  const datosGanador = ganador
    ? {
        hallazgoId: ganador.id,
        dimension: ganador.dimension,
        resultado: ganador.resultado,
        hallazgoCreatedAt: ganador.createdAt,
      }
    : {
        hallazgoId: null,
        dimension: null,
        resultado: null,
        hallazgoCreatedAt: null,
      };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de tenantClient.ts
  await (cliente as any).accionPrioritariaAgregada.upsert({
    where: { cadenaId },
    create: {
      empresaId,
      cadenaId,
      totalHallazgos: hallazgos.length,
      ...datosGanador,
    },
    update: {
      totalHallazgos: hallazgos.length,
      ...datosGanador,
    },
  });

  return {
    cadenaId,
    totalHallazgos: hallazgos.length,
    hallazgoGanadorId: ganador?.id ?? null,
  };
}
