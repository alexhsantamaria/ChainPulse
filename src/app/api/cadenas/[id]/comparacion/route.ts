// Ruta API -- GET de los hallazgos de comparacion multi-rol de una Cadena
// (S11-09 de la matriz v12, `GET /api/chains/:id/comparison`; RF38/RF39,
// requirements.md Seccion 14.5).
//
// El motor (src/engine/cadena/compararCadena.ts) y la persistencia
// (src/infra/cadena/persistirHallazgosCadena.ts) ya existian -- cada vez
// que un participante responde (POST /api/invitacion-cadena/responder)
// se recalculan las dimensiones tocadas y se guardan como HallazgoCadena
// SOLO mientras el resultado sea DIFERENCIA (RF39: "cuando... resulta en
// el estado diferencia, el sistema debera registrarla como un hallazgo";
// una dimension que deja de ser DIFERENCIA se borra, nunca queda como fila
// historica). Esta ruta es la primera que expone esas filas al cliente --
// hasta hoy no existia ninguna (verificado: cero resultados para
// `HallazgoCadena` en toda `src/app`).
//
// Por eso esta ruta SOLO devuelve diferencias activas, nunca "acuerdo" --
// eso es el comportamiento correcto del modelo, no una limitacion de esta
// ruta (RF39 nunca pidio exponer el historial de acuerdos, solo las
// diferencias vigentes).
//
// contextoSnapshot (ContextoSnapshotComparacion: valoresDistintos/conteos/
// totalRespuestas) es agregado puro, sin atribucion de que participante
// respondio que -- RF39 ("nunca... determinacion automatica de que
// participante tiene razon") ya lo garantiza en el motor, esta ruta no
// necesita filtrar nada adicional para cumplirlo.
//
// requireSession() (cualquier rol con sesion valida) + tenantClient(), el
// mismo patron de autorizacion que el resto de rutas bajo /api/cadenas/
// (ver conexiones/route.ts): confirma que la Cadena existe y pertenece al
// tenant ANTES de leer HallazgoCadena, nunca filtra por cadenaId "a ciegas"
// (un cadenaId de otro tenant no debe ni siquiera revelar si existe).
import { NextResponse } from "next/server";
import { requireSession } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";

export const runtime = "nodejs";

// Tope de seguridad, nunca pensado como paginacion real: el numero de
// filas posibles esta acotado por construccion (2 dimensiones de alcance
// "cadena completa" + 4 por cada ConexionCadena, y solo mientras sigan en
// DIFERENCIA) -- una cadena con un mapa realista nunca se acerca a este
// limite. Mismo criterio de "nunca una tabla sin limite" que el resto de
// rutas GET de listado (ver otif/observaciones/route.ts), sin la
// complejidad de paginacion real que ese volumen no justifica aca.
const LIMITE_MAXIMO_HALLAZGOS = 500;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const resultadoSesion = await requireSession();
  if ("respuesta" in resultadoSesion) return resultadoSesion.respuesta;
  const { sesion } = resultadoSesion;

  const { id: cadenaId } = await context.params;

  const { searchParams } = new URL(request.url);
  const conexionId = searchParams.get("conexionId");

  const cliente = tenantClient(sesion.empresaId);

  const cadena = await cliente.cadena.findUnique({ where: { id: cadenaId } });
  if (!cadena) {
    return NextResponse.json({ ok: false, error: "CADENA_INEXISTENTE" }, { status: 404 });
  }

  const where = conexionId ? { cadenaId, conexionCadenaId: conexionId } : { cadenaId };

  // select explicito -- nunca empresaId (campo interno de tenant, ya
  // acotado por tenantClient/where arriba), mismo criterio que el resto
  // de rutas GET de esta API.
  const select = {
    id: true,
    cadenaId: true,
    conexionCadenaId: true,
    dimension: true,
    resultado: true,
    contextoSnapshot: true,
    createdAt: true,
  };

  // Orden deterministico: createdAt desc y, ante empate exacto, id desc
  // (unico) -- mismo criterio de desempate que otif/observaciones/route.ts.
  const hallazgos = await cliente.hallazgoCadena.findMany({
    where,
    select,
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    take: LIMITE_MAXIMO_HALLAZGOS,
  });

  return NextResponse.json({ ok: true, hallazgos });
}
