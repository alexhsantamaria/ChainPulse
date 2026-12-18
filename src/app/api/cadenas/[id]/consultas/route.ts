// Ruta API -- POST /api/cadenas/[id]/consultas (S11-13 de la matriz v12,
// `POST /api/chains/:id/queries`). Alias de contrato sobre
// POST /api/consultas/ejecutar (Incremento 5, I5-09..I5-13): MISMA
// logica completa (sesion, limite de tamano de body, limite de tasa por
// usuario, ejecucion del dispatcher y medicion de latencia) -- el unico
// cambio es DONDE viaja `cadenaId`: el literal de Sección 11 lo pide en
// el PATH (mismo patron REST que S11-05/S11-08, Incremento 3), mientras
// que la ruta original lo toma del BODY.
//
// Nunca se duplica la logica: se reconstruye el Request con `cadenaId`
// (el de la URL, que SIEMPRE gana si el body tambien trae uno -- la URL
// ya identifica el recurso, el body no puede contradecirla) inyectado en
// el body, y se delega al mismo POST() de la ruta original -- incluida su
// instrumentacion de latencia (ver el comentario agregado en
// api/consultas/ejecutar/route.ts).
//
// Este wrapper lee el body con el MISMO limite de tamaño
// (leerCuerpoJsonLimitado + MAX_TAMANO_BODY_CONSULTA_BYTES) ANTES de
// reconstruirlo -- nunca confia en que la ruta delegada repita ese
// control sobre un body que este wrapper ya reensamblo sin limite.
import { NextResponse } from "next/server";
import { leerCuerpoJsonLimitado } from "@/infra/http/leerCuerpoJsonLimitado";
import { MAX_TAMANO_BODY_CONSULTA_BYTES } from "@/domain/limitesConsultas";
import { POST as ejecutarConsultaConLatencia } from "@/app/api/consultas/ejecutar/route";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id: cadenaId } = await context.params;

  const cuerpo = await leerCuerpoJsonLimitado(request, MAX_TAMANO_BODY_CONSULTA_BYTES);
  if (!cuerpo.ok) {
    if (cuerpo.motivo === "CUERPO_DEMASIADO_GRANDE") {
      return NextResponse.json({ ok: false, error: cuerpo.motivo, limiteBytes: MAX_TAMANO_BODY_CONSULTA_BYTES }, { status: 413 });
    }
    return NextResponse.json({ ok: false, error: cuerpo.motivo }, { status: 400 });
  }

  const datosOriginales =
    typeof cuerpo.datos === "object" && cuerpo.datos !== null ? (cuerpo.datos as Record<string, unknown>) : {};

  // El cadenaId de la URL siempre gana -- se escribe DESPUES del spread
  // para que ninguna clave "cadenaId" que el cliente haya puesto en el
  // body pueda sobrevivir.
  const cuerpoConCadenaId = JSON.stringify({ ...datosOriginales, cadenaId });

  // content-length se elimina a proposito: el header original describe
  // el body SIN cadenaId inyectado -- dejarlo puesto describiria un
  // tamaño que ya no es el real. Sin el header, Node lo recalcula solo a
  // partir del nuevo body (string), que es exactamente lo que
  // leerCuerpoJsonLimitado() necesita para su chequeo temprano.
  const headersSinContentLength = new Headers(request.headers);
  headersSinContentLength.delete("content-length");

  const solicitudInterna = new Request(request.url, {
    method: "POST",
    headers: headersSinContentLength,
    body: cuerpoConCadenaId,
  });

  return ejecutarConsultaConLatencia(solicitudInterna);
}
