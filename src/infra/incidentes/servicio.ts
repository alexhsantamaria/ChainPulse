import { tenantClient } from "@/infra/prisma/tenantClient";
import { validarIncidenteOperativo, type IncidenteOperativoValidado } from "@/domain/incidenteOperativo";

export type ResultadoGuardarIncidente =
  | { ok: true; incidente: { id: string } }
  | { ok: false; error: "DATOS_INVALIDOS" | "LINEA_TEMPORAL_INVALIDA" | "CADENA_INEXISTENTE" };

async function cadenaExiste(empresaId: string, cadenaId: string): Promise<boolean> {
  const cadena = await tenantClient(empresaId).cadena.findUnique({ where: { id: cadenaId }, select: { id: true } });
  return Boolean(cadena);
}

export async function crearIncidenteOperativo(
  empresaId: string,
  entrada: unknown,
): Promise<ResultadoGuardarIncidente> {
  const validacion = validarIncidenteOperativo(entrada);
  if (!validacion.ok) return validacion;
  if (!(await cadenaExiste(empresaId, validacion.datos.cadenaId))) {
    return { ok: false, error: "CADENA_INEXISTENTE" };
  }

  // tenantClient vuelve a imponer empresaId en ejecucion, pero el tipo
  // generado de Prisma exige que toda creacion unchecked lo declare de
  // forma explicita. El valor viene del contexto autenticado, nunca del
  // payload del cliente.
  const incidente = await tenantClient(empresaId).incidenteOperativo.create({
    data: { ...validacion.datos, empresaId },
  });
  return { ok: true, incidente: { id: incidente.id } };
}

export async function actualizarIncidenteOperativo(
  empresaId: string,
  id: string,
  cambios: unknown,
): Promise<
  ResultadoGuardarIncidente | { ok: false; error: "INCIDENTE_INEXISTENTE" | "CADENA_INMUTABLE" }
> {
  if (typeof cambios !== "object" || cambios === null || Array.isArray(cambios)) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const cliente = tenantClient(empresaId);
  const existente = await cliente.incidenteOperativo.findUnique({
    where: { id },
    select: {
      id: true,
      cadenaId: true,
      referencia: true,
      titulo: true,
      ocurrioEn: true,
      interrumpioEn: true,
      detectadoEn: true,
      decididoEn: true,
      recuperadoEn: true,
    },
  });
  if (!existente) return { ok: false, error: "INCIDENTE_INEXISTENTE" };
  const parche = cambios as Record<string, unknown>;
  if (parche.cadenaId !== undefined && parche.cadenaId !== existente.cadenaId) {
    return { ok: false, error: "CADENA_INMUTABLE" };
  }
  const camposEditables = ["referencia", "titulo", "ocurrioEn", "interrumpioEn", "detectadoEn", "decididoEn", "recuperadoEn"];
  if (!camposEditables.some((campo) => Object.prototype.hasOwnProperty.call(parche, campo))) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const validacion = validarIncidenteOperativo({
    cadenaId: existente.cadenaId,
    referencia: parche.referencia ?? existente.referencia,
    titulo: parche.titulo ?? existente.titulo,
    ocurrioEn: parche.ocurrioEn ?? existente.ocurrioEn,
    interrumpioEn: Object.prototype.hasOwnProperty.call(parche, "interrumpioEn") ? parche.interrumpioEn : existente.interrumpioEn,
    detectadoEn: Object.prototype.hasOwnProperty.call(parche, "detectadoEn") ? parche.detectadoEn : existente.detectadoEn,
    decididoEn: Object.prototype.hasOwnProperty.call(parche, "decididoEn") ? parche.decididoEn : existente.decididoEn,
    recuperadoEn: Object.prototype.hasOwnProperty.call(parche, "recuperadoEn") ? parche.recuperadoEn : existente.recuperadoEn,
  });
  if (!validacion.ok) return validacion;

  const incidente = await cliente.incidenteOperativo.update({ where: { id }, data: datosActualizacion(validacion.datos) });
  return { ok: true, incidente: { id: incidente.id } };
}

function datosActualizacion(datos: IncidenteOperativoValidado) {
  return {
    cadenaId: datos.cadenaId,
    referencia: datos.referencia,
    referenciaClave: datos.referenciaClave,
    titulo: datos.titulo,
    ocurrioEn: datos.ocurrioEn,
    interrumpioEn: datos.interrumpioEn,
    detectadoEn: datos.detectadoEn,
    decididoEn: datos.decididoEn,
    recuperadoEn: datos.recuperadoEn,
  };
}
