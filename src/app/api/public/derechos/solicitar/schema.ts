// RF24 (derechos ARCO / Ley 29733), PR-B -- POST /api/public/derechos/
// solicitar. Unica superficie de entrada: el cliente NUNCA envia
// evaluacionId junto con datos de identidad mas alla del correo que ya
// declaro, ni ningun campo interno (huella, estado, token).
//
// Coherencia tipo/alcanceRetiro -- ESPEJO EXACTO de la CHECK constraint
// "alcance_retiro_coherente" de la migracion de tabla (prisma/migrations/
// 20261022090000_rf24_tabla_solicitud_derechos): ELIMINACION_CONTACTO
// nunca acepta alcanceRetiro; RETIRO_CONSENTIMIENTO/RETIRO_Y_ELIMINACION
// siempre lo exigen. Validarlo aca (ademas de confiar en la CHECK de la
// base) da un error 400 claro en vez de una excepcion de Postgres sin
// forma predecible -- pero la CHECK sigue siendo la garantia real
// (defensa en profundidad, nunca el unico guardian).
import { z } from "zod";

export const TIPOS_SOLICITUD_DERECHOS = ["RETIRO_CONSENTIMIENTO", "ELIMINACION_CONTACTO", "RETIRO_Y_ELIMINACION"] as const;
export const ALCANCES_RETIRO = ["DIAGNOSTICO", "INVESTIGACION", "AMBAS_FINALIDADES"] as const;

export const crearSolicitudDerechosSchema = z
  .object({
    evaluacionId: z.string().trim().min(1).max(64),
    correo: z.string().trim().min(1).max(320).email(),
    tipo: z.enum(TIPOS_SOLICITUD_DERECHOS),
    alcanceRetiro: z.enum(ALCANCES_RETIRO).optional(),
  })
  .superRefine((datos, ctx) => {
    const exigeAlcance = datos.tipo === "RETIRO_CONSENTIMIENTO" || datos.tipo === "RETIRO_Y_ELIMINACION";
    if (exigeAlcance && datos.alcanceRetiro === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "alcanceRetiro es obligatorio para este tipo de solicitud.",
        path: ["alcanceRetiro"],
      });
    }
    if (!exigeAlcance && datos.alcanceRetiro !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "alcanceRetiro no aplica para ELIMINACION_CONTACTO.",
        path: ["alcanceRetiro"],
      });
    }
  });

export type CrearSolicitudDerechosInput = z.infer<typeof crearSolicitudDerechosSchema>;
