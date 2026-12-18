// Infraestructura -- catalogo de DefinicionKpi publicadas (S11-10 de la
// matriz v12, `GET /api/kpis/definitions`). DefinicionKpi es catalogo
// GLOBAL (sin empresaId, ver prisma/schema.prisma) -- se lee con el
// cliente de Prisma normal, nunca con tenantClient() (mismo criterio ya
// usado por kpis/cobertura/importaciones/route.ts al leerla).
//
// Solo expone metadata PURA pensada para que un cliente arme una pantalla
// o un formulario (codigo/nombre/descripcion/formula/unidad/periodo) --
// nunca curadorId (id interno de usuario de plataforma) ni reglasExclusion
// (formato libre por KPI, consumido solo por el motor en src/engine/kpis/,
// nunca pensado para salir de el -- mismo criterio que
// PreguntaVersion.opciones).
import { prisma } from "@/infra/prisma/client";

export interface DefinicionKpiPublica {
  id: string;
  codigo: string;
  numero: number;
  nombre: string;
  descripcion: string;
  formula: string;
  unidad: string;
  periodoDefecto: string;
  zonaHoraria: string;
  publicadaEn: Date | null;
}

const SELECT_DEFINICION_KPI_PUBLICA = {
  id: true,
  codigo: true,
  numero: true,
  nombre: true,
  descripcion: true,
  formula: true,
  unidad: true,
  periodoDefecto: true,
  zonaHoraria: true,
  publicadaEn: true,
} as const;

/** Solo PUBLICADA -- un BORRADOR o una version RETIRADA no son parte del
 * catalogo que un cliente deberia poder usar para declarar una
 * observacion nueva (mismo criterio de "solo lo vigente" que el resto del
 * catalogo versionado del proyecto, ej. CuestionarioVersion). */
export async function listarDefinicionesKpiPublicadas(): Promise<DefinicionKpiPublica[]> {
  return prisma.definicionKpi.findMany({
    where: { estado: "PUBLICADA" },
    select: SELECT_DEFINICION_KPI_PUBLICA,
    orderBy: [{ codigo: "asc" }, { numero: "desc" }],
  });
}
