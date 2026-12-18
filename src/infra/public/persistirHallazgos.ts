// Infraestructura publica — persiste los 5 DiagnosticFinding del motor v2
// como HallazgoExpres + HallazgoExpresTraza (RF22, gate macro/detalle:
// esto corre UNA sola vez, desde POST .../complete -- nunca se vuelve a
// llamar para la misma evaluacion, ver la ruta).
//
// HallazgoExpres.evidenciaFaltante es String[] (migrado 2026-09-20, ver
// prisma/migrations/20260920000000_evidencia_faltante_array/) -- coincide
// 1:1 con DiagnosticFinding.missingEvidence, sin workaround de join/split
// (el que existia antes, documentado en el Proyecto,
// chainpulse/pendientes-tecnicos-incremento2.md, quedo resuelto).
import type { Prisma } from "@prisma/client";
import type { DiagnosticFinding } from "@/domain/types";

export interface ContextoEvaluacion {
  pais: string;
  region: string | null;
  sector: string | null;
  subsector: string | null;
  rangoTamano: string | null;
  rolParticipante: string | null;
  // Ampliacion de filtros de Investigacion (I6-14/I6-21/I6-23,
  // requerimiento ampliado 2026-12-15). tecnologia: codigo cerrado de la
  // respuesta a Q5-fuente (null si no fue respondida). periodo: bucket
  // trimestral ya calculado por el caller (formato "AAAA-Tn") a partir de
  // EvaluacionExpresV2.periodoInicio -- nunca la fecha exacta.
  tecnologia: string | null;
  periodo: string;
}

/**
 * Unico campo que el pipeline de Investigacion (Incremento 6) lee — solo
 * variables no identificables (comentario de HallazgoExpres en
 * prisma/schema.prisma). Nunca un id de Respuesta aqui, van en
 * HallazgoExpresTraza.
 */
function construirContextoSnapshot(finding: DiagnosticFinding, contexto: ContextoEvaluacion) {
  return {
    dimension: finding.dimension,
    pais: contexto.pais,
    region: contexto.region,
    sector: contexto.sector,
    subsector: contexto.subsector,
    rangoTamano: contexto.rangoTamano,
    rolParticipante: contexto.rolParticipante,
    tecnologia: contexto.tecnologia,
    periodo: contexto.periodo,
    preguntaCodigos: finding.sourceQuestionIds,
    ruleVersion: finding.ruleVersion,
  };
}

export async function persistirHallazgos(
  tx: Prisma.TransactionClient,
  evaluacionExpresV2Id: string,
  findings: readonly DiagnosticFinding[],
  respuestaIdPorCodigo: Record<string, string>,
  contexto: ContextoEvaluacion,
  // I6-24/I6-25 (2026-12-16): texto YA REDACTADO de la pregunta no
  // puntuable de citas cualitativas, o null si esta evaluacion no la
  // respondio. El caller (ruta /complete) es el UNICO lugar del sistema
  // que tiene a la vez el texto libre y los valores identificables de la
  // evaluacion para poder tacharlos -- este modulo nunca redacta nada,
  // solo persiste un texto que ya llega seguro.
  citaCualitativaRedactada: string | null = null,
) {
  const creados = [];
  for (const [indice, finding] of findings.entries()) {
    const hallazgo = await tx.hallazgoExpres.create({
      data: {
        evaluacionExpresV2Id,
        dimension: finding.dimension,
        estadoCategoria: finding.status,
        enunciado: finding.statement,
        estadoEvidencia: finding.evidenceState,
        coberturaConfianza: finding.confidenceCoverage,
        evidenciaFaltante: finding.missingEvidence,
        siguienteVerificacion: finding.nextCheck,
        ruleVersion: finding.ruleVersion,
        contextoSnapshot: construirContextoSnapshot(finding, contexto) as unknown as Prisma.InputJsonValue,
        // Se completa UNICAMENTE en la primera fila (indice 0) de esta
        // evaluacion -- el job de construccion de Investigacion procesa
        // HallazgoExpres fila por fila (nunca agrupado por evaluacion),
        // asi que escribirlo en mas de una fila crearia dos citas para
        // la misma respuesta.
        citaCualitativaRedactada: indice === 0 ? citaCualitativaRedactada : null,
      },
    });

    const respuestaIds = finding.sourceQuestionIds
      .map((codigo) => respuestaIdPorCodigo[codigo])
      .filter((id): id is string => id !== undefined);

    await tx.hallazgoExpresTraza.create({
      data: { hallazgoExpresId: hallazgo.id, respuestaIds },
    });

    creados.push(hallazgo);
  }
  return creados;
}
