// Infraestructura -- S8-05: auditoria TRANSVERSAL (a diferencia de
// ConsultaLog, especifico de Incremento 5/consultas de catalogo
// cerrado). Alex (2026-12-16): "construilo vos con un alcance
// conservador" -- el PRIMER conjunto de mutaciones auditadas no es
// exhaustivo, ver entrega-s8-05-auditoria-transversal-2026-12-16.md para
// cuales rutas llaman a esto hoy y cuales quedan pendientes.
//
// Recibe `empresaId` (nunca un cliente ya construido) y arma su PROPIO
// tenantClient() internamente -- mismo criterio que
// recomputoAccionPrioritariaJob.ts: el llamador (una ruta API) no
// necesita importar tenantClient solo para pasarlo, y la prueba de la
// ruta puede mockear este modulo entero sin arrastrar a Prisma.
//
// Mismo patron append-only que ConsultaLog (ver su comentario de
// cabecera): GRANT SELECT, INSERT unicamente en la migracion -- esta
// funcion, a proposito, NUNCA expone un update/delete sobre
// RegistroAuditoria.
import { tenantClient } from "@/infra/prisma/tenantClient";

export type AccionAuditoria =
  | "CADENA_CREADA"
  | "CICLO_CERRADO"
  | "OBSERVACION_KPI_CONFIRMADA"
  | "IMPORTACION_CSV_CONFIRMADA";

export interface EntradaAuditoria {
  empresaId: string;
  usuarioId: string;
  accion: AccionAuditoria;
  entidadTipo: string;
  entidadId: string;
  // Contexto minimo NO identificable -- nunca un snapshot completo de la
  // entidad ni un dato personal (ver el comentario del modelo en
  // schema.prisma).
  detalle?: Record<string, unknown>;
}

/**
 * Crea una fila de RegistroAuditoria. NUNCA lanza (atrapa cualquier
 * error internamente, en silencio) -- un fallo transitorio de
 * Neon/Postgres al escribir el log nunca debe propagar y convertir la
 * mutacion principal (que ya ocurrio exitosamente) en un error para
 * quien hizo la peticion. Por eso los llamadores (cadenas/route.ts,
 * ciclos/[id]/cerrar/route.ts, kpis/otif/observaciones/confirmar/route.ts)
 * la invocan directamente con `await`, SIN su propio try/catch -- esta
 * funcion ya es el limite de aislamiento.
 */
export async function registrarAuditoria(entrada: EntradaAuditoria): Promise<void> {
  const { empresaId, usuarioId, accion, entidadTipo, entidadId, detalle } = entrada;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de tenantClient.ts
    await (tenantClient(empresaId) as any).registroAuditoria.create({
      data: {
        // empresaId explicito -- injectTenantFilter() lo sobrescribe
        // igual en runtime, pero el tipo generado real de Prisma lo
        // exige como campo no opcional en el create (mismo patron ya
        // usado en persistirHallazgosCadena.ts).
        empresaId,
        usuarioId,
        accion,
        entidadTipo,
        entidadId,
        detalle: detalle ?? undefined,
      },
    });
  } catch {
    // Best-effort a proposito (ver docstring) -- en silencio: un log de
    // auditoria que no se pudo escribir no debe ensuciar los logs de
    // error de la mutacion principal (que si funciono), y agregar
    // logError() aca duplicaria ruido si el mismo fallo de conexion
    // tambien hace fallar la siguiente operacion real contra Postgres.
  }
}
