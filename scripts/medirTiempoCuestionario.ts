// Script de mantenimiento -- SOLO LECTURA. I2-23 ("Tiempo objetivo
// inicial 60-90 segundos ... a validar con uso real, no un limite duro
// como RNF2").
//
// IMPORTANTE -- antes de escribir este script se agrego, por error, una
// columna nueva (EvaluacionExpresV2.completadaEn) para esto. Al revisar
// src/domain/investigacion/tiemposAbandono.ts (I6-12, "Tiempos y
// abandono") se confirmo que el dato YA EXISTE: el propio comentario de
// ese archivo dice textualmente "la experiencia tipica que I2-23 quiere
// medir (60-90 segundos objetivo)" -- MIN("createdAt") de
// "hallazgos_expres" por evaluacion, agrupado, es exactamente el mismo
// instante que una columna nueva habria guardado (persistirHallazgos.ts
// crea los HallazgoExpres de forma atomica e idempotente, un solo
// momento por evaluacion). La columna se revirtio -- este script lee el
// dato que ya estaba ahi, con la MISMA consulta que usa
// obtenerFilasEvaluacionTiempo() en
// src/infra/investigacion/agregadosOperativos.ts, en vez de duplicar
// schema para algo derivable.
//
// Diferencia deliberada con calcularAgregadoTiemposYAbandono() (el
// mecanismo de I6-12): ese esta pensado para publicarse a investigadores
// externos, por eso filtra por consentimiento vigente Y aplica el umbral
// de k-anonimato (UMBRAL_K_ANONIMATO_DEFAULT) -- con pocas organizaciones
// consentidas, o mientras no exista la pantalla de "cuenta completa para
// investigacion" (ver consentimientoCuentaCompleta.ts, I6-15/16/18),
// puede devolver "no publicable" aunque haya datos reales. Este script es
// para VOS directamente (no para publicar a nadie): sin filtro de
// consentimiento, sin umbral -- todas las evaluaciones reales, para que
// puedas responder la pregunta del literal ya mismo, sin esperar esa
// pantalla.
//
// Usa DATABASE_URL (rol de runtime): "evaluaciones_expres_v2" y
// "hallazgos_expres" son publicas/anonimas, sin RLS (RF11) -- no hace
// falta SEED_DATABASE_URL.
//
// Uso:
//   npm run cuestionario:medir-tiempo
import "./_cargarEnv";
import { Client } from "pg";
import { calcularResumenTiempoCuestionario, type EvaluacionConTiempos } from "../src/domain/analisisTiempoCuestionario";

interface FilaEvaluacionTiempo {
  creada_en: Date;
  primer_hallazgo_en: Date | null;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL no esta configurado (ver .env.example).");
  }

  const client = new Client({ connectionString });
  await client.connect();
  let filas: FilaEvaluacionTiempo[];
  try {
    // Misma consulta que obtenerFilasEvaluacionTiempo() en
    // src/infra/investigacion/agregadosOperativos.ts (I6-12): MIN("createdAt")
    // de hallazgos_expres por evaluacion es el proxy ya establecido de
    // "completada" (ver el comentario de RegistroTiempoEvaluacion.primerHallazgoEn
    // en src/domain/investigacion/tiemposAbandono.ts).
    const resultado = await client.query<FilaEvaluacionTiempo>(`
      SELECT ev."createdAt" AS creada_en, h."primerHallazgoEn" AS primer_hallazgo_en
      FROM "evaluaciones_expres_v2" ev
      LEFT JOIN (
        SELECT "evaluacionExpresV2Id", MIN("createdAt") AS "primerHallazgoEn"
        FROM "hallazgos_expres"
        GROUP BY "evaluacionExpresV2Id"
      ) h ON h."evaluacionExpresV2Id" = ev."id"
    `);
    filas = resultado.rows;
  } finally {
    await client.end();
  }

  const evaluaciones: EvaluacionConTiempos[] = filas.map((fila) => ({
    createdAt: fila.creada_en,
    completadaEn: fila.primer_hallazgo_en,
  }));

  const resumen = calcularResumenTiempoCuestionario(evaluaciones);

  console.log(`Evaluaciones totales en la tabla: ${evaluaciones.length}`);
  console.log(`Evaluaciones completadas (con al menos 1 hallazgo): ${resumen.totalCompletadas}`);
  if (resumen.totalCompletadas === 0) {
    console.log("Sin evaluaciones completadas todavia -- no hay nada que medir por ahora.");
    return;
  }
  console.log(`Mediana: ${resumen.medianaSegundos?.toFixed(1)}s`);
  console.log(`P90: ${resumen.p90Segundos?.toFixed(1)}s`);
  console.log(`Minimo: ${resumen.minSegundos?.toFixed(1)}s`);
  console.log(`Maximo: ${resumen.maxSegundos?.toFixed(1)}s`);
  console.log(
    `Dentro del rango 60-90s (literal de I2-23): ${resumen.dentroDelRango6090} de ${resumen.totalCompletadas} (${resumen.porcentajeDentroDelRango?.toFixed(1)}%)`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
