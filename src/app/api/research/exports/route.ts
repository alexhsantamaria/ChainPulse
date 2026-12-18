// Ruta API -- POST /api/research/exports (S11-18 de la matriz v12,
// `POST /api/research/exports`). Alias de contrato sobre
// POST /api/research/datasets/[version]/export (PR6/PR7, Incremento 6):
// MISMA logica completa (auth INVESTIGADOR, validacion de origen,
// idempotencia, reintento de solicitud, encolado atomico del job con
// pg-boss) -- el unico cambio es DONDE viaja la version del dataset: el
// literal de Sección 11 pide una ruta plana con la version en el BODY
// (`datasetVersion`), mientras que la ruta original la toma del PATH.
//
// Nunca se duplica la logica: se extrae `datasetVersion` del body, se
// reconstruye un Request con el RESTO del body (formato/proposito/
// filtros, sin `datasetVersion` -- el schema delegado es `.strict()` y
// rechazaria un campo que no reconoce) y un `context.params` fabricado
// con esa version, y se delega al mismo POST() de la ruta original.
import { NextResponse } from "next/server";
import { POST as crearSolicitudExportacionConVersionEnPath } from "@/app/api/research/datasets/[version]/export/route";

export const runtime = "nodejs";

// Mismo limite que la ruta delegada (10_000) -- este wrapper lee el body
// completo ANTES de reconstruirlo, nunca debe confiar en que la ruta
// delegada sea la unica que limite el tamaño de un body que este
// wrapper ya acumulo en memoria sin limite.
const MAX_BODY_BYTES = 10_000;

export async function POST(request: Request) {
  const rawBody = await request.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "CUERPO_DEMASIADO_GRANDE" }, { status: 413 });
  }

  let json: unknown;
  try {
    json = rawBody.length > 0 ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  if (typeof json !== "object" || json === null || !("datasetVersion" in json)) {
    return NextResponse.json({ ok: false, error: "CUERPO_INVALIDO" }, { status: 400 });
  }

  const { datasetVersion, ...resto } = json as Record<string, unknown>;

  const headersSinContentLength = new Headers(request.headers);
  headersSinContentLength.delete("content-length");

  const solicitudInterna = new Request(request.url, {
    method: "POST",
    headers: headersSinContentLength,
    body: JSON.stringify(resto),
  });

  return crearSolicitudExportacionConVersionEnPath(solicitudInterna, {
    params: Promise.resolve({ version: String(datasetVersion) }),
  });
}
