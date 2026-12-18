import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV13Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV13Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v13.mjs <v12-origen> <v13-destino> <reporte>");
}

const SHA256_V12_ESPERADO = "9537a07bdc412ed574113f626984ea317129b47133a029ed0c21ca398ffc3a76";

const origen = resolve(origenArg);
const destinoV13 = resolve(destinoV13Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v12 ya existente en el
// Project (generada por generar-matriz-209-v12.mjs), byte a byte -- no una
// copia editada ni una version distinta.
const sha256V12Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V12Real !== SHA256_V12_ESPERADO) {
  throw new Error(`SHA-256 de v12 no coincide: esperado ${SHA256_V12_ESPERADO}, obtenido ${sha256V12Real}`);
}

// Alcance explicito de esta ronda (2026-12-16), por continuacion directa de
// la autorizacion de Alex "vamos adelante con lo que quede": 10 casillas con
// cambio real de Estado, todas respaldadas por codigo y pruebas construidos
// o auditados en esta misma sesion, documentadas en el Project "Bigdevelopment":
//
// - I6-19 (P->INV): UI construida sobre backend preexistente. Ver
//   chainpulse/entrega-i6-19-ui-2026-12-16.md.
// - I3-22, I3-24, I3-25 (P->INV cada una): 3 ramas locales no pusheadas,
//   auditadas y fusionadas en un worktree desechable solo para probar
//   compatibilidad -- typecheck/lint limpios, 39/39 pruebas verdes, sin
//   conflicto real pese a tocar el mismo archivo. Ver
//   chainpulse/auditoria-ramas-i3-22-i3-24-i3-25-2026-12-16.md.
// - S8-03 (NI->INV): primera capa de analitica real separada de OLTP.
//   Ver chainpulse/entrega-s8-03-capa-analitica-accion-prioritaria-2026-12-16.md.
// - S8-04 (NI->OR): declarada fuera de alcance del MVP por decision
//   EXPLICITA de Alex (mismo tratamiento que I4-14), no por inferencia de
//   Claude. Ver chainpulse/entrega-s8-04-decision-fuera-de-alcance-2026-12-16.md.
// - S11-09, S11-10, S11-13, S11-18 (cada una -> INV): 4 endpoints de
//   Seccion 11 de menor riesgo, construidos esta sesion. Ver
//   chainpulse/entrega-seccion11-endpoints-alias-2026-12-16.md.
//
// Criterio aplicado de forma UNIFORME a las 10 (incluidas I3-22/24/25,
// cuyas ramas no estan pusheadas ni han corrido CI): el mismo criterio
// conservador ya vigente desde v1 -- "codigo y pruebas automatizadas...
// permiten como maximo INV" -- se basa en verificacion LOCAL de codigo y
// pruebas, no en la presencia de CI/despliegue exitosos (esto ultimo, la
// propia v12 lo cita solo como refuerzo adicional sobre I6-01/I6-02, que
// SI tenian PR fusionado; no lo exige como condicion para INV). Aplicar un
// criterio mas estricto solo para I3-22/24/25 y no para el resto del
// trabajo de esta misma sesion -- igualmente sin push ni CI -- habria sido
// inconsistente.
//
// Explicitamente NO tocadas en esta ronda, aunque tambien se trabajaron hoy,
// porque su Estado no cambia (su literal exige mas de lo que ya existe) o
// porque falta una confirmacion de Alex:
// - I6-25: se agrego el sub-componente "notas" (ver
//   chainpulse/entrega-i6-25-notas-2026-12-16.md), pero el literal completo
//   exige tambien "casos negativos" (sin definicion de Alex todavia) y
//   "citas anonimizadas" -- se mantiene `P`.
// - S8-05: se construyo la sub-brecha de auditoria transversal (ver
//   chainpulse/entrega-s8-05-auditoria-transversal-2026-12-16.md), pero la
//   sub-brecha de latencia sigue sin activar y solo 3 de ~12 rutas de
//   mutacion quedaron instrumentadas -- se mantiene `P`.
// - S9-10: hallazgo nuevo sugiere que la regla de 90 dias ya esta
//   vacuamente satisfecha (ver chainpulse/hallazgo-s9-10-retencion-v2-2026-12-16.md),
//   pero el propio documento recomienda NO reclasificar sin que Alex lo
//   confirme primero -- se mantiene `P`.
// Ninguna otra casilla fue reevaluada en esta ronda.
const cambios = {
  "I3-22": [
    "INV",
    "Rama local `codex/i3-22-editar-nombre-tipo-nodo` implementa edicion real de nombre y tipo de nodo (mecanismo de UI + `PATCH` dedicado), cerrando la ausencia directa que v12 documentaba (el unico mecanismo existente editaba solo posicion). Auditoria de esta sesion (`chainpulse/auditoria-ramas-i3-22-i3-24-i3-25-2026-12-16.md`): fusionada en un worktree desechable junto con I3-24/I3-25 sobre el mismo archivo (`MapaCadenaCanvas.tsx`) sin conflicto real -- el panel de edicion de I3-22 y el hint de minimizacion de I3-25 coexisten en el mismo bloque JSX sin pisarse.",
    "`npx tsc --noEmit` limpio, `npm run lint` limpio (unica advertencia preexistente no relacionada), 39/39 pruebas verdes de las 3 ramas combinadas (incluye las pruebas propias de edicion de nodo).",
    "Rama local, no pusheada ni fusionada a `origin/main` -- sin CI ni despliegue que la valide todavia. Worktree de prueba ya eliminado; la rama original queda intacta para que Alex la revise y empuje.",
    "Alta",
    "Subir a `INV`. Pendiente de que Alex empuje la rama (triage ya documentado en `chainpulse/triage-branches-backlog-2026-12-16.md`); subir a `IV` solo con uso real independiente en produccion.",
  ],
  "I3-24": [
    "INV",
    "Rama local `codex/i3-24-procedencia-evidencia-conexion` agrega procedencia de evidencia (autoria/fuente) a `ConexionCadena`, cerrando la ausencia directa que v12 documentaba (el modelo no tenia ningun campo de autoria, solo `createdAt`/`updatedAt`). Auditoria de esta sesion confirma fusion limpia con I3-22/I3-25 sobre el mismo archivo, sin conflicto semantico real (cada rama toca un panel distinto o complementario).",
    "Mismos resultados combinados que I3-22: `npx tsc --noEmit` limpio, lint limpio, 39/39 pruebas verdes (incluye `actualizarFlujosConexionCadena.test.ts` y las pruebas de evidencia de conexion, 17+9 casos).",
    "Rama local sin pushear ni fusionar -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Mismo pendiente de push que I3-22/I3-25.",
  ],
  "I3-25": [
    "INV",
    "Rama local `codex/i3-25-minimizacion-nombre-nodo` agrega la guia de minimizacion al campo \"Nombre del nodo\" cuando el tipo es `ORGANIZACION` -- exactamente la recomendacion que v12 senalaba como pendiente, igualando el tratamiento que ya existia en `responsableDecision`.",
    "Mismos resultados combinados que I3-22/I3-24 (tsc/lint limpios, 39/39 pruebas verdes); diff inspeccionado a mano confirmando que el hint de I3-25 se inserta dentro del mismo panel que crea I3-22, sin pisar su contenido.",
    "Rama local sin pushear ni fusionar -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Mismo pendiente de push que I3-22/I3-24.",
  ],
  "I6-19": [
    "INV",
    "UI construida esta sesion (`chainpulse/entrega-i6-19-ui-2026-12-16.md`): pagina de listado `/plataforma/investigador/preguntas-sugeridas` (Server Component, lee `listarPreguntasSugeridasAprobadas()` directamente) y pagina de detalle `[id]/page.tsx` con `RegistrarSeguimientoForm.tsx` (client component) que envia `POST /api/follow-ups` con `nota` (obligatoria) y `veredicto` (opcional, CONFIRMA/CONTRADICE) -- el endpoint y el campo `veredicto` en `SeguimientoPreguntaSugerida` ya existian antes de esta sesion; la brecha era exclusivamente la ausencia de UI, confirmada por grep exhaustivo previo de que ningun componente llamaba a `/api/follow-ups`.",
    "23 pruebas nuevas en 5 archivos (`listadosInvestigador.test.ts` +10, listado +2, detalle +2, `RegistrarSeguimientoForm.test.tsx` +6, `layout.test.tsx` actualizado), todas verdes; `npx tsc --noEmit` sin errores nuevos; `npm run lint` limpio; suite completa 330/330 archivos, 3546/3546 pruebas.",
    "Sin commitear (bloqueo estandar de Prisma Client desactualizado) ni pushear -- sin CI ni despliegue. El formulario deliberadamente nunca expone `estadoNuevo` (eje de curaduria, fuera de alcance de este literal).",
    "Alta",
    "Subir a `INV`. Subir a `IV` solo con uso real independiente en produccion, tras push/CI/despliegue de Alex.",
  ],
  "S8-03": [
    "INV",
    "Construida esta sesion (`chainpulse/entrega-s8-03-capa-analitica-accion-prioritaria-2026-12-16.md`): tabla nueva `AccionPrioritariaAgregada` (agregados periodicos, 1 fila por cadena), refrescada por un job de pg-boss (`recomputar-accion-prioritaria`) disparado tras cada respuesta que afecta hallazgos; la lectura de I5-05/ACCION_PRIORITARIA ya no hace `findMany` en vivo sobre OLTP, lee la fila precomputada. Primera capa analitica real separada de OLTP en todo el proyecto (antes, 0 vistas materializadas/tablas de agregados en todas las migraciones).",
    "16 archivos nuevos/modificados, 91 pruebas dirigidas verdes; suite completa 326/326 archivos, 3525/3525 pruebas; `npx tsc --noEmit` solo el error preexistente conocido; lint limpio.",
    "Migra unicamente 1 de las 6 consultas de Incremento 5 (el minimo que la propia microauditoria de origen fija como suficiente para cerrar la casilla). Sin commitear/pushear -- requiere ademas que Alex corra `npm run jobs:bootstrap` para crear la cola nueva en produccion.",
    "Alta",
    "Subir a `INV`. Pendiente de `prisma generate`/`migrate` + `jobs:bootstrap` + push/CI de Alex para validacion en uso real.",
  ],
  "S8-04": [
    "OR",
    "Decision explicita de Alex, 2026-12-16 (`chainpulse/entrega-s8-04-decision-fuera-de-alcance-2026-12-16.md`): declarar la capa de IA opcional fuera de alcance del MVP, mismo tratamiento que `I4-14`. Se verifico antes de la decision que la brecha seguia siendo real (cero dependencias de IA en el proyecto).",
    "No aplica (decision de producto, no construccion de codigo).",
    "No aplica -- casilla fuera del denominador puntuable, igual que `I4-14` y `S12-01`...`S12-08`.",
    "Alta",
    "Mantener `OR`. Si Alex reabre esto post-MVP, el documento de decision sirve de punto de partida (sin pieza parcial construida).",
  ],
  "S11-09": [
    "INV",
    "Construida esta sesion (`chainpulse/entrega-seccion11-endpoints-alias-2026-12-16.md`): `GET /api/cadenas/[id]/comparacion` nuevo, expone los `HallazgoCadena` del motor de comparacion multi-rol (RF38/RF39) que ya existia pero no tenia ninguna ruta -- confirmado por busqueda exhaustiva previa. Devuelve solo diferencias activas, `select` cerrado (nunca `empresaId`).",
    "Parte de 27 pruebas nuevas en 5 archivos de esa entrega (todas verdes); suite completa 324/324 archivos, 3509/3509 pruebas; tsc solo el error preexistente conocido; lint limpio.",
    "Sin commitear/pushear -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Pendiente de push/CI de Alex.",
  ],
  "S11-10": [
    "INV",
    "Construida esta sesion (misma entrega): `GET /api/kpis/definiciones` nuevo, catalogo global de `DefinicionKpi` publicadas, mismo patron que `GET /api/consultas/catalogo`; nunca expone `curadorId` ni `reglasExclusion`.",
    "Misma validacion combinada de la entrega (27 pruebas nuevas, suite completa 324/324, 3509/3509).",
    "Sin commitear/pushear -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Pendiente de push/CI de Alex.",
  ],
  "S11-13": [
    "INV",
    "Construida esta sesion (misma entrega): `POST /api/cadenas/[id]/consultas` nuevo, alias que reutiliza el 100% de la logica de `POST /api/consultas/ejecutar` -- ahora sigue el mismo patron REST anidado bajo la cadena que S11-05...S11-08 (cierra la diferencia estructural que v12 documentaba: antes era una ruta plana con `cadenaId` en el body). La URL siempre gana sobre cualquier `cadenaId` que el body tambien traiga.",
    "Misma validacion combinada (27 pruebas nuevas; las 28 pruebas ya existentes de `consultas/ejecutar/route.test.ts` siguen verdes sin cambios).",
    "Sin commitear/pushear -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Pendiente de push/CI de Alex.",
  ],
  "S11-18": [
    "INV",
    "Construida esta sesion (misma entrega): `POST /api/research/exports` nuevo, alias sobre `POST /api/research/datasets/[version]/export` -- extrae `datasetVersion` del body y reenvia el resto (auth INVESTIGADOR, idempotencia, reintento, encolado atomico, todo reutilizado sin tocar la ruta original).",
    "Misma validacion combinada de la entrega.",
    "Sin commitear/pushear -- sin CI ni despliegue.",
    "Alta",
    "Subir a `INV`. Pendiente de push/CI de Alex.",
  ],
};

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v13 auditada (2026-12-16)

