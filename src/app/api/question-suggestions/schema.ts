import { z } from "zod";

// Incremento 6 (Investigacion/S13), PR5 -- campos MINIMOS autorizados para
// "algo importante que ChainPulse no te pregunto?" (MVP-DEFINITIVO.md
// Seccion 6.5/13). Deliberadamente NO incluye "estado", "curadorId" ni
// "contextoSnapshot": esos tres se fijan SIEMPRE en el servidor (estado
// por el default de Prisma, RECIBIDA; los otros dos quedan null hasta que
// un curador o el job de construccion los complete) -- el cliente nunca
// puede fijarlos, ni siquiera enviandolos (el route handler solo lee los
// campos de este schema, nunca el body crudo).
export const crearSugerenciaPreguntaSchema = z.object({
  texto: z.string().trim().min(1).max(500),
  razon: z.enum(["RIESGO", "DEPENDENCIA", "COORDINACION", "DESEMPENO", "SECTOR", "OTRA"]),
  rolSugerido: z.string().trim().min(1).max(200).optional(),
  decisionAyuda: z.string().trim().min(1).max(1000).optional(),
  // Vinculo operacional opcional (para que el Curador vea contexto real
  // al revisar la sugerencia, ver comentario de PreguntaSugerida en
  // schema.prisma) -- nunca lo usa el camino de lectura del Investigador.
  evaluacionExpresV2Id: z.string().trim().min(1).max(64).optional(),
});

export type CrearSugerenciaPreguntaInput = z.infer<typeof crearSugerenciaPreguntaSchema>;
