import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV18Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV18Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v18.mjs <v17-origen> <v18-destino> <reporte>");
}

const SHA256_V17_ESPERADO = "35ea2f8f50bbaad02ea76b6a457710fd19809bf13bd5e726f82601866b771e56";

const origen = resolve(origenArg);
const destinoV18 = resolve(destinoV18Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v17 ya existente en el
// repo, byte a byte.
const sha256V17Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V17Real !== SHA256_V17_ESPERADO) {
  throw new Error(`SHA-256 de v17 no coincide: esperado ${SHA256_V17_ESPERADO}, obtenido ${sha256V17Real}`);
}

const cambios = {
  "S12-07": [
    "P",
    "`AccionDecisionKpi` (Incremento 4 PR3, `prisma/schema.prisma` líneas 1937+) es un mecanismo real y completo de acción+seguimiento: API `POST /api/kpis/acciones` (crea, derivando `cadenaId`/`ruleVersionOrigen`/`prioridadOrigen` siempre en servidor, nunca del body), `GET` (historial por origen), `PATCH /api/kpis/acciones/[id]` (transición de estado con validación de transición, inmutabilidad tras finalizar y detección de modificación concurrente); UI compartida `AccionesDecisionKpi.tsx` en las 3 páginas de detalle de KPI con acción habilitada (OTIF, Fill Rate, Cobertura), reemplazando un aviso previo de \"próxima versión\". Limitado a 2 orígenes por diseño (`ObservacionKpi`, `ImportacionCsv` -- ver `validarOrigenUnico()`): no cubre `HallazgoExpres` (evaluación exprés pública V2) ni el hallazgo efímero del motor de comparación de cadenas (`engine/queries/accionPrioritaria.ts`, solo referenciado en `AccionPrioritariaAgregada.hallazgoId`, sin acción de seguimiento propia).",
    "Lectura completa de `src/infra/kpis/acciones/servicio.ts`, `validacion.ts`, `tipos.ts`, `derivarOrigenActual.ts`, de las 2 rutas API (con sus `__tests__`) y de `AccionesDecisionKpi.tsx`; grep dirigido de `hallazgoId`/`HallazgoExpres`/`AccionPrioritariaAgregada` para confirmar los orígenes NO cubiertos.",
    "No cubre todo \"hallazgo\" del producto -- solo los 2 orígenes de KPI ya mencionados. `HallazgoExpres` y el hallazgo de comparación de cadenas no tienen mecanismo de acción/seguimiento propio.",
    "Alta",
    "Mantener `[ ]` (parcial, no completo). Extender el mismo patrón (`AccionDecisionKpi` + un tercer tipo de origen) a `HallazgoExpres` o al hallazgo de comparación de cadenas es trabajo de seguimiento si Alex quiere subir esto a `INV`.",
  ],
};

const correccionesEvidencia = {};

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v17");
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
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v17`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada en "cambios" para ${id}: ${anterior} -> ${nuevo}`);
}

for (const [id, nuevaTupla] of Object.entries(correccionesEvidencia)) {
  const lineaVieja = lineaAnteriorPorId.get(id);
  if (!lineaVieja) throw new Error(`No se encontro la fila ${id} en v17 (correccionesEvidencia)`);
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

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v18 auditada (2026-12-17)

Esta v18 parte EXCLUSIVAMENTE de la v17 ya existente en el repo. La fuente se preserva byte a byte salvo por 1 fila. A diferencia de v16/v17 (solo evidencia), esta ronda SÍ cambia 1 Estado: **S12-07** (\`IND\` → \`P\`) -- ver \`chainpulse/hallazgo-s12-07-accion-seguimiento-matriz-v18-2026-12-17.md\`. S12-07 es una fila de la Sección 12 ("Definición de terminado"), fuera del denominador de 199 puntuables -- este cambio no altera el puntaje histórico (130,60/199 = 65,628 %).

## Fuente y método

- Fuente v17: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v17.md\`.
- SHA-256 v17 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V17_ESPERADO}\`.
- Tamaño v17: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v18.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.

## El cambio de esta ronda

- **S12-07** (\`IND\` → \`P\`): "Puede convertir el hallazgo en acción y seguimiento" (\`MVP-DEFINITIVO.md\` Sección 12). La ronda anterior no encontró el mecanismo (búsqueda no exhaustiva, IND). Esta ronda localiza \`AccionDecisionKpi\` (Incremento 4 PR3): acción+seguimiento real y probado (API completa con transición de estado, UI compartida en 3 páginas de KPI), pero limitado por diseño a 2 orígenes (\`ObservacionKpi\`, \`ImportacionCsv\`) -- no cubre \`HallazgoExpres\` ni el hallazgo del motor de comparación de cadenas. Confirmado-parcial, no indeterminado: por eso \`P\`, no \`IND\` ni \`INV\`.

## Matriz auditada
`;

let v18 = encabezado + cuerpo;

v18 += `
---

## Verificacion de cambios respecto a v17

**Cambios de clasificación (Estado): 1** (S12-07: \`IND\` → \`P\`). Fuera del denominador de 199 puntuables (fila de Sección 12) -- el puntaje histórico no cambia.

**Correcciones de evidencia (mismo Estado, texto corregido): 0.** Las 208 filas restantes son idénticas carácter por carácter a v17 (verificado abajo en fallo cerrado).

*209 casillas evaluadas individualmente. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decisión sigue siendo de Alex. Preparado en una rama dedicada, sin commit hasta revisión (bloqueo estándar de Prisma Client desactualizado).*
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

const { filas: filas17 } = extraer(fuente);
const corteV18 = v18.indexOf("\n---\n\n## Verificacion de cambios respecto a v17");
const { filas: filas18 } = extraer(v18, corteV18 < 0 ? undefined : corteV18);

const ids17 = new Set(filas17.map((f) => f.id));
const ids18 = new Set(filas18.map((f) => f.id));

if (filas17.length !== 209 || ids17.size !== 209) {
  throw new Error(`Integridad invalida en v17: filas=${filas17.length}, ids=${ids17.size}`);
}
if (filas18.length !== 209 || ids18.size !== 209) {
  throw new Error(`Integridad invalida en v18: filas=${filas18.length}, ids=${ids18.size}`);
}

const soloEnV17 = [...ids17].filter((id) => !ids18.has(id));
const soloEnV18 = [...ids18].filter((id) => !ids17.has(id));
if (soloEnV17.length > 0 || soloEnV18.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v17 y v18. Solo en v17: ${JSON.stringify(soloEnV17)}. Solo en v18: ${JSON.stringify(soloEnV18)}`);
}

