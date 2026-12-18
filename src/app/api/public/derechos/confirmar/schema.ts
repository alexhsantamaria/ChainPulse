// RF24 (derechos ARCO / Ley 29733), PR-B -- POST /api/public/derechos/
// confirmar. Un unico campo: el token en claro, leido del fragmento de
// URL (#token=...) del lado del cliente, nunca de un query string (v5
// Seccion 4) -- esta ruta nunca ve el fragmento, solo lo que el cliente
// decide enviar en el body del POST.
import { z } from "zod";

export const confirmarSolicitudDerechosSchema = z.object({
  token: z.string().trim().min(1).max(512),
});

export type ConfirmarSolicitudDerechosInput = z.infer<typeof confirmarSolicitudDerechosSchema>;
