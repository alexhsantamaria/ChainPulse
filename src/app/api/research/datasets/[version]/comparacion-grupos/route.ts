// Ruta API -- Incremento 6 (Investigacion), I6-14/I6-23: GET de la
// comparacion por grupo YA PRECOMPUTADA (ManifiestoConstruccion.
// comparacionGrupos, ver comparacionGruposAgregado.ts) de un
// DatasetVersion publicado, para el actor INVESTIGADOR.
//
// Mismas DOS capas separadas que GET /api/research/datasets/[version]
// (PR5): autenticacion/autorizacion por ROL (requireInvestigadorRuta) y
// autorizacion a nivel de DATASET + bitacora
// (autorizarAccesoDatasetInvestigador, misma ACCION_CONSULTAR_DATASET --
// esto es una vista mas del mismo dataset, nunca una accion distinta a
// efectos de auditoria).
//
// A diferencia de esa ruta hermana, ESTA si necesita leer
// DatasetVersion.manifiesto -- pero nunca lo expone crudo (claim/
// checkpoint/metrica son internos del job de construccion, PR3): se lee
// por separado, se parsea con parsearManifiesto() y se devuelve
// UNICAMENTE manifiesto.comparacionGrupos, en una forma cerrada propia.
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";
import { requireInvestigadorRuta } from "@/infra/auth/sessionPlataforma";
import {
  autorizarAccesoDatasetInvestigador,
  ACCION_CONSULTAR_DATASET,
  FalloRegistroAuditoriaError,
} from "@/infra/investigacion/accesoInvestigador";
import { parsearManifiesto } from "@/infra/investigacion/construccionDataset";

const RESPUESTA_DATASET_NO_DISPONIBLE = () =>
  NextResponse.json({ ok: false, error: "DATASET_NO_DISPONIBLE" }, { status: 404 });

const versionParamSchema = z.coerce.number().int().positive();

export async function GET(_request: Request, context: { params: Promise<{ version: string }> }) {
  // Capa 1: sesion + rol.
  const sesion = await requireInvestigadorRuta();
  if ("respuesta" in sesion) return sesion.respuesta;

  const { version } = await context.params;
  const parsedVersion = versionParamSchema.safeParse(version);
  if (!parsedVersion.success) {
    return RESPUESTA_DATASET_NO_DISPONIBLE();
  }

  try {
    // Capa 2: autorizacion a nivel de dataset + bitacora -- misma funcion,
    // misma accion que la ruta hermana (es otra vista del MISMO dataset).
    const resultado = await prisma.$transaction((tx: unknown) =>
      autorizarAccesoDatasetInvestigador(tx, sesion.sesion.usuarioId, parsedVersion.data, ACCION_CONSULTAR_DATASET),
    );

    if (!resultado.autorizado) {
      return NextResponse.json({ ok: false, error: resultado.motivo }, { status: resultado.codigoHttp });
    }

    // Lectura SEPARADA del manifiesto -- autorizarAccesoDatasetInvestigador
    // nunca lo selecciona (ver su propia cabecera), a proposito: ninguna
    // otra ruta hereda sin querer un campo interno nuevo si este archivo
    // cambia. Acotada por id (ya resuelto y autorizado arriba), nunca por
    // el numero crudo pedido por el cliente.
    const fila: { manifiesto: unknown } | null = await prisma.datasetVersion.findUnique({
      where: { id: resultado.datasetVersion.id },
      select: { manifiesto: true },
    });

    const manifiesto = parsearManifiesto(fila?.manifiesto);
    const comparacionGrupos = manifiesto.comparacionGrupos ?? { ruleVersion: "", porDimension: {} };

    // Shape de respuesta CERRADO -- unicamente ruleVersion + porDimension,
    // nunca el resto del manifiesto (claim/checkpoint/metrica/evaluacion
    // son internos del job de construccion, PR3).
    return NextResponse.json({
      ok: true,
      comparacionGrupos: {
        ruleVersion: comparacionGrupos.ruleVersion,
        porDimension: comparacionGrupos.porDimension,
      },
    });
  } catch (err) {
    if (err instanceof FalloRegistroAuditoriaError) {
      return NextResponse.json({ ok: false, error: "FALLO_REGISTRO_AUDITORIA" }, { status: 503 });
    }
    Sentry.captureException(err);
    logError("api/research/datasets/[version]/comparacion-grupos GET", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
