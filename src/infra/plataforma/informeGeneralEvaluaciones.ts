// Infraestructura — Informe general de evaluaciones V2 (2026-12-18, a
// pedido de Alex): "informe general con usuarios identificados y no
// identificados, y luego con los identificados ya podemos entrar a ver
// otras cosas como industria/ubicacion/cargo". Unico wrapper que toca
// Prisma; toda la logica de normalizacion/porcentajes vive en
// src/domain/plataforma/informeGeneralEvaluaciones.ts (probada sin DB).
//
// EvaluacionExpresV2 no lleva empresaId ni entra en prisma/rls.sql (mismo
// regimen que EvaluacionExpres v1 -- tenant nulo, ver comentario del
// modelo) asi que se consulta con prisma directo, nunca via
// tenantClient/tenantTransaction -- no hay tenant que fijar.
//
// Deliberadamente NO se expone nada identificable aqui (correo/nombre/
// empresaNombre/telefono) -- solo conteos agregados por sector/region/
// cargo, consistente con "Proteccion de la informacion" (Carta
// Fundacional, docs/PROJECT_CHARTER.md, principio 3.4).
import { prisma } from "@/infra/prisma/client";
import {
  construirResumenIdentificacion,
  normalizarConteo,
  type InformeGeneralEvaluaciones,
} from "@/domain/plataforma/informeGeneralEvaluaciones";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003); groupBy no tiene una forma generica practica de tipar aqui sin el cliente regenerado.
type GrupoPrismaAny = any;

export async function obtenerInformeGeneralEvaluaciones(): Promise<InformeGeneralEvaluaciones> {
  const [totalEvaluaciones, identificadas, porSector, porRegion, porCargo] = await Promise.all([
    prisma.evaluacionExpresV2.count(),
    prisma.evaluacionExpresV2.count({ where: { detalleDesbloqueado: true } }),
    prisma.evaluacionExpresV2.groupBy({
      by: ["sector"],
      where: { detalleDesbloqueado: true },
      _count: { _all: true },
    }),
    prisma.evaluacionExpresV2.groupBy({
      by: ["region"],
      where: { detalleDesbloqueado: true },
      _count: { _all: true },
    }),
    prisma.evaluacionExpresV2.groupBy({
      by: ["cargo"],
      where: { detalleDesbloqueado: true },
      _count: { _all: true },
    }),
  ]);

  return {
    resumen: construirResumenIdentificacion(totalEvaluaciones, identificadas),
    identificadosPorSector: normalizarConteo(
      (porSector as GrupoPrismaAny[]).map((g) => ({ valor: g.sector, total: g._count._all })),
    ),
    identificadosPorRegion: normalizarConteo(
      (porRegion as GrupoPrismaAny[]).map((g) => ({ valor: g.region, total: g._count._all })),
    ),
    identificadosPorCargo: normalizarConteo(
      (porCargo as GrupoPrismaAny[]).map((g) => ({ valor: g.cargo, total: g._count._all })),
    ),
  };
}
