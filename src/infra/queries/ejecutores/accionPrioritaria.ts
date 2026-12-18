// Infraestructura -- I5-05 / S8-03. Lee la fila YA PRECOMPUTADA de
// AccionPrioritariaAgregada (1 por cadena, ver
// src/infra/cadena/agregados/accionPrioritariaAgregada.ts) -- nunca hace
// ya un findMany() en vivo contra hallazgos_cadena (ese calculo se movio
// al momento de escritura, ver el comentario de cabecera del archivo de
// arriba y src/infra/jobs/recomputoAccionPrioritariaJob.ts). Esta es la
// pieza que satisface, del lado de LECTURA, el literal de S8-03 ("capa de
// analitica: vistas/tablas derivadas separadas de OLTP").
//
// Si la fila agregada todavia no existe (cadena nueva, el job de recomputo
// todavia no corrio por primera vez -- p.ej. justo despues de crear la
// cadena, antes de la primera respuesta), se trata igual que "sin
// hallazgos vigentes": nunca un 500, nunca "espera a que el job corra".
import type { TenantPrismaClient } from "@/infra/prisma/tenantClient";
import { ejecutarAccionPrioritaria, type HallazgoCadenaParaConsulta } from "@/engine/queries/accionPrioritaria";
import type { RespuestaConsulta } from "@/domain/queries/tipos";
import { PRESUPUESTO_COMPUTO_MS } from "@/domain/limitesConsultas";
import { ejecutarConsultaDentroDePresupuesto, type ErrorPresupuestoComputoExcedido } from "../presupuestoComputo";

export async function cargarYEjecutarAccionPrioritaria(
  cliente: TenantPrismaClient,
  cadenaId: string,
): Promise<RespuestaConsulta | ErrorPresupuestoComputoExcedido> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de tenantClient.ts
  const fila = await (cliente as any).accionPrioritariaAgregada.findUnique({
    where: { cadenaId },
    select: { hallazgoId: true, dimension: true, resultado: true, hallazgoCreatedAt: true, totalHallazgos: true },
  });

  const masUrgente: HallazgoCadenaParaConsulta | null =
    fila?.hallazgoId && fila.dimension && fila.resultado && fila.hallazgoCreatedAt
      ? {
          id: fila.hallazgoId,
          dimension: fila.dimension,
          resultado: fila.resultado as HallazgoCadenaParaConsulta["resultado"],
          createdAt: fila.hallazgoCreatedAt,
        }
      : null;

  return ejecutarConsultaDentroDePresupuesto("ACCION_PRIORITARIA", PRESUPUESTO_COMPUTO_MS, () =>
    ejecutarAccionPrioritaria({ masUrgente, total: fila?.totalHallazgos ?? 0 }),
  );
}
