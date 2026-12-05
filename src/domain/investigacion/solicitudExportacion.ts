// Dominio puro -- Incremento 6 (Investigacion), PR5: CONTRATO de una
// solicitud de exportacion de un DatasetVersion para el actor
// INVESTIGADOR. Sin Prisma, sin Next -- mismo criterio que
// src/domain/*.ts (funciones puras, testeables sin infraestructura).
//
// ALCANCE DELIBERADAMENTE LIMITADO (instruccion explicita de Alex, PR5):
// este modulo (y la ruta que lo usa, ../../app/api/research/datasets/
// [version]/export/route.ts) SOLO valida la forma de la solicitud y
// confirma que el dataset es elegible (PUBLICADO, no retirado) -- NUNCA
// genera una URL firmada, NUNCA toca el cliente R2, y NUNCA persiste el
// ESTADO de una solicitud de exportacion (pendiente/lista/fallida,
// reintentable de forma idempotente). Esa persistencia necesita un
// modelo Prisma nuevo (p.ej. "SolicitudExportacionInvestigador": estado,
// formato, datasetVersionId, usuarioPlataformaId, una clave de
// idempotencia, createdAt/completadaEn) que NO existe todavia en
// schema.prisma -- confirmado por auditoria antes de escribir este
// archivo (grep de "Exportacion"/"export" en prisma/schema.prisma, PR5).
// Crear esa tabla es una migracion nueva, fuera del alcance autorizado de
// PR5 ("si no existe una forma persistente/idempotente de representar el
// estado de exportacion, detente y reporta la necesidad de schema; no
// improvises almacenamiento en memoria") -- este archivo es exactamente
// ese reporte, en forma de contrato listo para cuando se autorice.
import { z } from "zod";

export const FORMATOS_EXPORTACION_SOPORTADOS = ["CSV", "JSON"] as const;
export type FormatoExportacion = (typeof FORMATOS_EXPORTACION_SOPORTADOS)[number];

export const solicitudExportacionSchema = z.object({
  formato: z.enum(FORMATOS_EXPORTACION_SOPORTADOS),
  // Declaracion breve del investigador sobre el uso previsto -- no es un
  // campo de auditoria tecnica (eso ya lo cubre BitacoraAccesoInvestigador,
  // PR4), es parte del contrato de la solicitud en si.
  proposito: z.string().trim().min(1).max(500),
});

export type SolicitudExportacionInput = z.infer<typeof solicitudExportacionSchema>;
