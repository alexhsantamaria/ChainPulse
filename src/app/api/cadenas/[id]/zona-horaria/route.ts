// Ruta API -- configura (o limpia) la zona horaria IANA OPCIONAL de una
// Cadena. Autorizado por Alex 2026-11-28 -- ver
// docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md. Hoy solo
// la usa Stockout (resolverZonaHorariaEfectiva(), src/domain/zonaHoraria.ts),
// pero vive en el recurso Cadena -- no en el namespace de un KPI
// especifico -- porque es una propiedad de la cadena, reutilizable por
// cualquier KPI futuro que tambien necesite resolver un dia calendario
// por zona.
//
// DESVIACION DELIBERADA respecto al patron general de Cadena (ver
// src/app/api/cadenas/[id]/invitar/route.ts: RF27/RF36 dan acceso
// IGUALITARIO a administrador y responsable sobre el mapa de una
// cadena, con requireSession() en vez de requireAdmin()) -- Alex pidio
// EXPLICITAMENTE que esta configuracion viva "en la UI administrativa"
// (autorizacion de implementacion, 2026-11-28): afecta el calculo de un
// KPI para TODA la cadena (no una accion colaborativa puntual sobre el
// mapa), asi que esta ruta exige requireAdmin() -- un RESPONSABLE_ESLABON
// recibe 403, nunca puede modificarla. La LECTURA de esta configuracion
// (ver cadenas/[id]/page.tsx) sigue el acceso normal tenant-scoped de
// Cadena (requireSessionOrRedirect(), cualquier rol) -- solo la
// MODIFICACION esta restringida.
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import { esZonaHorariaIanaValida } from "@/domain/zonaHoraria";

export const runtime = "nodejs";

const zonaHorariaCadenaSchema = z.object({
  // null explicito = limpiar la configuracion de esta cadena (vuelve a
  // caer al fallback de DefinicionKpi.zonaHoraria en la proxima
  // resolucion). Un string vacio NO es equivalente a null -- se valida
  // como cualquier otro string y se rechaza (mismo criterio que
  // resolverZonaHorariaEfectiva(): "un valor PRESENTE pero invalido
  // nunca cae en silencio al fallback").
  zonaHoraria: z.string().nullable(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const resultadoSesion = await requireAdmin();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const { sesion } = resultadoSesion;

  const { id: cadenaId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = zonaHorariaCadenaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "DATOS_INVALIDOS" }, { status: 400 });
  }

  const { zonaHoraria } = parsed.data;
  if (zonaHoraria !== null && !esZonaHorariaIanaValida(zonaHoraria)) {
    // Este SI puede reflejar el rechazo en un codigo de error reconocible
    // -- a diferencia del flujo de calculo de Stockout (que nunca refleja
    // el valor crudo recibido), aca el propio administrador acaba de
    // escribir este valor en un formulario: el error es una validacion de
    // formulario ordinaria, no una fuga de un dato que viajo desde otra
    // fuente.
    return NextResponse.json({ ok: false, error: "ZONA_HORARIA_INVALIDA" }, { status: 400 });
  }

  const cliente = tenantClient(sesion.empresaId);
  const cadena = await cliente.cadena.findUnique({ where: { id: cadenaId } });
  if (!cadena) {
    return NextResponse.json({ ok: false, error: "CADENA_INEXISTENTE" }, { status: 404 });
  }

  await cliente.cadena.update({ where: { id: cadenaId }, data: { zonaHoraria } });

  return NextResponse.json({ ok: true, zonaHoraria });
}
