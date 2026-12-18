import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV16Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV16Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v16.mjs <v15-origen> <v16-destino> <reporte>");
}

const SHA256_V15_ESPERADO = "48d85be90d2d233aa061e21f8ad9a4b5998e2ebb3c5eaf725b8cc9b1c00a55ac";

const origen = resolve(origenArg);
const destinoV16 = resolve(destinoV16Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v15 ya existente en el
// repo, byte a byte.
const sha256V15Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V15Real !== SHA256_V15_ESPERADO) {
  throw new Error(`SHA-256 de v15 no coincide: esperado ${SHA256_V15_ESPERADO}, obtenido ${sha256V15Real}`);
}

// Alcance de esta ronda (2026-12-17, continuacion de v15). Esta v16 cierra
// el ultimo pendiente de la familia de hallazgos I2-05/RF24-PR-D/I4-16-I4-17
// (ver chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md):
// la EVIDENCIA de I4-16/I4-17 era generica/no especifica (y para I4-17,
// literalmente falsa cuando se escribio -- job.ts no persistia advertencias
// todavia). El ESTADO de ambas (INV) siempre fue correcto -- lo que estaba
// mal era la justificacion, no la conclusion.
//
// v13/v14/v15 no podian corregir esto: su propio Fallo cerrado #2 prohibe
// CUALQUIER transicion sin efecto (mismo Estado antes y despues), como
// salvaguarda contra un error de guion que declare un cambio que no cambia
// nada. Esa salvaguarda sigue siendo correcta para el campo "cambios" --
// nunca se debilita aqui. En su lugar, v16 agrega una categoria DISTINTA y
// explicita, "correccionesEvidencia": declara que el ESTADO se mantiene a
// proposito, pero exige -- con su propio fallo cerrado -- que al menos una
// de las otras 5 columnas (Evidencia/Validacion/Limitacion/Confianza/
// Recomendacion) cambie de verdad. Una entrada que no cambiara ningun texto
// seria un error de guion igual de real, solo que de un tipo distinto, y se
// rechaza igual de fuerte.
const cambios = {};

const correccionesEvidencia = {
  "I4-16": [
    "Se verificó línea por línea en `src/app/dashboard/kpis/_compartido/DetalleObservacionKpi.tsx` (componente compartido por los 10 KPI, incluido OTIF): `formula` se renderiza en la línea 314 (`{observacion.definicionKpi.formula}`), `periodoInicio`/`periodoFin` en las líneas 266-267 y se formatean en la línea 308, `numerador` en la línea 367 y `denominador` en la línea 371 -- los cuatro son columnas `Float?` REALMENTE PERSISTIDAS en `ObservacionKpi` (`prisma/schema.prisma`, líneas 1572-1573), no valores de previsualización transitorios. `otif/page.tsx` y `fill-rate/page.tsx` enlazan a `/dashboard/kpis/{otif|fill-rate}/observaciones/[id]`, que renderiza este mismo componente.",
    "Lectura directa y línea por línea del componente compartido y del schema, confirmando que los 4 campos del literal son columnas persistidas (no derivadas en memoria) y que se muestran en la UI real, no solo en una prueba.",
    "La validación es de lectura de código, no de observación de uso productivo (nadie confirmó haber mirado esta pantalla con datos reales de un cliente).",
    "Alta",
    "Mantener `INV` (sin cambio de Estado -- la conclusión de v13 ya era correcta). Esta corrección reemplaza evidencia genérica (\"contrato compartido de visualización\") por la cita archivo+línea concreta que el método de esta matriz exige en el resto de las filas. Ver `chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md`.",
  ],
  "I4-17": [
    "Las dos mitades del literal, verificadas por separado: (1) \"estado por fila\" -- ya estaba resuelto antes de esta sesión: `importaciones/[id]/page.tsx` renderiza el `estado` de cada `ObservacionCobertura` (enum `EstadoObservacionCobertura`) con badge+motivo. (2) \"advertencia y cobertura\" agregada -- CERRADO el 2026-12-17 en esta sesión (ver `chainpulse/entrega-i4-17-advertencias-cobertura-2026-12-17.md`): columna nueva `ImportacionCsv.advertencias Json?`, persistida en ambos caminos de finalización del job (`src/infra/kpis/cobertura/job.ts`, líneas 315 y 361) vía `src/infra/kpis/cobertura/importar.ts` (línea 317 declara el campo, línea 472 lo persiste), expuesta en `GET /api/kpis/cobertura/importaciones/[id]/route.ts` y renderizada en `src/app/dashboard/kpis/cobertura/importaciones/[id]/page.tsx` (línea 447).",
    "6 tests nuevos (job.ts/importar.ts/route.ts/page.ts) + suite completa 335/335 archivos, 3637/3637 tests tras el cierre del 2026-12-17; typecheck: solo el bloqueo estándar de Prisma Client desactualizado.",
    "La evidencia de v13 (\"el contrato común representa... advertencias\") era literalmente FALSA cuando se escribió: `job.ts` calculaba `preparacion.advertencias` pero las descartaba en ambos caminos de finalización hasta el fix del 2026-12-17 (confirmado con `grep` antes de tocar el código). El Estado `INV` de v13 era, pese a eso, la conclusión correcta por casualidad -- la UI ya mostraba el estado por fila (la otra mitad del literal), que sí bastaba para sostener `INV` incluso antes del fix de advertencias agregadas.",
    "Alta",
    "Mantener `INV` (sin cambio de Estado). Esta corrección reemplaza una evidencia que era falsa en parte por una verificada línea por línea, incluyendo la fecha exacta del cierre de la mitad que faltaba. Ver `chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md` y `chainpulse/entrega-i4-17-advertencias-cobertura-2026-12-17.md`.",
  ],
};

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v15");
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

