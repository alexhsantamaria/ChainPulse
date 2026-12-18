import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV19Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV19Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v19.mjs <v18-origen> <v19-destino> <reporte>");
}

const SHA256_V18_ESPERADO = "ff7ae8f14f463d64f99a70546ccf4fff356edc0985e7160a844defb36628556e";

const origen = resolve(origenArg);
const destinoV19 = resolve(destinoV19Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

const sha256V18Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V18Real !== SHA256_V18_ESPERADO) {
  throw new Error(`SHA-256 de v18 no coincide: esperado ${SHA256_V18_ESPERADO}, obtenido ${sha256V18Real}`);
}

const cambios = {
  "S12-02": [
    "INV",
    "`ResultadoForm.tsx` (detalle desbloqueado, RF12/decision de producto ya confirmada) muestra, por cada hallazgo, las 4 piezas: \"Estado de la evidencia\" (`etiquetaEstadoEvidencia(hallazgo.evidenceState)`, traducido), \"Cobertura\" (`confidenceCoverage` en %), \"Falta comprobar\" (`hallazgo.missingEvidence.join(\" · \")`, mismo texto del criterio) y \"Siguiente verificación\" (`hallazgo.nextCheck`). No son datos crudos: cada campo tiene etiqueta en español y, el estado de evidencia, traducción propia.",
    "Lectura completa de `ResultadoForm.tsx` líneas 95-124 y de `etiquetaEstadoEvidencia()` en `src/lib/evaluacionExpres/etiquetas.ts`.",
    "El detalle completo (incluida esta sección) solo se ve tras desbloquear con email -- gate ya confirmado como decisión de producto (RF12, \"resultado preliminar sin email\"), no una limitación nueva de esta fila.",
    "Alta",
    "Marcar `[x]` -- la UI comunica con claridad qué se declaró y qué falta comprobar.",
  ],
};

const correccionesEvidencia = {
  "S12-04": [
    "Invitación confirmada (I3-17). El motor de comparación SÍ tiene ahora un endpoint expuesto: `GET /api/cadenas/[id]/comparacion` (S11-09, subido a `INV` en v13, 2026-12-16 -- 27 pruebas, confirmado). Pero grep dirigido sobre todo `src/app` confirma CERO archivos `.tsx` que consuman esa ruta: el endpoint existe, ninguna página lo invoca todavía. \"Observar diferencias\" sigue sin ser posible para un usuario real sin llamar la API directamente.",
    "Grep de la ruta `cadenas/.../comparacion` contra todo `src/app/**/*.tsx`, además del propio `route.ts` (que no cita ningún consumidor de UI en su comentario de cabecera).",
    "La mitad del criterio (invitar) está completa; la otra mitad (observar diferencias) tiene el dato disponible por API pero ninguna pantalla que lo muestre.",
    "Alta",
    "Mantener `[ ]` (parcial -- falta construir una pantalla que consuma `GET /api/cadenas/[id]/comparacion`, no el endpoint en sí).",
  ],
};

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v18");
let cuerpo = fuente.slice(inicioMatriz);

const parsearFila = (linea) => {
  const partes = linea.split("|").slice(1, -1).map((s) => s.trim());
  return partes;
};

const estadoAnterior = new Map();
const lineaAnteriorPorId = new Map();
for (const line of cuerpo.split(/\r?\n/)) {
  const id = line.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
  const estado = line.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
  if (id && estado) {
    estadoAnterior.set(id, estado);
    lineaAnteriorPorId.set(id, line);
  }
}

for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v18`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada en "cambios" para ${id}: ${anterior} -> ${nuevo}`);
}

