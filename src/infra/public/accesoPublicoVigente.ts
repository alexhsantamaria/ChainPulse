// Infraestructura publica — RF24/PR-C (chainpulse/diseno-v5-final-
// consolidado-paquete-rf24-derechos-retiro-2026-10-21.md Seccion 10):
// condicion de rechazo identica, evaluada en este orden exacto, en las 4
// rutas publicas que dependen unicamente del `id` de EvaluacionExpresV2
// (result/unlock/answers/complete). Se llama inmediatamente despues de
// confirmar que la evaluacion existe y ANTES de cualquier otra logica de
// lectura o escritura de esa ruta.
//
// La ausencia de fila de ConsentimientoExpres (nunca hubo desbloqueo)
// NUNCA se trata como retiro -- solo un retiro vigente explicito
// (aceptado=false) para DIAGNOSTICO bloquea. En la practica
// accesoPublicoRevocadoEn ya cubre ese mismo caso (aplicar_efecto_
// solicitud_derechos lo marca precisamente cuando DIAGNOSTICO se retira),
// pero se documentan como dos chequeos porque son conceptualmente
// distintos, no redundantes por casualidad (Seccion 10).
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { obtenerConsentimientoVigente } from "./consentimientoVigente";

export async function verificarAccesoPublicoVigente(
  client: Prisma.TransactionClient,
  evaluacionExpresV2Id: string,
  accesoPublicoRevocadoEn: Date | null,
): Promise<NextResponse | null> {
  if (accesoPublicoRevocadoEn !== null) {
    return NextResponse.json({ ok: false, error: "ACCESO_REVOCADO" }, { status: 410 });
  }
  const vigenteDiagnostico = await obtenerConsentimientoVigente(client, evaluacionExpresV2Id, "DIAGNOSTICO");
  if (vigenteDiagnostico !== null && vigenteDiagnostico.aceptado === false) {
    return NextResponse.json({ ok: false, error: "ACCESO_REVOCADO" }, { status: 410 });
  }
  return null;
}