const estadoPorId17 = new Map(filas17.map((f) => [f.id, f.estado]));
const estadoPorId18 = new Map(filas18.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids17].filter((id) => estadoPorId17.get(id) !== estadoPorId18.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones de Estado reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

for (const id of Object.keys(correccionesEvidencia)) {
  if (estadoPorId17.get(id) !== estadoPorId18.get(id)) {
    throw new Error(`Correccion de evidencia para ${id} cambio el Estado (${estadoPorId17.get(id)} -> ${estadoPorId18.get(id)}), no deberia`);
  }
}

const lineaPorId17 = new Map(filas17.map((f) => [f.id, f.linea]));
const lineaPorId18 = new Map(filas18.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids17) {
  if (id in cambios || id in correccionesEvidencia) continue;
  const l17 = lineaPorId17.get(id);
  const l18 = lineaPorId18.get(id);
  if (l17 !== l18) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas difieren caracter por caracter entre v17 y v18: ${JSON.stringify(diferenciasInesperadas)}`);
}

for (const id of Object.keys(cambios)) {
  const l17 = lineaPorId17.get(id);
  const l18 = lineaPorId18.get(id);
  if (l17 === l18) {
    throw new Error(`El cambio declarado para ${id} no produjo ningun cambio de texto en la fila`);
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

const m17 = medir(filas17);
const m18 = medir(filas18);
if (m17.puntuables !== 199 || m17.puntaje !== 130.6 || Math.abs(m17.porcentaje - 65.628) > 0.01) {
  throw new Error(`No se reprodujo v17: ${JSON.stringify(m17)}`);
}
if (m18.puntaje !== m17.puntaje || m18.porcentaje !== m17.porcentaje) {
  throw new Error(`El puntaje cambio inesperadamente: v17=${JSON.stringify(m17)}, v18=${JSON.stringify(m18)}`);
}

if (estadoPorId17.get("S12-07") !== "IND" || estadoPorId18.get("S12-07") !== "P") {
  throw new Error(`S12-07 no transiciono IND->P como se esperaba: v17=${estadoPorId17.get("S12-07")}, v18=${estadoPorId18.get("S12-07")}`);
}

await mkdir(dirname(destinoV18), { recursive: true });
await writeFile(destinoV18, v18, "utf8");
const hash18 = createHash("sha256").update(Buffer.from(v18, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v18 -- 2026-12-17

## Resultado

- v17: ${filas17.length} filas, ${ids17.size} IDs únicos, ${m17.puntuables} puntuables, ${m17.puntaje.toFixed(2)}/${m17.puntuables} = ${m17.porcentaje.toFixed(3)} %.
- v18: ${filas18.length} filas, ${ids18.size} IDs únicos, ${m18.puntuables} puntuables, ${m18.puntaje.toFixed(2)}/${m18.puntuables} = ${m18.porcentaje.toFixed(3)} %.
- Cambios de Estado: 1 (S12-07: IND -> P, fuera del denominador puntuable). Correcciones de evidencia: 0. Filas sin ningún cambio: ${209 - Object.keys(cambios).length - Object.keys(correccionesEvidencia).length}.
- Distribución v17 (puntuable): ${JSON.stringify(m17.distribucion)}.
- Distribución v18 (puntuable): ${JSON.stringify(m18.distribucion)} (idéntica a v17 -- S12-07 no es puntuable).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v17 (fuente, fijado y verificado antes de generar): \`${SHA256_V17_ESPERADO}\`.
- SHA-256 v18: \`${hash18}\`.
- Conjunto de 209 IDs: idéntico entre v17 y v18.
- IDs con Estado distinto entre v17 y v18: exactamente 1 (S12-07).
- S12-07 transicionó IND -> P (verificado explícitamente).
- Las 208 filas restantes son idénticas carácter por carácter entre v17 y v18.
- La fila de S12-07 SÍ difiere carácter por carácter.
- El puntaje y el porcentaje de las 199 filas puntuables NO cambiaron respecto a v17 (S12-07 está fuera del denominador).

## Reproducción

Ejecutar el generador con la v17 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v17.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v17 no es exactamente \`${SHA256_V17_ESPERADO}\`; la transición declarada en "cambios" no cambia realmente el Estado; no encuentra 209 IDs únicos en v17 o en v18; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; la fila de S12-07 NO difiere carácter por carácter; S12-07 no transiciona exactamente IND->P; el puntaje o el porcentaje de las 199 filas puntuables cambian; o si v17 no reproduce 130,60/199 = 65,628 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v17: m17, v18: m18, cambiosEstado: Object.keys(cambios).length, correccionesEvidencia: Object.keys(correccionesEvidencia).length, sha256V17: sha256V17Real, sha256V18: hash18 }, null, 2));
