import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV17Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV17Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v17.mjs <v16-origen> <v17-destino> <reporte>");
}

const SHA256_V16_ESPERADO = "7f876837827623fba61bab0e3d296c5db83ce6ffd8019841b1c76ee6074f4249";

const origen = resolve(origenArg);
const destinoV17 = resolve(destinoV17Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v16 ya existente en el
// repo, byte a byte.
const sha256V16Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V16Real !== SHA256_V16_ESPERADO) {
  throw new Error(`SHA-256 de v16 no coincide: esperado ${SHA256_V16_ESPERADO}, obtenido ${sha256V16Real}`);
}

// Alcance de esta ronda (2026-12-17, continuacion de v16): igual que v16,
// NO cambia ningun Estado -- corrige la EVIDENCIA de una sola fila, S10-06,
// que quedo desactualizada desde que subio a `P` en v11 (2026-12-13).
//
// S10-06 ("Toda operacion sensible auditable") y la sub-brecha de
// "auditoria transversal" de S8-05 son, en la practica, la MISMA pregunta:
// que mutaciones son lo bastante importantes para auditar. S8-05 ya se
// construyo (2026-12-16, ver entrega-s8-05-auditoria-transversal-2026-12-16.md):
// tabla RegistroAuditoria + funcion registrarAuditoria() + 3 rutas
// instrumentadas. Esa construccion es posterior a cuando se escribio la
// evidencia de S10-06 (v11, 2026-12-13) -- la evidencia de S10-06 nunca se
// actualizo para mencionarla, en ninguna version desde v11 hasta v16
// (verificado con grep contra las 6 versiones). No es un cambio de Estado
// (P sigue siendo correcto -- "toda" operacion sensible no esta cubierta,
// RegistroAuditoria es deliberadamente no exhaustivo, mismo motivo por el
// que S8-05 tampoco subio a INV), es la misma categoria que I4-16/I4-17 en
// v16: evidencia desactualizada en una fila cuya clasificacion ya era
// correcta.
const cambios = {};

const correccionesEvidencia = {
  "S10-06": [
    "Además de lo ya citado (ConsultaLog, BitacoraAccesoInvestigador y eventos de seguridad/rendimiento): tabla `RegistroAuditoria` (`prisma/schema.prisma` líneas 1396-1416, `@@map(\"registros_auditoria\")`), con RLS habilitado y grants append-only (`GRANT SELECT, INSERT` únicamente, sin `UPDATE`/`DELETE` -- migración `prisma/migrations/20261216030000_incremento6_s8_05_registro_auditoria/migration.sql` líneas 38 y 47). Función genérica `registrarAuditoria()` (`src/infra/auditoria/registrarAuditoria.ts`, 69 líneas, nunca lanza) invocada desde 3 rutas de mutación de 3 dominios distintos: `src/app/api/cadenas/route.ts` línea 78 (`CADENA_CREADA`), `src/app/api/ciclos/[id]/cerrar/route.ts` línea 21 (`CICLO_CERRADO`), `src/app/api/kpis/otif/observaciones/confirmar/route.ts` línea 98 (`OBSERVACION_KPI_CONFIRMADA`) -- ver `chainpulse/entrega-s8-05-auditoria-transversal-2026-12-16.md`.",
    "Lectura directa y línea por línea del modelo, la migración, la función y los 3 call-site; grep dirigido contra las 6 versiones de esta matriz (v11-v16) confirmando que esta evidencia nunca se incorporó, pese a que la construcción es 3 días anterior a v16.",
    "Sigue sin demostrarse cobertura exhaustiva de toda operación sensible -- construcción explícitamente no exhaustiva por decisión de Alex (\"alcance conservador\"): quedan sin instrumentar, entre otras, las otras 9 rutas de confirmación de KPI (fill-rate, lead-time, variabilidad-lead-time, tiempo-decisión, tiempo-detección, tiempo-recuperación, otif-proveedor, stockout, cobertura por CSV). Misma limitación de fondo que ya tenía la fila, ahora con la pieza de evidencia más directamente relevante (el propio mecanismo transversal, no solo features adyacentes) incluida.",
    "Alta",
    "Mantener `P` (sin cambio de Estado -- la clasificación de v11 ya era correcta, y sigue siéndolo: `RegistroAuditoria` no cambia el veredicto \"parcial\", lo sostiene con evidencia mejor). Extender a las 9 rutas de KPI restantes u otros dominios sensibles (invitar a una cadena, declarar un consentimiento) es trabajo de seguimiento mecánico si Alex quiere subir esto a `INV` más adelante -- mismo patrón de 1 llamada a `registrarAuditoria()` por ruta.",
  ],
};

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v16");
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
// no-op (mismo Estado antes y despues).
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v16`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada en "cambios" para ${id}: ${anterior} -> ${nuevo}`);
}