Esta v13 parte EXCLUSIVAMENTE de la v12 ya existente en el Project. La fuente se preserva byte a byte y no se reconstruye desde v11 ni desde ninguna otra version. El corte de evidencia de esta ronda es el estado del working tree de esta sesion a 2026-12-16 (incluye trabajo construido y auditado hoy, ninguno pusheado todavia a \`origin/main\`).

## Fuente y metodo

- Fuente v12: \`matriz-individual-209-casillas-2026-12-14-v12.md\`.
- SHA-256 v12 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V12_ESPERADO}\`.
- Tamano v12: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformacion reproducible: \`scripts/auditoria/generar-matriz-209-v13.mjs\`.
- Escala historica: IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.
- Correccion deliberada de calculo: el porcentaje ahora se calcula como \`puntaje / puntuables * 100\` en lugar del \`puntaje / 2\` fijo que usaban v1...v12. Es un cambio necesario, no cosmetico: hasta v12 el denominador puntuable fue siempre 200 (209 menos I4-14 y las 8 de Seccion 12), por lo que ambas formulas daban identico resultado; en esta ronda el denominador baja a 199 por primera vez (S8-04 se reclasifica a \`OR\`), y la formula fija \`/2\` dejaria de representar el porcentaje real. Para v1...v12 el resultado no cambia (200/2 = 200/200*100).
- Criterio conservador (heredado, sin cambios): codigo/pruebas acreditan como maximo \`INV\`, verificados localmente (typecheck, lint, pruebas automatizadas) -- un CI/despliegue exitoso adicional, cuando existe, se cita como refuerzo, nunca como condicion exigida para \`INV\`; \`IV\` exige validacion independiente en uso real/produccion. Un enum o modelo aislado no acredita una casilla completa.

## Alcance explicito de esta ronda

Por continuacion directa de la autorizacion de Alex ("vamos adelante con lo que quede"), esta ronda incorpora 10 casillas con cambio real de Estado:

- **I6-19** (\`P\` -> \`INV\`): UI de seguimiento construida sobre backend preexistente.
- **I3-22, I3-24, I3-25** (\`P\` -> \`INV\` cada una): 3 ramas locales auditadas y probadas compatibles entre si, sin conflicto real.
- **S8-03** (\`NI\` -> \`INV\`): primera capa de analitica separada de OLTP.
- **S8-04** (\`NI\` -> \`OR\`): fuera de alcance del MVP por decision explicita de Alex.
- **S11-09, S11-10, S11-13, S11-18** (-> \`INV\` cada una): 4 endpoints de Seccion 11 de menor riesgo.

Documentacion de respaldo de cada una, en el Project "Bigdevelopment": \`chainpulse/entrega-i6-19-ui-2026-12-16.md\`, \`chainpulse/auditoria-ramas-i3-22-i3-24-i3-25-2026-12-16.md\`, \`chainpulse/entrega-s8-03-capa-analitica-accion-prioritaria-2026-12-16.md\`, \`chainpulse/entrega-s8-04-decision-fuera-de-alcance-2026-12-16.md\`, \`chainpulse/entrega-seccion11-endpoints-alias-2026-12-16.md\`.

Explicitamente NO tocadas en esta ronda, aunque tambien se trabajaron hoy: **I6-25** (se agrego "notas", pero el literal completo exige ademas "casos negativos" sin definir y "citas anonimizadas" -- se mantiene \`P\`); **S8-05** (se construyo la sub-brecha de auditoria transversal, pero la sub-brecha de latencia sigue sin activar y la cobertura de rutas es parcial -- se mantiene \`P\`); **S9-10** (hallazgo nuevo sugiere cierre, pero pendiente de que Alex lo confirme antes de reclasificar -- se mantiene \`P\`). Ninguna otra casilla fue reevaluada.

## Transiciones v12 -> v13

| ID | v12 | v13 | Motivo resumido |
|---|---:|---:|---|
${Object.entries(cambios).map(([id, [estado, evidencia]]) => `| ${id} | — | ${estado} | ${evidencia.replaceAll("|", "\\|")} |`).join("\n")}

La columna v12 se completa mecanicamente durante la generacion. Las demas 199 filas conservan su Estado de v12 caracter por caracter (verificado mas abajo en fallo cerrado, no solo declarado).

## Matriz auditada
`;

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v12");
let cuerpo = fuente.slice(inicioMatriz);
const cuerpoOriginalV12 = cuerpo;

const estadoAnterior = new Map();
for (const line of cuerpo.split(/\r?\n/)) {
  const id = line.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
  const estado = line.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
  if (id && estado) estadoAnterior.set(id, estado);
}

// Fallo cerrado #2: ninguna transicion declarada puede ser un no-op
// (mismo estado antes y despues) -- eso indicaria un error de guion.
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v12`);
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

let v13 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v13 = v13.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

v13 += `
---

## Verificacion de cambios respecto a v12

**Cambios de clasificacion: 10** (I3-22, I3-24, I3-25, I6-19, S8-03, S8-04, S11-09, S11-10, S11-13, S11-18). Ninguna otra de las 209 filas cambio de Estado en esta ronda; las 199 restantes son identicas caracter por caracter a v12 (verificado abajo en fallo cerrado, no solo declarado aqui). Los 10 cambios estan respaldados por codigo y pruebas construidos o auditados en esta misma sesion (verificacion local: typecheck, lint, pruebas automatizadas), evaluados bajo el mismo criterio conservador que ya regia en v1...v12 (maximo \`INV\` sin validacion independiente en uso real), salvo S8-04, que se mueve a \`OR\` por decision explicita de Alex, no por evidencia de codigo.

**Cambios de formato: el formato de las 209 filas NO cambio** (mismas 9 columnas, mismo orden, misma estructura de tabla que v12). Lo que se agrego frente a v12 son dos secciones documentales nuevas -- "Alcance explicito de esta ronda" y la tabla de "Transiciones v12 -> v13" -- y este cierre de verificacion; ninguna fila individual cambio de forma, solo de contenido en las 10 declaradas. El calculo de porcentaje se generalizo de \`puntaje/2\` a \`puntaje/puntuables*100\` (ver nota en "Fuente y metodo"); no afecta ningun resultado publicado antes de esta ronda.

*209 casillas evaluadas individualmente, 10 con cambio de Estado en esta ronda. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decision sigue siendo de Alex. Preparado en una rama dedicada, sin commit hasta revision (bloqueo estandar de Prisma Client desactualizado).*
`;

const extraer = (texto, finalCorte) => {
  const desde = texto.indexOf("## Incremento 2");
  const hasta = finalCorte != null ? finalCorte : texto.length;
  const filas = [];
  const lineas = [];
  for (const linea of texto.slice(desde, hasta).split(/\r?\n/)) {
    lineas.push(linea);
    const id = linea.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
    const estado = linea.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
    if (id && estado) filas.push({ id, estado, linea });
  }
  return { filas, lineas };
};

const { filas: filas12 } = extraer(fuente);
const corteV13 = v13.indexOf("\n---\n\n## Verificacion de cambios respecto a v12");
const { filas: filas13 } = extraer(v13, corteV13 < 0 ? undefined : corteV13);

const ids12 = new Set(filas12.map((f) => f.id));
const ids13 = new Set(filas13.map((f) => f.id));

if (filas12.length !== 209 || ids12.size !== 209) {
  throw new Error(`Integridad invalida en v12: filas=${filas12.length}, ids=${ids12.size}`);
}
if (filas13.length !== 209 || ids13.size !== 209) {
  throw new Error(`Integridad invalida en v13: filas=${filas13.length}, ids=${ids13.size}`);
}

// Fallo cerrado #3: el CONJUNTO de 209 IDs debe ser EXACTAMENTE igual
// entre v12 y v13 -- ningun ID agregado, eliminado ni renombrado.
const soloEnV12 = [...ids12].filter((id) => !ids13.has(id));
const soloEnV13 = [...ids13].filter((id) => !ids12.has(id));
if (soloEnV12.length > 0 || soloEnV13.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v12 y v13. Solo en v12: ${JSON.stringify(soloEnV12)}. Solo en v13: ${JSON.stringify(soloEnV13)}`);
}

// Fallo cerrado #4: cualquier ID cuyo Estado difiera entre v12 y v13
// debe ser EXACTAMENTE el conjunto declarado en "cambios" -- ni uno
// menos, ni uno de mas, ni una transicion distinta de las 10.
const estadoPorId12 = new Map(filas12.map((f) => [f.id, f.estado]));
const estadoPorId13 = new Map(filas13.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids12].filter((id) => estadoPorId12.get(id) !== estadoPorId13.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #5: las 199 filas NO declaradas en "cambios" deben ser
// IDENTICAS caracter por caracter entre v12 y v13 -- no solo "mismo
// Estado", sino la linea Markdown completa (evidencia, validacion,
// limitacion, confianza, recomendacion incluidas).
const lineaPorId12 = new Map(filas12.map((f) => [f.id, f.linea]));
const lineaPorId13 = new Map(filas13.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids12) {
  if (id in cambios) continue;
  const l12 = lineaPorId12.get(id);
  const l13 = lineaPorId13.get(id);
  if (l12 !== l13) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas en "cambios" difieren caracter por caracter entre v12 y v13: ${JSON.stringify(diferenciasInesperadas)}`);
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  const porcentaje = puntuables.length > 0 ? (puntaje / puntuables.length) * 100 : 0;
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number(porcentaje.toFixed(3)) };
};

