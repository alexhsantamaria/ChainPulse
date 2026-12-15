// Dominio -- Incremento 6 (Investigacion), PR6: contrato de entrada de
// POST /api/follow-ups ("seguimiento de preguntas sugeridas").
//
// Catalogo de estados -- MISMO conjunto que el enum de Prisma
// EstadoPreguntaSugerida (prisma/schema.prisma), repetido aqui como
// arreglo de string porque este contrato es Zod puro (sin Prisma) --
// mismo criterio que FORMATOS_EXPORTACION_SOPORTADOS en
// solicitudExportacion.ts. Si el enum de Prisma cambia, este arreglo debe
// actualizarse a mano (no hay forma de derivarlo automaticamente mientras
// el cliente de Prisma este bloqueado por red en este entorno, ver
// ADR-0003).
//
// "No inventes una maquina de estados restrictiva si el producto todavia
// no la define" (Alex, PR6): este modulo NO valida que la transicion
// pedida sea "legal" segun ningun grafo de estados -- solo exige que el
// valor pertenezca al enum existente (ya lo hace z.enum) y que sea
// REALMENTE un cambio (eso lo exige la capa de infra, no este schema,
// porque "distinto del estado actual" depende del estado observado en la
// base, no del body).
import { z } from "zod";

export const ESTADOS_PREGUNTA_SUGERIDA = [
  "RECIBIDA",
  "AGRUPADA",
  "CANDIDATA",
  "EN_PRUEBA",
  "APROBADA",
  "RECHAZADA",
  "ESPECIALIZADA",
] as const;

export type EstadoPreguntaSugerida = (typeof ESTADOS_PREGUNTA_SUGERIDA)[number];

// I6-19 (2026-12-15, matriz v12 S14.2 "Confirmacion o contradiccion
// posterior"): eje DISTINTO del estado de curaduria de arriba -- un
// seguimiento puede marcar que la evaluacion posterior confirmo o
// contradijo la hipotesis que origino la sugerencia, independientemente
// de si tambien pide (o no) una transicion de estadoNuevo. Decision de
// producto (consultada con Alex): campo nuevo opcional, nunca una
// maquina de estados restrictiva sobre PreguntaSugerida.estado -- mismo
// criterio ya citado mas abajo para ESTADOS_PREGUNTA_SUGERIDA.
export const VEREDICTOS_SEGUIMIENTO_PREGUNTA = ["CONFIRMA", "CONTRADICE"] as const;

export type VeredictoSeguimientoPregunta = (typeof VEREDICTOS_SEGUIMIENTO_PREGUNTA)[number];

// Zod ESTRICTO (a diferencia de crearSugerenciaPreguntaSchema y de
// solicitudExportacionSchema, que usan z.object() plano y silenciosamente
// descartan claves desconocidas): Alex pide explicitamente "rechazar
// campos adicionales" para este contrato -- un cliente que envia
// investigadorId/estadoAnterior/createdAt/curadorId (o cualquier otro
// campo) recibe 400, no una inserccion silenciosa que ignora esos campos.
export const crearSeguimientoPreguntaSchema = z
  .object({
    preguntaSugeridaId: z.string().trim().min(1).max(64),
    nota: z.string().trim().min(1).max(2000),
    estadoNuevo: z.enum(ESTADOS_PREGUNTA_SUGERIDA).optional(),
    veredicto: z.enum(VEREDICTOS_SEGUIMIENTO_PREGUNTA).optional(),
  })
  .strict();

export type CrearSeguimientoPreguntaInput = z.infer<typeof crearSeguimientoPreguntaSchema>;