// Fallo cerrado #2b: toda correccion de evidencia DEBE mantener el Estado
// sin cambio Y debe cambiar realmente al menos una de las 5 columnas
// no-Estado.
for (const [id, nuevaTupla] of Object.entries(correccionesEvidencia)) {
  const lineaVieja = lineaAnteriorPorId.get(id);
  if (!lineaVieja) throw new Error(`No se encontro la fila ${id} en v16 (correccionesEvidencia)`);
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

// Aplica "cambios" (vacio en esta ronda, pero el mecanismo se conserva).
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

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v17 auditada (2026-12-17)

Esta v17 parte EXCLUSIVAMENTE de la v16 ya existente en el repo. La fuente se preserva byte a byte. Igual que v16, esta ronda no cambia ningún Estado -- corrige la EVIDENCIA de 1 fila (S10-06) que ya estaba correctamente clasificada (\`P\`), pero cuyo texto nunca incorporó la construcción real más directamente relevante (ver \`chainpulse/hallazgo-evidencia-s10-06-matriz-v17-2026-12-17.md\`).

## Fuente y método

- Fuente v16: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v16.md\`.
- SHA-256 v16 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V16_ESPERADO}\`.
- Tamaño v16: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v17.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.
- Mismo mecanismo de "correcciones de evidencia" introducido en v16 (categoría separada de "cambios", con su propio fallo cerrado), reutilizado tal cual aquí.

## La corrección de esta ronda (sin cambio de Estado)

- **S10-06** (se mantiene \`P\`): evidencia que citaba solo ConsultaLog/BitacoraAccesoInvestigador/eventos de seguridad (desde v11, 2026-12-13) ahora también cita \`RegistroAuditoria\` -- el mecanismo de auditoría TRANSVERSAL construido el 2026-12-16 específicamente para la pregunta que S10-06 plantea ("qué operaciones sensibles son auditables"), nunca incorporado a esta fila en v11-v16 pese a ser 3 días anterior a v16. El Estado no cambia: \`RegistroAuditoria\` es deliberadamente no exhaustivo (mismo motivo por el que S8-05, el gemelo de esta fila, tampoco subió a \`INV\`), así que "parcial" sigue siendo la conclusión correcta -- ahora sostenida por la evidencia más relevante, no solo por features adyacentes.

## Matriz auditada
`;

let v17 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v17 = v17.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

v17 += `
---

## Verificacion de cambios respecto a v16

**Cambios de clasificación (Estado): 0.** Esta ronda no mueve ninguna de las 209 filas de Estado.

**Correcciones de evidencia (mismo Estado, texto corregido): 1** (S10-06). Se mantiene \`P\`. Las 208 filas restantes son idénticas carácter por carácter a v16 (verificado abajo en fallo cerrado).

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

const { filas: filas16 } = extraer(fuente);
const corteV17 = v17.indexOf("\n---\n\n## Verificacion de cambios respecto a v16");
const { filas: filas17 } = extraer(v17, corteV17 < 0 ? undefined : corteV17);

const ids16 = new Set(filas16.map((f) => f.id));
const ids17 = new Set(filas17.map((f) => f.id));

if (filas16.length !== 209 || ids16.size !== 209) {
  throw new Error(`Integridad invalida en v16: filas=${filas16.length}, ids=${ids16.size}`);
}
if (filas17.length !== 209 || ids17.size !== 209) {
  throw new Error(`Integridad invalida en v17: filas=${filas17.length}, ids=${ids17.size}`);
}

// Fallo cerrado #3: el conjunto de 209 IDs debe ser identico.
const soloEnV16 = [...ids16].filter((id) => !ids17.has(id));
const soloEnV17 = [...ids17].filter((id) => !ids16.has(id));
if (soloEnV16.length > 0 || soloEnV17.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v16 y v17. Solo en v16: ${JSON.stringify(soloEnV16)}. Solo en v17: ${JSON.stringify(soloEnV17)}`);
}