// Fallo cerrado #2: ninguna transicion declarada en "cambios" puede ser un
// no-op (mismo Estado antes y despues) -- sin debilitar esta salvaguarda.
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v15`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada en "cambios" para ${id}: ${anterior} -> ${nuevo}`);
}

// Fallo cerrado #2b (nuevo en v16): toda correccion de evidencia DEBE
// mantener el Estado sin cambio Y debe cambiar realmente al menos una de
// las 5 columnas no-Estado.
for (const [id, nuevaTupla] of Object.entries(correccionesEvidencia)) {
  const lineaVieja = lineaAnteriorPorId.get(id);
  if (!lineaVieja) throw new Error(`No se encontro la fila ${id} en v15 (correccionesEvidencia)`);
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

// Aplica "cambios" (cambia Estado + las 5 columnas restantes).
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

// Aplica "correccionesEvidencia" (Estado se repite tal cual).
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

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v16 auditada (2026-12-17)

Esta v16 parte EXCLUSIVAMENTE de la v15 ya existente en el repo. La fuente se preserva byte a byte. A diferencia de v11 a v15 (que declaraban cambios de Estado), esta ronda no cambia ningún Estado -- corrige la EVIDENCIA de 2 filas que ya estaban correctamente clasificadas, pero con texto genérico o parcialmente falso (ver \`chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md\`).

## Fuente y método

- Fuente v15: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v15.md\`.
- SHA-256 v15 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V15_ESPERADO}\`.
- Tamaño v15: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v16.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.

## Capacidad nueva del generador: "correcciones de evidencia"

Los generadores v12-v15 solo sabían declarar **cambios de Estado** ("cambios"), con un fallo cerrado que prohíbe cualquier transición sin efecto (mismo Estado antes y después) -- una salvaguarda correcta contra un error de guion que declare un cambio que no cambia nada. Esa salvaguarda hacía IMPOSIBLE corregir evidencia de una fila cuyo Estado ya era correcto, como I4-16/I4-17: cualquier intento de "cambiar" \`INV\` a \`INV\` para arreglar solo el texto disparaba ese mismo fallo cerrado.

v16 agrega una segunda categoría, explícita y separada, "correccionesEvidencia": declara que el Estado se mantiene a propósito, con su PROPIO fallo cerrado -- exige que al menos una de las otras 5 columnas (Evidencia/Validación/Limitación/Confianza/Recomendación) cambie de verdad; una "corrección" que no corrige ningún texto se rechaza, igual de fuerte que un cambio de Estado sin efecto. La salvaguarda original de "cambios" (prohibir Estado-no-op) no se debilitó -- se le dio a la corrección de evidencia su propio canal, con su propia verificación.

## Las 2 correcciones de esta ronda (sin cambio de Estado)

- **I4-16** (se mantiene \`INV\`): evidencia genérica reemplazada por cita archivo+línea concreta en \`DetalleObservacionKpi.tsx\` (líneas 266-267, 308, 314, 367, 371) y \`schema.prisma\` (líneas 1572-1573).
- **I4-17** (se mantiene \`INV\`): evidencia que era parcialmente falsa cuando se escribió (afirmaba que las advertencias ya se representaban, cuando \`job.ts\` las descartaba hasta el 2026-12-17) reemplazada por las dos mitades del literal verificadas por separado, con la fecha exacta de cuándo se cerró cada una.

## Matriz auditada
`;

let v16 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v16 = v16.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

v16 += `
---

## Verificacion de cambios respecto a v15

**Cambios de clasificación (Estado): 0.** Esta ronda no mueve ninguna de las 209 filas de Estado.

**Correcciones de evidencia (mismo Estado, texto corregido): 2** (I4-16, I4-17). Ambas se mantienen \`INV\`. Las 207 filas restantes son idénticas carácter por carácter a v15 (verificado abajo en fallo cerrado).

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

const { filas: filas15 } = extraer(fuente);
const corteV16 = v16.indexOf("\n---\n\n## Verificacion de cambios respecto a v15");
const { filas: filas16 } = extraer(v16, corteV16 < 0 ? undefined : corteV16);

const ids15 = new Set(filas15.map((f) => f.id));
const ids16 = new Set(filas16.map((f) => f.id));

if (filas15.length !== 209 || ids15.size !== 209) {
  throw new Error(`Integridad invalida en v15: filas=${filas15.length}, ids=${ids15.size}`);
}
if (filas16.length !== 209 || ids16.size !== 209) {
  throw new Error(`Integridad invalida en v16: filas=${filas16.length}, ids=${ids16.size}`);
}

// Fallo cerrado #3: el conjunto de 209 IDs debe ser identico.
const soloEnV15 = [...ids15].filter((id) => !ids16.has(id));
const soloEnV16 = [...ids16].filter((id) => !ids15.has(id));
if (soloEnV15.length > 0 || soloEnV16.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v15 y v16. Solo en v15: ${JSON.stringify(soloEnV15)}. Solo en v16: ${JSON.stringify(soloEnV16)}`);
}

