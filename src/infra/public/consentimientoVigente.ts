// Infraestructura publica — RF24 (chainpulse/diseno-v5-final-consolidado-
// paquete-rf24-derechos-retiro-2026-10-21.md Seccion 2): resolver UNICO
// del estado "vigente" de un consentimiento, mismo criterio que el lado
// SQL (ORDER BY createdAt DESC LIMIT 1 por evaluacion+finalidad). La
// ausencia de fila (nunca hubo consentimiento, ni aceptado ni retirado)
// NUNCA se interpreta como retiro -- devuelve null, no false.
//
// `client` tipado ancho a proposito (Prisma.TransactionClient), mismo
// criterio de inyeccion explicita que src/infra/public/obtenerIndiceQ1.ts
// y src/infra/rateLimit/limiteTasa.ts.
import type { FinalidadConsentimiento, Prisma } from "@prisma/client";

export async function obtenerConsentimientoVigente(
  client: Prisma.TransactionClient,
  evaluacionExpresV2Id: string,
  finalidad: FinalidadConsentimiento,
): Promise<{ aceptado: boolean } | null> {
  const fila = await client.consentimientoExpres.findFirst({
    where: { evaluacionExpresV2Id, finalidad },
    orderBy: { createdAt: "desc" },
    select: { aceptado: true },
  });
  return fila ?? null;
}