// Fallo cerrado #4: el conjunto de IDs con Estado distinto debe ser
// exactamente el declarado en "cambios" (vacio en esta ronda).
const estadoPorId16 = new Map(filas16.map((f) => [f.id, f.estado]));
const estadoPorId17 = new Map(filas17.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids16].filter((id) => estadoPorId16.get(id) !== estadoPorId17.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones de Estado reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #4b: las correcciones de evidencia NO deben cambiar el
// Estado.
for (const id of Object.keys(correccionesEvidencia)) {
  if (estadoPorId16.get(id) !== estadoPorId17.get(id)) {
    throw new Error(`Correccion de evidencia para ${id} cambio el Estado (${estadoPorId16.get(id)} -> ${estadoPorId17.get(id)}), no deberia`);
  }
}

// Fallo cerrado #5: las filas que no estan ni en "cambios" ni en
// "correccionesEvidencia" deben ser IDENTICAS caracter por caracter.
const lineaPorId16 = new Map(filas16.map((f) => [f.id, f.linea]));
const lineaPorId17 = new Map(filas17.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids16) {
  if (id in cambios || id in correccionesEvidencia) continue;
  const l16 = lineaPorId16.get(id);
  const l17 = lineaPorId17.get(id);
  if (l16 !== l17) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas difieren caracter por caracter entre v16 y v17: ${JSON.stringify(diferenciasInesperadas)}`);
}

// Fallo cerrado #5b: las filas de "correccionesEvidencia" SI deben diferir
// caracter por caracter.
for (const id of Object.keys(correccionesEvidencia)) {
  const l16 = lineaPorId16.get(id);
  const l17 = lineaPorId17.get(id);
  if (l16 === l17) {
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

const m16 = medir(filas16);
const m17 = medir(filas17);
if (m16.puntuables !== 199 || m16.puntaje !== 130.6 || Math.abs(m16.porcentaje - 65.628) > 0.01) {
  throw new Error(`No se reprodujo v16: ${JSON.stringify(m16)}`);
}
// Fallo cerrado #6: el puntaje NO debe cambiar en esta ronda.
if (m17.puntaje !== m16.puntaje || m17.porcentaje !== m16.porcentaje) {
  throw new Error(`El puntaje cambio en una ronda de solo-evidencia: v16=${JSON.stringify(m16)}, v17=${JSON.stringify(m17)}`);
}

await mkdir(dirname(destinoV17), { recursive: true });
await writeFile(destinoV17, v17, "utf8");
const hash17 = createHash("sha256").update(Buffer.from(v17, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v17 -- 2026-12-17

## Resultado

- v16: ${filas16.length} filas, ${ids16.size} IDs únicos, ${m16.puntuables} puntuables, ${m16.puntaje.toFixed(2)}/${m16.puntuables} = ${m16.porcentaje.toFixed(3)} %.
- v17: ${filas17.length} filas, ${ids17.size} IDs únicos, ${m17.puntuables} puntuables, ${m17.puntaje.toFixed(2)}/${m17.puntuables} = ${m17.porcentaje.toFixed(3)} %.
- Cambios de Estado: 0. Correcciones de evidencia (mismo Estado): 1 (S10-06). Filas sin ningún cambio: ${209 - Object.keys(correccionesEvidencia).length}.
- Distribución v16: ${JSON.stringify(m16.distribucion)}.
- Distribución v17: ${JSON.stringify(m17.distribucion)} (idéntica a v16).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v16 (fuente, fijado y verificado antes de generar): \`${SHA256_V16_ESPERADO}\`.
- SHA-256 v17: \`${hash17}\`.
- Conjunto de 209 IDs: idéntico entre v16 y v17.
- IDs con Estado distinto entre v16 y v17: 0.
- La corrección de evidencia (S10-06) no cambió el Estado de su fila.
- Las 208 filas no declaradas son idénticas carácter por carácter entre v16 y v17.
- La fila de "correccionesEvidencia" (S10-06) SÍ difiere carácter por carácter.
- El puntaje y el porcentaje NO cambiaron respecto a v16.

## Reproducción

Ejecutar el generador con la v16 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v16.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v16 no es exactamente \`${SHA256_V16_ESPERADO}\`; alguna transición en "cambios" no cambia realmente el Estado; la corrección en "correccionesEvidencia" no cambia realmente ninguna de sus 5 columnas de texto, o si cambia el Estado; no encuentra 209 IDs únicos en v16 o en v17; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; la fila de "correccionesEvidencia" NO difiere carácter por carácter; el puntaje o el porcentaje cambian; o si v16 no reproduce 130,60/199 = 65,628 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v16: m16, v17: m17, cambiosEstado: Object.keys(cambios).length, correccionesEvidencia: Object.keys(correccionesEvidencia).length, sha256V16: sha256V16Real, sha256V17: hash17 }, null, 2));