for (const [id, nuevaTupla] of Object.entries(correccionesEvidencia)) {
  const lineaVieja = lineaAnteriorPorId.get(id);
  if (!lineaVieja) throw new Error(`No se encontro la fila ${id} en v18 (correccionesEvidencia)`);
  const columnasViejas = parsearFila(lineaVieja);
  const [evidenciaVieja, validacionVieja, limitacionVieja, confianzaVieja, recomendacionVieja] = columnasViejas.slice(4, 9);
  const [evidenciaNueva, validacionNueva, limitacionNueva, confianzaNueva, recomendacionNueva] = nuevaTupla;
  const cambioAlgo =
    evidenciaNueva !== evidenciaVieja ||
    validacionNueva !== validacionVieja ||
    limitacionNueva !== limitacionVieja ||
    confianzaNueva !== confianzaVieja ||
    recomendacionNueva !== recomendacionVieja;
  if (!cambioAlgo) {
    throw new Error(`Correccion de evidencia vacia declarada para ${id}: ninguna de las 5 columnas cambio`);
  }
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

for (const [id, [evidencia, validacion, limitacion, confianza, recomendacion]] of Object.entries(correccionesEvidencia)) {
  const re = new RegExp(`^\\|\\s*${id.replace("-", "\\-")}\\s*\\|.*$`, "m");
  const linea = cuerpo.match(re)?.[0];
  if (!linea) throw new Error(`No se pudo localizar la linea ${id}`);
  const estadoMatch = /\|\s*(IV|INV|P|IND|NI|OR)\s*\|/.exec(linea);
  if (!estadoMatch) throw new Error(`No se pudo localizar el Estado ${id}`);
  const estadoActual = estadoMatch[1];
  const prefijo = linea.slice(0, estadoMatch.index);
  const nuevaLinea = `${prefijo}| ${estadoActual} | ${evidencia} | ${validacion} | ${limitacion} | ${confianza} | ${recomendacion} |`;
  cuerpo = cuerpo.replace(linea, nuevaLinea);
}

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v19 auditada (2026-12-17)

Esta v19 parte EXCLUSIVAMENTE de la v18 ya existente en el repo. La fuente se preserva byte a byte salvo por 2 filas, ambas de Sección 12 (fuera del denominador de 199 puntuables -- este puntaje no cambia). Ver \`chainpulse/hallazgo-s12-02-s12-04-matriz-v19-2026-12-17.md\`.

## Fuente y método

- Fuente v18: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v18.md\`.
- SHA-256 v18 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V18_ESPERADO}\`.
- Tamaño v18: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v19.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.

## Los cambios de esta ronda

- **S12-02** (\`P\` → \`INV\`): "Puede comprender qué se declaró y qué falta comprobar" -- \`ResultadoForm.tsx\` (detalle desbloqueado) ya muestra con claridad estado de evidencia, cobertura, qué falta comprobar y siguiente verificación, cada uno con etiqueta en español.
- **S12-04** (corrección de evidencia, se mantiene \`P\`): "Puede invitar a otro participante y observar diferencias" -- el endpoint de comparación (S11-09) ya existe y está probado, pero ningún punto de la UI lo consume todavía. Sigue parcial, ahora por la razón correcta.

## Matriz auditada
`;

let v19 = encabezado + cuerpo;

v19 += `
---

## Verificacion de cambios respecto a v18

**Cambios de clasificación (Estado): 1** (S12-02: \`P\` → \`INV\`). Fuera del denominador de 199 puntuables (fila de Sección 12) -- el puntaje histórico no cambia.

**Correcciones de evidencia (mismo Estado, texto corregido): 1** (S12-04, se mantiene \`P\`). Las 207 filas restantes son idénticas carácter por carácter a v18 (verificado abajo en fallo cerrado).

*209 casillas evaluadas individualmente. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decisión sigue siendo de Alex (incluido el \`[x]\` que la recomendación de S12-02 sugiere). Preparado en una rama dedicada, sin commit hasta revisión (bloqueo estándar de Prisma Client desactualizado).*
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

const { filas: filas18 } = extraer(fuente);
const corteV19 = v19.indexOf("\n---\n\n## Verificacion de cambios respecto a v18");
const { filas: filas19 } = extraer(v19, corteV19 < 0 ? undefined : corteV19);

const ids18 = new Set(filas18.map((f) => f.id));
const ids19 = new Set(filas19.map((f) => f.id));

if (filas18.length !== 209 || ids18.size !== 209) {
  throw new Error(`Integridad invalida en v18: filas=${filas18.length}, ids=${ids18.size}`);
}
if (filas19.length !== 209 || ids19.size !== 209) {
  throw new Error(`Integridad invalida en v19: filas=${filas19.length}, ids=${ids19.size}`);
}

const soloEnV18 = [...ids18].filter((id) => !ids19.has(id));
const soloEnV19 = [...ids19].filter((id) => !ids18.has(id));
if (soloEnV18.length > 0 || soloEnV19.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v18 y v19. Solo en v18: ${JSON.stringify(soloEnV18)}. Solo en v19: ${JSON.stringify(soloEnV19)}`);
}

