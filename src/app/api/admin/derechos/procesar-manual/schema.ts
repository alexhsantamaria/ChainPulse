// RF24 (derechos ARCO / Ley 29733), PR-D -- POST /api/admin/derechos/
// procesar-manual. Canal SOLICITUD_SOPORTE: un ADMINISTRADOR autenticado
// resuelve una SolicitudDerechos ya existente (creada antes via
// /api/public/derechos/solicitar) sin pasar por el token de correo --
// confia en que el administrador ya verifico la identidad del
// solicitante por un medio fuera de banda (chainpulse/diseno-v5-final-
// consolidado-paquete-rf24-derechos-retiro-2026-10-21.md Seccion 14).
//
// Solo recibe el id de la solicitud -- nunca evaluacionId/tipo/
// alcanceRetiro directos (esos ya quedaron fijados cuando se creo la
// fila via crear_solicitud_derechos; esta ruta no crea nada nuevo, solo
// resuelve lo pendiente).
import { z } from "zod";

export const procesarManualSchema = z.object({
  solicitudId: z.string().trim().min(1).max(64),
});

export type ProcesarManualInput = z.infer<typeof procesarManualSchema>;