const m12 = medir(filas12);
const m13 = medir(filas13);
if (m12.puntuables !== 200 || m12.puntaje !== 120.3 || m12.porcentaje !== 60.15) {
  throw new Error(`No se reprodujo v12: ${JSON.stringify(m12)}`);
}

await mkdir(dirname(destinoV13), { recursive: true });
await writeFile(destinoV13, v13, "utf8");
const hash13 = createHash("sha256").update(Buffer.from(v13, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v13 -- 2026-12-16

## Resultado

- v12: ${filas12.length} filas, ${ids12.size} IDs unicos, ${m12.puntuables} puntuables, ${m12.puntaje.toFixed(2)}/200 = ${m12.porcentaje.toFixed(3)} %.
- v13: ${filas13.length} filas, ${ids13.size} IDs unicos, ${m13.puntuables} puntuables, ${m13.puntaje.toFixed(2)}/${m13.puntuables} = ${m13.porcentaje.toFixed(3)} %.
- Cambios de Estado: ${Object.keys(cambios).length} (${Object.keys(cambios).join(", ")}); filas sin cambio de Estado: ${209 - Object.keys(cambios).length}.
- Distribucion v12: ${JSON.stringify(m12.distribucion)}.
- Distribucion v13: ${JSON.stringify(m13.distribucion)}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v12 (fuente, fijado y verificado antes de generar): \`${SHA256_V12_ESPERADO}\`.
- SHA-256 v13: \`${hash13}\`.
- Conjunto de 209 IDs: identico entre v12 y v13 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v12 y v13: exactamente los 10 declarados -- ninguno mas, ninguno menos.
- Las 199 filas no declaradas en "cambios" son identicas caracter por caracter entre v12 y v13 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador en v13: \`I4-14\`, \`S8-04\` (nueva esta ronda) y \`S12-01\`...\`S12-08\` -- 10 en total, frente a 9 en v12.
- Ninguna de las 10 transiciones fue pusheada a \`origin/main\` ni corrio CI/despliegue -- todas estan respaldadas unicamente por verificacion local (typecheck, lint, pruebas automatizadas), salvo S8-04 que es una decision de producto sin codigo.

## Reproduccion

Ejecutar el generador con la v12 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-14-v12.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v12 no es exactamente \`${SHA256_V12_ESPERADO}\`; no encuentra 209 IDs unicos en v12 o en v13; el conjunto de IDs difiere entre v12 y v13; alguna de las 199 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente las 10 declaradas; alguna transicion declarada no cambia realmente el Estado; o si v12 no reproduce 120,30/200 = 60,15 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v12: m12, v13: m13, cambios: Object.keys(cambios).length, sha256V12: sha256V12Real, sha256V13: hash13 }, null, 2));