const estadoPorId18 = new Map(filas18.map((f) => [f.id, f.estado]));
const estadoPorId19 = new Map(filas19.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids18].filter((id) => estadoPorId18.get(id) !== estadoPorId19.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones de Estado reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

for (const id of Object.keys(correccionesEvidencia)) {
  if (estadoPorId18.get(id) !== estadoPorId19.get(id)) {
    throw new Error(`Correccion de evidencia para ${id} cambio el Estado (${estadoPorId18.get(id)} -> ${estadoPorId19.get(id)}), no deberia`);
  }
}

const lineaPorId18 = new Map(filas18.map((f) => [f.id, f.linea]));
const lineaPorId19 = new Map(filas19.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids18) {
  if (id in cambios || id in correccionesEvidencia) continue;
  const l18 = lineaPorId18.get(id);
  const l19 = lineaPorId19.get(id);
  if (l18 !== l19) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas difieren caracter por caracter entre v18 y v19: ${JSON.stringify(diferenciasInesperadas)}`);
}

for (const id of Object.keys(cambios)) {
  const l18 = lineaPorId18.get(id);
  const l19 = lineaPorId19.get(id);
  if (l18 === l19) {
    throw new Error(`El cambio declarado para ${id} no produjo ningun cambio de texto en la fila`);
  }
}

for (const id of Object.keys(correccionesEvidencia)) {
  const l18 = lineaPorId18.get(id);
  const l19 = lineaPorId19.get(id);
  if (l18 === l19) {
    throw new Error(`La correccion de evidencia para ${id} no produjo ningun cambio de texto en la fila`);
  }
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  const porcentaje = puntuables.length > 0 ? (puntaje / puntuables.length) * 100 : 0;
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number(porcentaje.toFixed(3)) };
};

const m18 = medir(filas18);
const m19 = medir(filas19);
if (m18.puntuables !== 199 || m18.puntaje !== 130.6 || Math.abs(m18.porcentaje - 65.628) > 0.01) {
  throw new Error(`No se reprodujo v18: ${JSON.stringify(m18)}`);
}
if (m19.puntaje !== m18.puntaje || m19.porcentaje !== m18.porcentaje) {
  throw new Error(`El puntaje cambio inesperadamente: v18=${JSON.stringify(m18)}, v19=${JSON.stringify(m19)}`);
}

if (estadoPorId18.get("S12-02") !== "P" || estadoPorId19.get("S12-02") !== "INV") {
  throw new Error(`S12-02 no transiciono P->INV como se esperaba: v18=${estadoPorId18.get("S12-02")}, v19=${estadoPorId19.get("S12-02")}`);
}
if (estadoPorId18.get("S12-04") !== estadoPorId19.get("S12-04")) {
  throw new Error(`S12-04 no debia cambiar de Estado: v18=${estadoPorId18.get("S12-04")}, v19=${estadoPorId19.get("S12-04")}`);
}

await mkdir(dirname(destinoV19), { recursive: true });
await writeFile(destinoV19, v19, "utf8");
const hash19 = createHash("sha256").update(Buffer.from(v19, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v19 -- 2026-12-17

## Resultado

- v18: ${filas18.length} filas, ${ids18.size} IDs únicos, ${m18.puntuables} puntuables, ${m18.puntaje.toFixed(2)}/${m18.puntuables} = ${m18.porcentaje.toFixed(3)} %.
- v19: ${filas19.length} filas, ${ids19.size} IDs únicos, ${m19.puntuables} puntuables, ${m19.puntaje.toFixed(2)}/${m19.puntuables} = ${m19.porcentaje.toFixed(3)} %.
- Cambios de Estado: 1 (S12-02: P -> INV, fuera del denominador puntuable). Correcciones de evidencia: 1 (S12-04, mismo Estado). Filas sin ningún cambio: ${209 - Object.keys(cambios).length - Object.keys(correccionesEvidencia).length}.
- Distribución v18 (puntuable): ${JSON.stringify(m18.distribucion)}.
- Distribución v19 (puntuable): ${JSON.stringify(m19.distribucion)} (idéntica a v18 -- ninguna de las 2 filas cambiadas es puntuable).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v18 (fuente, fijado y verificado antes de generar): \`${SHA256_V18_ESPERADO}\`.
- SHA-256 v19: \`${hash19}\`.
- Conjunto de 209 IDs: idéntico entre v18 y v19.
- IDs con Estado distinto entre v18 y v19: exactamente 1 (S12-02).
- S12-02 transicionó P -> INV (verificado explícitamente). S12-04 mantuvo su Estado (verificado explícitamente).
- Las 207 filas restantes son idénticas carácter por carácter entre v18 y v19.
- Las filas de S12-02 y S12-04 SÍ difieren carácter por carácter.
- El puntaje y el porcentaje de las 199 filas puntuables NO cambiaron respecto a v18 (ambas filas están fuera del denominador).

## Reproducción

Ejecutar el generador con la v18 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v18.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v18 no es exactamente \`${SHA256_V18_ESPERADO}\`; la transición declarada para S12-02 no cambia realmente el Estado; la corrección de evidencia de S12-04 no cambia ninguna de sus 5 columnas o sí cambia su Estado; no encuentra 209 IDs únicos en v18 o en v19; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; S12-02 no transiciona exactamente P->INV; S12-04 cambia de Estado; el puntaje o el porcentaje de las 199 filas puntuables cambian; o si v18 no reproduce 130,60/199 = 65,628 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v18: m18, v19: m19, cambiosEstado: Object.keys(cambios).length, correccionesEvidencia: Object.keys(correccionesEvidencia).length, sha256V18: sha256V18Real, sha256V19: hash19 }, null, 2));