// Fallo cerrado #4: el conjunto de IDs con Estado distinto debe ser
// exactamente el declarado en "cambios" (vacio en esta ronda).
const estadoPorId15 = new Map(filas15.map((f) => [f.id, f.estado]));
const estadoPorId16 = new Map(filas16.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids15].filter((id) => estadoPorId15.get(id) !== estadoPorId16.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones de Estado reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #4b (nuevo en v16): las correcciones de evidencia NO deben
// cambiar el Estado.
for (const id of Object.keys(correccionesEvidencia)) {
  if (estadoPorId15.get(id) !== estadoPorId16.get(id)) {
    throw new Error(`Correccion de evidencia para ${id} cambio el Estado (${estadoPorId15.get(id)} -> ${estadoPorId16.get(id)}), no deberia`);
  }
}

// Fallo cerrado #5: las filas que no estan ni en "cambios" ni en
// "correccionesEvidencia" deben ser IDENTICAS caracter por caracter.
const lineaPorId15 = new Map(filas15.map((f) => [f.id, f.linea]));
const lineaPorId16 = new Map(filas16.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids15) {
  if (id in cambios || id in correccionesEvidencia) continue;
  const l15 = lineaPorId15.get(id);
  const l16 = lineaPorId16.get(id);
  if (l15 !== l16) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas difieren caracter por caracter entre v15 y v16: ${JSON.stringify(diferenciasInesperadas)}`);
}

// Fallo cerrado #5b (nuevo en v16): las filas de "correccionesEvidencia"
// SI deben diferir caracter por caracter.
for (const id of Object.keys(correccionesEvidencia)) {
  const l15 = lineaPorId15.get(id);
  const l16 = lineaPorId16.get(id);
  if (l15 === l16) {
    throw new Error(`Correccion de evidencia para ${id} no produjo ningun cambio de texto en la fila`);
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

const m15 = medir(filas15);
const m16 = medir(filas16);
if (m15.puntuables !== 199 || m15.puntaje !== 130.6 || Math.abs(m15.porcentaje - 65.628) > 0.01) {
  throw new Error(`No se reprodujo v15: ${JSON.stringify(m15)}`);
}
// Fallo cerrado #6 (nuevo en v16): el puntaje NO debe cambiar en esta ronda.
if (m16.puntaje !== m15.puntaje || m16.porcentaje !== m15.porcentaje) {
  throw new Error(`El puntaje cambio en una ronda de solo-evidencia: v15=${JSON.stringify(m15)}, v16=${JSON.stringify(m16)}`);
}

await mkdir(dirname(destinoV16), { recursive: true });
await writeFile(destinoV16, v16, "utf8");
const hash16 = createHash("sha256").update(Buffer.from(v16, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v16 -- 2026-12-17

## Resultado

- v15: ${filas15.length} filas, ${ids15.size} IDs únicos, ${m15.puntuables} puntuables, ${m15.puntaje.toFixed(2)}/${m15.puntuables} = ${m15.porcentaje.toFixed(3)} %.
- v16: ${filas16.length} filas, ${ids16.size} IDs únicos, ${m16.puntuables} puntuables, ${m16.puntaje.toFixed(2)}/${m16.puntuables} = ${m16.porcentaje.toFixed(3)} %.
- Cambios de Estado: 0. Correcciones de evidencia (mismo Estado): 2 (I4-16, I4-17). Filas sin ningún cambio: ${209 - Object.keys(correccionesEvidencia).length}.
- Distribución v15: ${JSON.stringify(m15.distribucion)}.
- Distribución v16: ${JSON.stringify(m16.distribucion)} (idéntica a v15).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v15 (fuente, fijado y verificado antes de generar): \`${SHA256_V15_ESPERADO}\`.
- SHA-256 v16: \`${hash16}\`.
- Conjunto de 209 IDs: idéntico entre v15 y v16.
- IDs con Estado distinto entre v15 y v16: 0.
- Ninguna de las 2 correcciones de evidencia cambió el Estado de su fila.
- Las 207 filas no declaradas son idénticas carácter por carácter entre v15 y v16.
- Las 2 filas de "correccionesEvidencia" SÍ difieren carácter por carácter.
- El puntaje y el porcentaje NO cambiaron respecto a v15.

## Reproducción

Ejecutar el generador con la v15 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v15.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v15 no es exactamente \`${SHA256_V15_ESPERADO}\`; alguna transición en "cambios" no cambia realmente el Estado; alguna corrección en "correccionesEvidencia" no cambia realmente ninguna de sus 5 columnas de texto, o si cambia el Estado; no encuentra 209 IDs únicos en v15 o en v16; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; alguna fila de "correccionesEvidencia" NO difiere carácter por carácter; el puntaje o el porcentaje cambian; o si v15 no reproduce 130,60/199 = 65,628 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v15: m15, v16: m16, cambiosEstado: Object.keys(cambios).length, correccionesEvidencia: Object.keys(correccionesEvidencia).length, sha256V15: sha256V15Real, sha256V16: hash16 }, null, 2));
