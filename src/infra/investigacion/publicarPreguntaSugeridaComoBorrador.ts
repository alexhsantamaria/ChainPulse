// Infraestructura — I6-04 (Opcion A, decision de Alex 2026-12-15, ver
// chainpulse/diseno-i6-04-publicacion-pregunta-sugerida-2026-12-15.md):
// enlace de CONVENIENCIA entre una PreguntaSugerida ya APROBADA y el
// editor de RF20 ya existente. Reutiliza el 100% del mecanismo generico
// de gobernanza de versiones (corregirCuestionarioVersion/
// crearPreguntaVersion, RF19/RF20) -- esta funcion no reimplementa
// ninguna regla de negocio, solo orquesta: (1) ramifica un borrador
// nuevo desde la version vigente del cuestionario de investigacion, (2)
// agrega la sugerencia como una PreguntaVersion nueva, deliberadamente
// marcada esNoPuntuable=true y con "opciones": [] (incompleta a
// proposito -- publicar_cuestionario_version() rechaza OPCIONES_VACIO,
// asi que el curador SIEMPRE tiene que terminar de cargar opciones
// reales en el editor de RF20 antes de poder publicar esa version;
// nunca se publica nada automaticamente, cumpliendo la regla dura de
// I6-04 al pie de la letra).
//
// No transiciona el estado de PreguntaSugerida -- Alex ya establecio
// (ver chainpulse/auditoria-filas-p-incremento6-2026-12-15.md, nota
// sobre I6-19) "no inventes una maquina de estados restrictiva si el
// producto todavia no la define": no existe hoy un estado
// "INCORPORADA"/"PUBLICADA" para PreguntaSugerida, y esta tarea no lo
// agrega. Limitacion conocida, documentada en el informe de entrega: un
// curador puede pulsar el boton varias veces para la misma sugerencia,
// creando varios borradores distintos, cada uno con su propia copia de
// la pregunta -- no corrompe nada (cada borrador es independiente),
// solo exige que el curador descarte los que no use.
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../prisma/client";
import { obtenerPreguntaSugeridaCuradorPorId } from "./curaduriaPreguntaSugerida";
import { listarVersionesPorCodigo } from "../rf20/consultas";
import { corregirCuestionarioVersion, crearPreguntaVersion } from "../rf20/gobernanzaVersiones";

/**
 * Codigo fijo del unico cuestionario de investigacion que existe hoy
 * (ver prisma/seedCuestionarioV2.ts) -- no hay hoy ningun flujo de
 * sugerencias para otro cuestionario.
 */
export const CODIGO_CUESTIONARIO_SUGERENCIAS = "evaluacion-expres-v2";

/**
 * Valor fijo de dimension para la PreguntaVersion creada aqui --
 * EXACTAMENTE el mismo criterio que la subpregunta "Q5-fuente" en
 * prisma/seedCuestionarioV2.ts: dimension no es nullable en el schema,
 * pero esNoPuntuable=true hace que engine/v2/index.ts la ignore siempre
 * (nunca entra al calculo de ninguna de las 5 dimensiones). El valor es
 * arbitrario y nunca debe leerse como una clasificacion real de la
 * sugerencia.
 */
const DIMENSION_PLACEHOLDER_NO_PUNTUABLE = "INTEGRACION";

export type ResultadoPublicarPreguntaSugeridaComoBorrador =
  | {
      readonly ok: true;
      readonly versionId: string;
      readonly numeroVersion: number;
      readonly preguntaVersionId: string;
    }
  | { readonly ok: false; readonly motivo: "PREGUNTA_SUGERIDA_INEXISTENTE" }
  | { readonly ok: false; readonly motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" }
  | { readonly ok: false; readonly motivo: "CUESTIONARIO_INEXISTENTE" };

/**
 * Orquesta el enlace de conveniencia completo: valida que la sugerencia
 * exista y este APROBADA, ramifica un borrador nuevo del cuestionario
 * de investigacion (desde su version PUBLICADA vigente si existe, o la
 * mas reciente si todavia no hay ninguna publicada) y agrega la
 * sugerencia como PreguntaVersion nueva. Nunca toca la fila de
 * PreguntaSugerida ni publica nada.
 */
export async function publicarPreguntaSugeridaComoBorrador(
  preguntaSugeridaId: string,
  curadorId: string,
  cliente: PrismaClient = prisma,
): Promise<ResultadoPublicarPreguntaSugeridaComoBorrador> {
  const sugerencia = await obtenerPreguntaSugeridaCuradorPorId(preguntaSugeridaId, cliente);
  if (!sugerencia) return { ok: false, motivo: "PREGUNTA_SUGERIDA_INEXISTENTE" };
  if (sugerencia.estado !== "APROBADA") return { ok: false, motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" };

  const versiones = await listarVersionesPorCodigo(CODIGO_CUESTIONARIO_SUGERENCIAS, cliente);
  // Preferir la version PUBLICADA vigente; si todavia no hay ninguna
  // publicada (caso de bootstrap), ramificar desde la mas reciente --
  // listarVersionesPorCodigo() ya ordena por numero desc.
  const origen = versiones.find((version) => version.estado === "PUBLICADA") ?? versiones[0];
  if (!origen) return { ok: false, motivo: "CUESTIONARIO_INEXISTENTE" };

  const nuevaVersion = await corregirCuestionarioVersion(origen.id, curadorId, cliente);

  // Contar lo ya copiado en la version NUEVA (no en `origen`) -- evita
  // cualquier carrera con una edicion concurrente del origen entre la
  // lectura de arriba y este punto; el orden siempre queda 1..N sin
  // huecos, exigido por publicar_cuestionario_version().
  const totalCopiadas = await cliente.preguntaVersion.count({
    where: { cuestionarioVersionId: nuevaVersion.id },
  });

  // Codigo derivado del id (cuid, unico) de la sugerencia -- nunca
  // colisiona con Q1..Q7/Q5-fuente que corregirCuestionarioVersion() ya
  // copio en la version nueva.
  const codigo = `SUG-${sugerencia.id.slice(-10)}`;

  const resultadoPregunta = await crearPreguntaVersion(
    {
      versionId: nuevaVersion.id,
      codigo,
      orden: totalCopiadas + 1,
      texto: sugerencia.texto,
      dimension: DIMENSION_PLACEHOLDER_NO_PUNTUABLE,
      // Deliberadamente vacio -- ver comentario de cabecera: el curador
      // tiene que cargar opciones reales en el editor de RF20 antes de
      // que esta version pueda publicarse.
      opciones: [],
      esNoPuntuable: true,
    },
    cliente,
  );

  if (!resultadoPregunta.ok) {
    // No deberia ocurrir nunca en la practica -- la version recien
    // creada por corregirCuestionarioVersion() siempre esta en
    // BORRADOR, asi que VERSION_NO_ES_BORRADOR (el unico motivo de
    // rechazo real de crear_pregunta_version()) nunca deberia darse
    // aqui. Mismo criterio defensivo que el loop de copia dentro de
    // corregirCuestionarioVersion().
    throw new Error(`RF20_CREAR_PREGUNTA_SUGERIDA_RECHAZADA:${resultadoPregunta.motivo}`);
  }

  return {
    ok: true,
    versionId: nuevaVersion.id,
    numeroVersion: nuevaVersion.numero,
    preguntaVersionId: resultadoPregunta.id,
  };
}
