import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV15Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV15Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v15.mjs <v14-origen> <v15-destino> <reporte>");
}

const SHA256_V14_ESPERADO = "27a73024783b0175e08e4475b254f4a697f7c64d7b0d0df1261f45ec10c4cde1";

const origen = resolve(origenArg);
const destinoV15 = resolve(destinoV15Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v14 ya existente en el
// repo, byte a byte.
const sha256V14Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V14Real !== SHA256_V14_ESPERADO) {
  throw new Error(`SHA-256 de v14 no coincide: esperado ${SHA256_V14_ESPERADO}, obtenido ${sha256V14Real}`);
}

// Alcance de esta ronda (2026-12-17, continuacion de v14). Esta es la
// "recalculacion mayor" que v14 dejo explicitamente pendiente: las ~15
// filas del bloque Incremento 6 "Datos investigables"/"Espacio del
// investigador" con evidencia visiblemente mas debil que el resto de la
// matriz (varias literalmente "Identica", sin contenido propio).
//
// Metodo: para cada fila candidata, se releyo el texto completo de v13/v14
// (sin cambios desde v13 en ninguna de estas filas), se releyeron las
// entregas de 2026-12-15/16 relevantes, y se verifico CONTRA EL CODIGO REAL
// en el arbol de trabajo actual (grep/lectura directa, nunca solo los
// documentos de entrega) que cada pieza efectivamente existe, con cita
// archivo+linea concreta -- mismo rigor que la auditoria original de
// 2026-10-21 y que v1-v14.
//
// Hallazgo central: 12 de las ~15 filas candidatas correspondian a
// construccion que YA estaba completa y en el arbol de trabajo ANTES de que
// se generara v13 (2026-12-16T15:38), pero que v13 nunca reflejo -- ni
// siquiera parcialmente, en varios casos ("Identica" para filas con
// mecanismos enteros ya cableados). Confirmado comparando el timestamp de
// cada entrega (`created_at` en el Project) contra el timestamp de
// generacion de v13, documentado en `chainpulse/entrega-matriz-v13-2026-12-
// 16.md` (15:38:32). No es una correccion de criterio -- es una correccion
// de un hecho que v13 ya deberia haber capturado.
//
// 3 filas candidatas NO cambian en esta ronda, verificadas y descartadas:
// - I6-09 ("metodo de retiro"): el campo `ConsentimientoExpres.metodoRetiro`
//   existe en el schema, pero no se encontro NINGUN punto del codigo que lo
//   ESCRIBA (solo se lee) -- sigue siendo un campo de datos sin mecanismo
//   ejecutable, exactamente como decia v13. Sin cambio.
// - I6-17 ("Resultado generado"): ninguna entrega nueva lo toca; la
//   minimizacion deliberada (no exportar el resultado completo) sigue
//   vigente tal como la describe v13. Sin cambio.
// - I6-30 ("no inferir causalidad"): busqueda amplia en todo `src/` no
//   encontro ningun verificador semantico de causalidad -- la regla sigue
//   siendo contractual/de diseno, tal como v13 ya indicaba. Sin cambio.
//
// I4-16/I4-17 (evidencia debil, ya documentado en `chainpulse/hallazgo-
// evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md`) tampoco cambian aqui:
// ambas ya estan en `INV` y el generador prohibe transiciones sin efecto
// (Fallo cerrado #2) -- una correccion de evidencia con el mismo Estado
// necesitaria un mecanismo distinto a este generador, fuera de alcance de
// esta ronda.
const cambios = {
  "I6-04": [
    "INV",
    "`src/infra/investigacion/publicarPreguntaSugeridaComoBorrador.ts` (líneas 109-111) + ruta `POST /api/plataforma/preguntas-sugeridas/[id]/publicar-borrador`: ramifica un borrador nuevo de `evaluacion-expres-v2` vía `corregirCuestionarioVersion()` y agrega la pregunta sugerida con `opciones: []` explícito -- `publicar_cuestionario_version()` rechaza `OPCIONES_VACIO`, así que esa versión no puede publicarse hasta que el curador cargue opciones reales en el editor de RF20 ya existente. Nunca se publica nada automáticamente. Ver `chainpulse/entrega-i6-04-enlace-pregunta-sugerida-2026-12-15.md`.",
    "19 tests (7 orquestación + 7 ruta API + 4 componente + 1 página); typecheck/lint limpios; confirmado presente en el árbol de trabajo actual (133 líneas).",
    "Un curador puede pulsar el botón varias veces para la misma sugerencia, creando varios borradores distintos (documentado a propósito, sin enforcement más estricto); no se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV`. Esta fila estaba en v13 como `P` con evidencia genérica (\"revisión de PreguntaSugerida y del módulo único de publicación\") pese a que esta construcción ya estaba completa y en el árbol de trabajo desde el 2026-12-15, antes de que se generara v13 (2026-12-16 15:38) -- nunca se reflejó.",
  ],
  "I6-12": [
    "INV",
    "`src/infra/investigacion/construccionDataset.ts` línea 730: `calcularAgregadoTiemposYAbandono(tx, ahora, umbral)` se invoca y persiste en `ManifiestoConstruccion.tiemposAbandono` (campo declarado línea 140) dentro de `evaluarCeldasYDecidirPublicacion`, en cada corrida del job de construcción del dataset -- ya no es una función de dominio sin ningún punto de invocación real. Ver `chainpulse/entrega-i6-12-i6-13-cableado-manifiesto-2026-12-15.md`.",
    "8 tests nuevos en `agregadosOperativos.test.ts` + 1 test nuevo en `construccionDataset.test.ts` que confirma el campo persistido; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "No se ejecutó contra producción real (ningún dataset se ha publicado todavía con datos reales de usuarios).",
    "Alta",
    "Subir de `NI` a `INV`. Esta fila decía textualmente \"Idéntica\" en v13 (sin evidencia propia) pese a que el cableado real ya estaba completo y en el árbol desde el 2026-12-15, antes de v13 -- un caso más del mismo patrón de evidencia no actualizada que I4-16/I4-17.",
  ],
  "I6-13": [
    "INV",
    "Dos mitades del literal, ambas cerradas: (1) \"no lo sé\" -- `tasaNoSe` calculado y persistido (`construccionDataset.ts` línea 731, `src/domain/investigacion/tasaNoSe.ts`). (2) \"cambios de respuesta\" -- campo nuevo `Respuesta.vecesModificada` (schema.prisma), incrementado solo en la rama `update` del upsert (nunca en `create`) en `src/app/api/public/evaluations/[id]/answers/route.ts`, agregado persistido vía `tasaCambioRespuesta` (`construccionDataset.ts` línea 732, `src/domain/investigacion/tasaCambioRespuesta.ts`). Ver `chainpulse/entrega-i6-12-i6-13-cableado-manifiesto-2026-12-15.md` y `chainpulse/entrega-i6-13-cambios-respuesta-2026-12-16.md`.",
    "67 tests dirigidos (antes en 0 tests para `answers/route.ts`); suite completa 334/334 archivos, 3619/3619 tests; typecheck: solo el bloqueo estándar de Prisma Client desactualizado (`vecesModificada` no reconocida todavía, se resuelve con `prisma generate`).",
    "\"Cambio de respuesta\" se definió (decisión de Alex) como cualquier escritura posterior a la primera, sin importar si el valor es igual o distinto -- no es un historial completo de valores. No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV`. v13 decía \"no hay campos explícitos ni análisis específico para ambos fenómenos\" -- ya no es cierto para ninguna de las dos mitades.",
  ],
  "I6-14": [
    "INV",
    "`src/domain/investigacion/comparacionGrupos.ts` (`calcularComparacionPorGrupos`) + `src/infra/investigacion/comparacionGruposAgregado.ts` + persistido en `ManifiestoConstruccion.comparacionGrupos` (`construccionDataset.ts` línea 736) + ruta `GET /api/research/datasets/[version]/comparacion-grupos` + UI `CompararPorGrupoPanel.tsx`. `rolParticipante` es una de las 6 dimensiones soportadas (I6-14 es el caso particular de I6-23 con esa dimensión, por decisión explícita de Alex). Ver `chainpulse/entrega-i6-14-i6-23-comparacion-grupos-2026-12-15.md`.",
    "12 tests dominio/infra + 13 de la ruta API + 7 de componente; suite completa sharded 3233/3233; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "Cada grupo se evalúa de forma independiente contra el umbral de k-anonimato (20); un grupo que no lo alcanza queda visible pero suprimido. No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV` (igual que I6-23, construidos juntos). v13 decía \"no existe una vista comparativa específica entre roles\" -- ya no es cierto; completo desde el 2026-12-15, antes de v13, nunca reflejado.",
  ],
  "I6-15": [
    "INV",
    "`src/domain/investigacion/mapaConexiones.ts` + `src/infra/investigacion/mapaConexionesAgregado.ts` + persistido en `ManifiestoConstruccion.mapaConexiones` (`construccionDataset.ts` línea 733). Por cada par ordenado de tipos de nodo, cuenta organizaciones distintas con al menos una `ConexionCadena` de ese par -- nunca el grafo real, nunca nombres. Lee las tablas con RLS real (`Cadena`/`Nodo`/`ConexionCadena`) solo vía una función SQL `SECURITY DEFINER` nueva (`obtener_pares_mapa_para_investigacion`, migración `20261215170000`, sin ejecutar). Ver `chainpulse/entrega-i6-15-mapa-conexiones-opcion-a-2026-12-15.md`.",
    "Tests nuevos en dominio e infra; `construccionDataset.test.ts` actualizado; suite completa 3128/3128; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual (schema+migración+dominio+infra+wiring).",
    "La función SQL exige un consentimiento de \"cuenta completa para investigación\" (prefijo reservado `incremento6-cuenta-completa-investigacion-`) cuya pantalla de UI todavía no existe (deferida por Alex) -- mientras tanto el mecanismo siempre devuelve cero filas en producción: correcto y \"fallar cerrado\", no un bug, pero significa que el código está construido y probado localmente sin haber producido todavía ningún dato real. Migración SQL sin ejecutar.",
    "Alta (código/pruebas); sin evidencia de uso productivo, consistente con el criterio ya establecido \"código y pruebas acreditan como máximo INV\"",
    "Subir de `NI` a `INV`, con el mismo criterio ya aplicado a I6-19/S8-03/S11-09/10/13/18 en v13 (código+pruebas sin push ni CI real también se subió a `INV` allí, de forma consistente). v13 decía textualmente \"Idéntica\" pese a que esta construcción ya estaba completa desde el 2026-12-15. Para `IV` haría falta la pantalla de consentimiento (fuera de alcance aquí) y datos reales fluyendo.",
  ],
  "I6-16": [
    "INV",
    "`src/domain/investigacion/kpisAgregados.ts` + `src/infra/investigacion/kpisAgregadosInvestigacion.ts` + persistido en `ManifiestoConstruccion.kpisAgregados` (`construccionDataset.ts` línea 734). Por código de `DefinicionKpi`, publica valor promedio y tasa de verificación (`estado=VERIFICADO`), cada una evaluada de forma independiente contra el umbral de k-anonimato. Lee `observaciones_kpi`/`definicion_kpis` (RLS real) solo vía función SQL `SECURITY DEFINER` (`obtener_observaciones_kpi_para_investigacion`, migración `20261215180000`, sin ejecutar), filtrando `definicion_kpis.estado='PUBLICADA'`. Comparte el consentimiento de \"cuenta completa\" con I6-15/I6-18. Ver `chainpulse/entrega-i6-16-kpis-agregados-calidad-2026-12-15.md`.",
    "Tests nuevos en dominio e infra; `construccionDataset.test.ts`/`mapaConexionesAgregado.test.ts` actualizados; suite completa 3145/3145; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "Mismo bloqueo de consentimiento que I6-15 (cero filas reales hasta que exista la pantalla); migración SQL sin ejecutar.",
    "Alta (código/pruebas); sin evidencia de uso productivo",
    "Subir de `NI` a `INV`, mismo criterio que I6-15. v13 decía textualmente \"Idéntica\" pese a que esta construcción ya estaba completa desde el 2026-12-15.",
  ],
  "I6-18": [
    "INV",
    "`src/domain/investigacion/accionesElegidas.ts` + `src/infra/investigacion/accionesElegidasAgregado.ts` + persistido en `ManifiestoConstruccion.accionesElegidas` (`construccionDataset.ts` línea 735). Por cada par (`prioridadOrigen`, `estado`) de `AccionDecisionKpi`, publica cuántas organizaciones distintas tienen al menos una acción con esa combinación -- nunca `descripcionAccion` (texto libre). Lee `acciones_decision_kpi` (RLS real) solo vía función SQL `SECURITY DEFINER` (`obtener_acciones_decision_para_investigacion`, migración `20261215190000`, sin ejecutar). Comparte el consentimiento de \"cuenta completa\" con I6-15/I6-16. Ver `chainpulse/entrega-i6-18-acciones-elegidas-2026-12-15.md`.",
    "Tests nuevos en dominio e infra; `construccionDataset.test.ts` actualizado; suite completa 3161/3161; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "Mismo bloqueo de consentimiento que I6-15/I6-16 (cero filas reales hasta que exista la pantalla); migración SQL sin ejecutar.",
    "Alta (código/pruebas); sin evidencia de uso productivo",
    "Subir de `NI` a `INV`, mismo criterio que I6-15/I6-16. v13 decía textualmente \"Idéntica\" pese a que esta construcción ya estaba completa desde el 2026-12-15.",
  ],
  "I6-20": [
    "INV",
    "Dos piezas: (1) `DatasetContribution.preguntaCodigos: string[]` (campo real, `construccionDataset.ts` líneas 437/488) -- códigos de la pregunta sugerida, ya publicada como pregunta regular (I6-04), fluyen por el mismo pipeline que Q1-Q7. (2) Pipeline completo de codificación cualitativa humana: modelos `CitaCualitativa`/`CodigoCualitativo`/`AsignacionCodigoCita` (`prisma/schema.prisma` líneas 2807/2855/2878), 7 rutas API (`src/app/api/research/datasets/[version]/citas/**` para el investigador, `src/app/api/plataforma/citas-cualitativas/**` para el curador) y UI completa en ambos lados. Ver `chainpulse/entrega-i6-24-i6-25-capa1-schema-2026-12-16.md` a `capa5-ui-2026-12-16.md`.",
    "Suite completa tras las 5 capas: 319/319 archivos, 3482/3482 tests (capa 5 sola); typecheck/lint limpios salvo el bloqueo estándar de Prisma Client; confirmado presente en el árbol de trabajo actual (dominio/infra/rutas/UI, todos existen).",
    "La sugerencia libre original (el texto crudo de la pregunta sugerida) nunca se expone al investigador, solo el texto ya redactado/anonimizado (`textoRedactado`) -- decisión deliberada de privacidad, no una brecha. No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV`. v13 decía \"la codificación cualitativa completa sigue limitada\" -- ya no es cierto: el pipeline completo (schema+dominio+infra+endpoints+UI) estaba construido y en el árbol desde las 05:29 del 2026-12-16, horas antes de que se generara v13 (15:38) -- nunca se reflejó, ni siquiera parcialmente.",
  ],
  "I6-21": [
    "INV",
    "`DIMENSIONES_FILTRO_EXPORTACION` (`src/domain/investigacion/solicitudExportacion.ts`, líneas 85-93): 7 dimensiones reales -- `pais`, `sector`, `subsector`, `rangoTamano`, `rolParticipante`, `tecnologia`, `periodo` -- las 6 del literal (más `subsector`, extra). Threading completo: columna `SolicitudExportacionInvestigador.filtros` (Json?, migración `20261215160000`), `construirWhereFiltrosExportacion()`, bitácora, job de generación, UI (`SolicitarExportacionForm.tsx`, 7 campos). Ver `chainpulse/entrega-i6-21-filtros-exportacion-2026-12-15.md` y el follow-up `chainpulse/entrega-i6-21-followup-tecnologia-periodo-2026-12-16.md` (que agregó tecnología/periodo tras la reconciliación de I6-14/I6-23).",
    "43 tests (entrega inicial) + regresión del follow-up (36 + 11 tests); suite completa sharded 3236/3236; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual (las 7 dimensiones están en el schema real).",
    "Los filtros no son una frontera de seguridad (el investigador ya está autorizado para todo el dataset) -- solo acotan qué parte entra a una exportación puntual; la frontera real de anti-reidentificación sigue siendo k-anonimato, sin tocar. Migración sin ejecutar. No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV`. v13 decía \"la UI no ofrece todavía todo el conjunto literal de filtros, especialmente tecnología\" -- ya no es cierto desde el follow-up del 2026-12-16 a las 02:53, horas antes de que se generara v13 (15:38).",
  ],
  "I6-23": [
    "INV",
    "Mismo mecanismo que I6-14 (construidos juntos, I6-14 es el caso particular con `rolParticipante`): `calcularComparacionPorGrupos()` soporta las 6 dimensiones (`pais`/`sector`/`rangoTamano`/`rolParticipante`/`tecnologia`/`periodo`), reutilizando `evaluarGruposPorUmbral` (mismo primitivo de k-anonimato que `mapaConexiones.ts`/`accionesElegidas.ts`). UI con un selector de dimensión + tabla de una fila por valor (`CompararPorGrupoPanel.tsx`). Ver `chainpulse/entrega-i6-14-i6-23-comparacion-grupos-2026-12-15.md`.",
    "12 tests dominio/infra + 13 de la ruta API + 7 de componente; suite completa sharded 3233/3233; typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "Cada grupo se evalúa de forma independiente contra el umbral de k-anonimato (20); un grupo que no lo alcanza queda visible pero suprimido. No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV` (igual que I6-14). v13 decía \"la UI aún no ofrece una experiencia completa de comparación entre grupos\" -- ya no es cierto; completo desde el 2026-12-15/16, antes de v13.",
  ],
  "I6-24": [
    "INV",
    "Modelo humano-decide-con-sugerencia implementado end-to-end: `src/domain/investigacion/sugerenciaCodigoCualitativo.ts` (`sugerirCodigoCualitativo`, motor determinista por similitud léxica Jaccard sobre tokens normalizados, sin LLM) + UI `CodificarCitaForm.tsx` (líneas 112-113: \"Sugerencia del sistema: {etiqueta} (similitud: {%})\", el investigador puede aceptarla tal cual o editarla antes de enviar -- nunca se envía automáticamente). Ver `chainpulse/entrega-i6-24-i6-25-capa2-dominio-2026-12-16.md` y `capa5-ui-2026-12-16.md`.",
    "11 tests del motor de sugerencia (capa 2) + tests de componente (capa 5); suite completa 3265/3265 (capa 2) y 3482/3482 (capa 5); typecheck/lint limpios; confirmado presente en el árbol de trabajo actual.",
    "**El literal dice \"sugerencias de IA\" -- el motor construido es un algoritmo determinista de similitud léxica (Jaccard sobre tokens), explícitamente \"sin LLM\" por decisión de diseño, no una IA/ML entrenada.** Satisface la arquitectura del principio 10 (\"la IA sugiere, un humano decide\" -- el eje que importa es que la decisión final siempre es humana, nunca automática), pero no es literalmente \"IA\" en el sentido de aprendizaje automático. No se ejecutó contra producción real.",
    "Media-alta (la arquitectura humano-decide está confirmada con certeza; la calificación de \"IA\" del mecanismo de sugerencia es una interpretación, no un hecho verificado)",
    "Subir a `INV`, con la salvedad explícita de la Limitación de arriba. v13 decía \"no se implementó un sugeridor de códigos por IA\" -- un sugeridor SÍ se implementó (determinista, no de IA/ML) y ya está cableado en la UI; si Alex considera que el literal exige específicamente un modelo de IA/ML (no una heurística determinista), esta fila debería bajar de nuevo o quedar con una nota distinta -- la decisión final queda en sus manos.",
  ],
  "I6-25": [
    "INV",
    "Los 3 componentes del literal, confirmados en el schema real: `CitaCualitativa` (citas anonimizadas, `prisma/schema.prisma` línea 2807, capas 1-5 completas), `AsignacionCodigoCita.notas` (notas, línea ~2892, opcional, máx. 2000 caracteres), `AusenciaCodigoCita` (casos negativos, línea 2937 -- tabla separada, `@@unique([citaId, investigadorId])`, definición de Alex: \"el investigador revisa el catálogo y determina explícitamente que ninguno aplica\"). Ver `chainpulse/entrega-i6-24-i6-25-capa1-schema-2026-12-16.md` (citas), `chainpulse/entrega-i6-25-notas-2026-12-16.md` (notas) y `chainpulse/entrega-i6-25-casos-negativos-2026-12-16.md` (casos negativos).",
    "Suite completa tras el último de los 3 cierres (casos negativos): 332/332 archivos, 3598/3598 tests (129 nuevas/actualizadas específicas de esa entrega); typecheck: solo el bloqueo estándar de Prisma Client; lint limpio; confirmado presente en el árbol de trabajo actual (3 modelos, GRANT mínimo diferenciado por tabla).",
    "Ninguna pantalla existente muestra las notas de una asignación ya codificada (el camino de lectura no se construyó, documentado a propósito). No se ejecutó contra producción real.",
    "Alta",
    "Subir a `INV`. v13 decía \"no existe contrato completo para casos negativos y citas anonimizadas\" -- los 3 componentes ya estaban completos (o se completaron esa misma tarde) antes/alrededor de que se generara v13; la propia entrega de v13 mencionó que \"notas\" se había agregado pero que faltaban los otros 2 -- esos 2 se cerraron horas después, el mismo día, y nunca llegaron a una nueva versión de la matriz hasta ahora.",
  ],
};

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v15 auditada (2026-12-17)

Esta v15 parte EXCLUSIVAMENTE de la v14 ya existente en el repo. La fuente se preserva byte a byte. Es la recalculación mayor que v14 dejó explícitamente pendiente: las ~15 filas del bloque Incremento 6 "Datos investigables"/"Espacio del investigador" con evidencia más débil que el resto de la matriz, releídas contra el código real (no solo contra documentos de entrega) con el mismo rigor archivo+línea que la auditoría original de 2026-10-21.

## Fuente y método

- Fuente v14: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v14.md\`.
- SHA-256 v14 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V14_ESPERADO}\`.
- Tamaño v14: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v15.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.
- Criterio conservador (heredado, sin cambios): código/pruebas acreditan como máximo \`INV\`, verificadas localmente; \`IV\` exige validación independiente en uso real/producción.

## Hallazgo central de esta ronda

12 de las ~15 filas candidatas de Incremento 6 correspondían a construcción que YA estaba completa y en el árbol de trabajo actual ANTES de que se generara v13 (2026-12-16T15:38:32, ver \`chainpulse/entrega-matriz-v13-2026-12-16.md\`), pero que v13 nunca reflejó -- ni siquiera parcialmente, en varios casos literalmente "Idéntica" para filas con mecanismos enteros ya cableados y probados. Confirmado archivo por archivo contra el árbol real (no solo contra los documentos de entrega): los 12 archivos/módulos citados en la tabla de abajo existen hoy en la rama de trabajo \`codex/i6-24-i6-25-infra-citas-cualitativas\`. No es una corrección de criterio -- es una corrección de un hecho que v13 ya debería haber capturado.

Las 12 casillas que cambian: **I6-04, I6-12, I6-13, I6-14, I6-15, I6-16, I6-18, I6-20, I6-21, I6-23, I6-24, I6-25**. Todas suben a \`INV\` (código y pruebas verificados localmente, sin push ni CI real -- mismo criterio ya aplicado de forma consistente en v13 a I6-19/S8-03/S11-09/10/13/18 e I3-22/24/25).

3 filas candidatas fueron verificadas y descartadas, SIN cambio: **I6-09** (el campo \`metodoRetiro\` existe pero ningún código lo escribe todavía -- sigue siendo un dato sin mecanismo ejecutable), **I6-17** (sin construcción nueva, minimización deliberada sigue vigente) e **I6-30** (sin verificador de causalidad en ningún lugar de \`src/\` -- la regla sigue siendo contractual).

I4-16/I4-17 (evidencia débil, ya documentado en \`chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md\`) tampoco cambian aquí: ambas ya están en \`INV\` y el generador prohíbe transiciones sin efecto -- una corrección de evidencia con el mismo Estado necesita un mecanismo distinto a este generador, fuera de alcance.

Una salvedad explícita: **I6-24** sube a \`INV\` con una nota de Limitación poco común -- el literal pide "sugerencias de IA" y lo construido es un algoritmo determinista de similitud léxica (Jaccard), no una IA/ML entrenada. La arquitectura humano-decide está confirmada; la calificación de "IA" del mecanismo de sugerencia es una interpretación que Alex puede revisar.

## Matriz auditada
`;

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v14");
let cuerpo = fuente.slice(inicioMatriz);

const estadoAnterior = new Map();
for (const line of cuerpo.split(/\r?\n/)) {
  const id = line.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
  const estado = line.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
  if (id && estado) estadoAnterior.set(id, estado);
}

// Fallo cerrado #2: ninguna transicion declarada puede ser un no-op.
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v14`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada para ${id}: ${anterior} -> ${nuevo}`);
}

for (const [id, [nuevo, evidencia, validacion, limitacion, confianza, recomendacion]] of Object.entries(cambios)) {
  const re = new RegExp(`^\\|\\s*${id.replace("-", "\\-")}\\s*\\|.*$`, "m");
  const linea = cuerpo.match(re)?.[0];
  if (!linea) throw new Error(`No se pudo localizar la linea ${id}`);
  const estadoMatch = /\|\s*(IV|INV|P|IND|NI|OR)\s*\|/.exec(linea);
  if (!estadoMatch) throw new Error(`No se pudo localizar el Estado ${id}`);
  const prefijo = linea.slice(0, estadoMatch.index);
  const nuevaLinea = `${prefijo}| ${nuevo} | ${evidencia} | ${validacion} | ${limitacion} | ${confianza} | ${recomendacion} |`;
  cuerpo = cuerpo.replace(linea, nuevaLinea);
}

let v15 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v15 = v15.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

v15 += `
---

## Verificacion de cambios respecto a v14

**Cambios de clasificación: ${Object.keys(cambios).length}** (${Object.keys(cambios).join(", ")}). Ninguna otra de las 209 filas cambió de Estado en esta ronda; las ${209 - Object.keys(cambios).length} restantes son idénticas carácter por carácter a v14 (verificado abajo en fallo cerrado). Las 12 transiciones están respaldadas por lectura directa del código real en el árbol de trabajo actual (archivo+línea), no solo por los documentos de entrega.

**Cambios de formato: el formato de las 209 filas NO cambió** (mismas 9 columnas, mismo orden, misma estructura de tabla que v14).

*209 casillas evaluadas individualmente, ${Object.keys(cambios).length} con cambio de Estado en esta ronda. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decisión sigue siendo de Alex. Preparado en una rama dedicada, sin commit hasta revisión (bloqueo estándar de Prisma Client desactualizado).*
`;

const extraer = (texto, finalCorte) => {
  const desde = texto.indexOf("## Incremento 2");
  const hasta = finalCorte != null ? finalCorte : texto.length;
  const filas = [];
  for (const linea of texto.slice(desde, hasta).split(/\r?\n/)) {
    const id = linea.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
    const estado = linea.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
    if (id && estado) filas.push({ id, estado, linea });
  }
  return { filas };
};

const { filas: filas14 } = extraer(fuente);
const corteV15 = v15.indexOf("\n---\n\n## Verificacion de cambios respecto a v14");
const { filas: filas15 } = extraer(v15, corteV15 < 0 ? undefined : corteV15);

const ids14 = new Set(filas14.map((f) => f.id));
const ids15 = new Set(filas15.map((f) => f.id));

if (filas14.length !== 209 || ids14.size !== 209) {
  throw new Error(`Integridad invalida en v14: filas=${filas14.length}, ids=${ids14.size}`);
}
if (filas15.length !== 209 || ids15.size !== 209) {
  throw new Error(`Integridad invalida en v15: filas=${filas15.length}, ids=${ids15.size}`);
}

// Fallo cerrado #3: el conjunto de 209 IDs debe ser identico.
const soloEnV14 = [...ids14].filter((id) => !ids15.has(id));
const soloEnV15 = [...ids15].filter((id) => !ids14.has(id));
if (soloEnV14.length > 0 || soloEnV15.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v14 y v15. Solo en v14: ${JSON.stringify(soloEnV14)}. Solo en v15: ${JSON.stringify(soloEnV15)}`);
}

// Fallo cerrado #4: el conjunto de IDs con Estado distinto debe ser
// exactamente el declarado.
const estadoPorId14 = new Map(filas14.map((f) => [f.id, f.estado]));
const estadoPorId15 = new Map(filas15.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids14].filter((id) => estadoPorId14.get(id) !== estadoPorId15.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #5: las filas no declaradas deben ser identicas.
const lineaPorId14 = new Map(filas14.map((f) => [f.id, f.linea]));
const lineaPorId15 = new Map(filas15.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids14) {
  if (id in cambios) continue;
  const l14 = lineaPorId14.get(id);
  const l15 = lineaPorId15.get(id);
  if (l14 !== l15) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas en "cambios" difieren caracter por caracter entre v14 y v15: ${JSON.stringify(diferenciasInesperadas)}`);
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  const porcentaje = puntuables.length > 0 ? (puntaje / puntuables.length) * 100 : 0;
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number(porcentaje.toFixed(3)) };
};

const m14 = medir(filas14);
const m15 = medir(filas15);
if (m14.puntuables !== 199 || m14.puntaje !== 124.8 || Math.abs(m14.porcentaje - 62.714) > 0.01) {
  throw new Error(`No se reprodujo v14: ${JSON.stringify(m14)}`);
}

await mkdir(dirname(destinoV15), { recursive: true });
await writeFile(destinoV15, v15, "utf8");
const hash15 = createHash("sha256").update(Buffer.from(v15, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v15 -- 2026-12-17

## Resultado

- v14: ${filas14.length} filas, ${ids14.size} IDs únicos, ${m14.puntuables} puntuables, ${m14.puntaje.toFixed(2)}/${m14.puntuables} = ${m14.porcentaje.toFixed(3)} %.
- v15: ${filas15.length} filas, ${ids15.size} IDs únicos, ${m15.puntuables} puntuables, ${m15.puntaje.toFixed(2)}/${m15.puntuables} = ${m15.porcentaje.toFixed(3)} %.
- Cambios de Estado: ${Object.keys(cambios).length} (${Object.keys(cambios).join(", ")}); filas sin cambio de Estado: ${209 - Object.keys(cambios).length}.
- Distribución v14: ${JSON.stringify(m14.distribucion)}.
- Distribución v15: ${JSON.stringify(m15.distribucion)}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v14 (fuente, fijado y verificado antes de generar): \`${SHA256_V14_ESPERADO}\`.
- SHA-256 v15: \`${hash15}\`.
- Conjunto de 209 IDs: idéntico entre v14 y v15.
- IDs con Estado distinto entre v14 y v15: exactamente los 12 declarados -- ninguno más, ninguno menos.
- Las filas no declaradas en "cambios" son idénticas carácter por carácter entre v14 y v15.
- Ninguna transición declarada es un no-op.
- Filas fuera del denominador (sin cambios respecto a v14): \`I4-14\`, \`S8-04\` y \`S12-01\`...\`S12-08\` -- 10 en total.
- Ninguno de los 12 cambios fue pusheado a \`origin/main\` ni corrió CI/despliegue -- respaldados por código y pruebas ya verificados localmente en esta sesión, mismo criterio ya aplicado en v13.

## Lo verificado y descartado en esta ronda (sin cambio de Estado)

- **I6-09**: el campo \`ConsentimientoExpres.metodoRetiro\`/\`retiradoEn\` existe en el schema y se LEE en varios lugares (\`agregadosOperativos.ts\`, \`construccionDataset.ts\`), pero ningún punto del código lo ESCRIBE -- sigue siendo un campo de datos sin mecanismo ejecutable de retiro. Sin cambio.
- **I6-17**: ninguna entrega de esta ventana lo toca; la minimización deliberada (no exportar el resultado completo original) sigue vigente tal como v13/v14 la describen. Sin cambio.
- **I6-30**: búsqueda amplia (\`grep -rn "causal"\`) en todo \`src/\` no encontró ningún verificador semántico de causalidad -- la regla sigue siendo contractual/de diseño. Sin cambio.
- **I4-16/I4-17**: evidencia débil ya documentada (ver \`chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md\`), pero ambas ya están en \`INV\` -- una corrección de evidencia sin cambio de Estado no puede pasar por el Fallo cerrado #2 de este generador. Sin cambio en esta ronda.

## Reproducción

Ejecutar el generador con la v14 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v14.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v14 no es exactamente \`${SHA256_V14_ESPERADO}\`; no encuentra 209 IDs únicos en v14 o en v15; el conjunto de IDs difiere entre v14 y v15; alguna fila no declarada difiere carácter por carácter; el conjunto de IDs con Estado distinto no es exactamente los 12 declarados; alguna transición declarada no cambia realmente el Estado; o si v14 no reproduce 124,80/199 = 62,714 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v14: m14, v15: m15, cambios: Object.keys(cambios).length, sha256V14: sha256V14Real, sha256V15: hash15 }, null, 2));
