// Ruta API publica — RF21/RF22: calcula el diagnostico v2 UNA sola vez y
// lo persiste (gate macro/detalle, ADR-0001: capa de presentacion, nunca
// de computo). Idempotente: si ya hay HallazgoExpres para esta
// evaluacion, no vuelve a calcular -- devuelve el resultado ya guardado
// (mismo orden de prioridad, reconstruido sin volver a correr el motor).
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { calcularDiagnosticoV2 } from "@/engine/v2";
import { prisma } from "@/infra/prisma/client";
import * as Sentry from "@sentry/nextjs";
import { logError } from "@/infra/log";
import { construirRespuestasV2 } from "@/infra/public/construirRespuestasV2";
import { extraerTecnologia } from "@/infra/public/extraerTecnologia";
import { extraerCitaCualitativaPendiente } from "@/infra/public/extraerCitaCualitativaPendiente";
import { redactarTextoCita } from "@/domain/investigacion/redaccionCitas";
import { calcularPeriodoTrimestral } from "@/domain/investigacion/periodoTrimestral";
import { persistirHallazgos } from "@/infra/public/persistirHallazgos";
import { obtenerIndiceOpcionQ1 } from "@/infra/public/obtenerIndiceQ1";
import { ordenarHallazgosPersistidos } from "@/infra/public/ordenarHallazgosPersistidos";
import { formatearHallazgoMacro } from "@/infra/public/formatearHallazgo";
import { verificarAccesoPublicoVigente } from "@/infra/public/accesoPublicoVigente";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  const evaluacion = await prisma.evaluacionExpresV2.findUnique({
    where: { id },
    include: {
      cuestionarioVersion: { include: { preguntas: true } },
      respuestas: true,
      hallazgos: true,
    },
  });
  if (!evaluacion) {
    return NextResponse.json({ ok: false, error: "EVALUACION_INEXISTENTE" }, { status: 404 });
  }

  // RF24/PR-C: acceso revocado se comprueba antes de cualquier otra
  // logica de lectura o escritura de esta ruta (Seccion 10) -- incluida
  // la rama idempotente de abajo, que tambien serviria hallazgos.
  const rechazoAcceso = await verificarAccesoPublicoVigente(prisma, id, evaluacion.accesoPublicoRevocadoEn);
  if (rechazoAcceso) {
    return rechazoAcceso;
  }

  // Idempotente -- nunca un segundo calculo (RF21/ADR-0001).
  if (evaluacion.hallazgos.length > 0) {
    const q1IndiceOpcion = await obtenerIndiceOpcionQ1(prisma, id);
    const ordenados = ordenarHallazgosPersistidos(evaluacion.hallazgos, q1IndiceOpcion);
    return NextResponse.json({
      ok: true,
      yaCompletada: true,
      hallazgos: ordenados.map(formatearHallazgoMacro),
    });
  }

  const { respuestasV2, respuestaIdPorCodigo, preguntasFaltantes } = construirRespuestasV2(
    evaluacion.cuestionarioVersion.preguntas,
    evaluacion.respuestas,
  );
  if (preguntasFaltantes.length > 0) {
    return NextResponse.json(
      { ok: false, error: "PREGUNTAS_INCOMPLETAS", preguntasFaltantes },
      { status: 400 },
    );
  }

  try {
    const findings = calcularDiagnosticoV2(respuestasV2);
    const contexto = {
      pais: evaluacion.pais,
      region: evaluacion.region,
      sector: evaluacion.sector,
      subsector: evaluacion.subsector,
      rangoTamano: evaluacion.rangoTamano,
      rolParticipante: evaluacion.rolParticipante,
      // Ampliacion de filtros de Investigacion (I6-14/I6-21/I6-23,
      // requerimiento ampliado 2026-12-15).
      tecnologia: extraerTecnologia(evaluacion.cuestionarioVersion.preguntas, evaluacion.respuestas),
      periodo: calcularPeriodoTrimestral(evaluacion.periodoInicio),
    };

    // I6-24/I6-25 (2026-12-16): este es el UNICO momento de todo el
    // sistema en que existen a la vez el texto libre de la pregunta de
    // citas cualitativas Y los valores identificables de esta evaluacion
    // -- el pipeline de Investigacion (job de construccion) nunca hace
    // JOIN contra evaluaciones_expres_v2, asi que si no se redacta ahora,
    // ya no se puede redactar despues. Lo que sale de aca es SOLO el
    // texto ya redactado (o null); el original nunca se persiste en
    // ningun modelo de Investigacion.
    const textoCitaSinRedactar = extraerCitaCualitativaPendiente(
      evaluacion.cuestionarioVersion.preguntas,
      evaluacion.respuestas,
    );
    const valoresIdentificablesEvaluacion = [
      evaluacion.empresaNombre,
      evaluacion.nombreCompleto,
      evaluacion.correo,
      evaluacion.telefono,
    ].filter((valor): valor is string => typeof valor === "string" && valor.trim().length > 0);
    const citaCualitativaRedactada =
      textoCitaSinRedactar === null
        ? null
        : redactarTextoCita(textoCitaSinRedactar, valoresIdentificablesEvaluacion).textoRedactado;

    const hallazgosCreados = await prisma.$transaction((tx: Prisma.TransactionClient) =>
      persistirHallazgos(tx, id, findings, respuestaIdPorCodigo, contexto, citaCualitativaRedactada),
    );

    return NextResponse.json({
      ok: true,
      yaCompletada: false,
      hallazgos: hallazgosCreados.map(formatearHallazgoMacro),
    });
  } catch (err) {
    Sentry.captureException(err);
    logError("api/public/evaluations/[id]/complete POST", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
