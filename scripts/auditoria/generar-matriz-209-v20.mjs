import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV20Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV20Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v20.mjs <v19-origen> <v20-destino> <reporte>");
}

const SHA256_V19_ESPERADO = "e9b991df01217376bdd15ede9c6249dcd9dffcc00ad58b3815ae1931f408e940";

const origen = resolve(origenArg);
const destinoV20 = resolve(destinoV20Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

const sha256V19Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V19Real !== SHA256_V19_ESPERADO) {
  throw new Error(`SHA-256 de v19 no coincide: esperado ${SHA256_V19_ESPERADO}, obtenido ${sha256V19Real}`);
}

const EVIDENCIA_COMUN =
  'El canal de retiro ejecutable del RF24 ya existe, está mergeado y probado (merge commit `3c50d7b`, rama `codex/i6-09-rf24-pr-b-solicitar-confirmar` sobre `codex/i6-24-i6-25-infra-citas-cualitativas`, 2026-12-18): `POST /api/public/derechos/confirmar` (route.ts:58) ejecuta `SELECT * FROM procesar_solicitud_derechos($tokenHash)`, que internamente invoca `aplicar_efecto_solicitud_derechos` (`prisma/migrations/20261023160000_rf24_correccion_ambiguedad_id_y_consentimiento_sin_id/migration.sql:142-181`) -- esta SÍ inserta una fila NUEVA en `consentimientos_expres` con `aceptado=false`, `metodoRetiro` y `retiradoEn=now()` (append-only, nunca sobrescribe ni borra la fila anterior), bajo `pg_advisory_xact_lock` por evaluación+finalidad.';

const cambios = {
  "I6-09": [
    "INV",
    EVIDENCIA_COMUN,
    "Lectura línea por línea de `aplicar_efecto_solicitud_derechos` (migración citada) y de `confirmar/route.ts`; 43/43 tests pasando tras el merge (incluidos `despachoSolicitudDerechos.test.ts`, `rf24DespachoYReconciliacion.integration.test.ts`, y los 3 archivos de ruta pública re-mergeados).",
    "El canal sigue sin pushear ni desplegar a producción (decisión tuya, no de código); el texto legal de la Política de Privacidad que RF24 exige (RNF8) sigue pendiente de tu confirmación (RUC, domicilio, texto legal -- ver lista de pendientes).",
    "Alta",
    "Marcar `[x]` cuando decidas pushear/desplegar -- el mecanismo en sí ya está resuelto técnicamente.",
  ],
};

const correccionesEvidencia = {
  "S9-11": [
    EVIDENCIA_COMUN +
      " La evidencia anterior (desde v11, 2026-12-13) solo citaba la mitad defensiva del criterio (preservación append-only de agregados ya anónimos) -- cierta, pero el literal nombra primero la ACCIÓN de retiro/eliminación en sí, que hasta hoy no tenía ningún canal ejecutable que la disparara (confirmado ausente en la microauditoría `microauditoria-s8-05-i6-09-s9-10-s9-11-2026-10-21.md`, Sección 4). Con el merge de hoy, ambas mitades del criterio quedan confirmadas con evidencia real.",
    "Misma validación que I6-09 (mismo mecanismo exacto): lectura de la función SQL + 43/43 tests pasando tras el merge.",
    "Misma limitación que I6-09: sin pushear/desplegar todavía; texto legal de RNF8 pendiente.",
    "Alta",
    "Mantener como implementado técnicamente -- ahora con la cita correcta (antes citaba solo la mitad defensiva).",
  ],
};

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v19");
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
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v19`);
  if (anterior === nuevo) throw new Error(`Transicion sin efecto declarada en "cambios" para ${id}: ${anterior} -> ${nuevo}`);
}

for (const [id, nuevaTupla] of Object.entries(correccionesEvidencia)) {
  const lineaVieja = lineaAnteriorPorId.get(id);
  if (!lineaVieja) throw new Error(`No se encontro la fila ${id} en v19 (correccionesEvidencia)`);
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

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v20 auditada (2026-12-18)

Esta v20 parte EXCLUSIVAMENTE de la v19 ya existente en el repo. La fuente se preserva byte a byte salvo por 2 filas. Ver \`chainpulse/hallazgo-i6-09-ya-construido-rama-sin-mergear-2026-12-18.md\` (actualización 2026-12-18) para el detalle del merge que sustenta este cambio.

## Fuente y método

- Fuente v19: \`docs/engineering/matriz-individual-209-casillas-2026-12-17-v19.md\`.
- SHA-256 v19 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V19_ESPERADO}\`.
- Tamaño v19: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v20.mjs\`.
- Escala histórica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.

## Los cambios de esta ronda

- **I6-09** (\`P\` → \`INV\`): "Ninguna casilla opcional premarcada... y método de retiro" -- el mecanismo de retiro que faltaba (confirmado ausente en 3 microauditorías previas) quedó mergeado y probado hoy: \`POST /api/public/derechos/confirmar\` dispara \`procesar_solicitud_derechos\` → \`aplicar_efecto_solicitud_derechos\`, que inserta el nuevo registro \`aceptado=false\`/\`metodoRetiro\`/\`retiradoEn\` que RF24 exige.
- **S9-11** (corrección de evidencia, se mantiene \`INV\`): "Eliminación o retiro de consentimiento sin borrar irreversiblemente agregados" -- la evidencia desde v11 (2026-12-13) solo citaba la mitad defensiva (preservación append-only); ahora cita también la acción de retiro en sí, recién confirmada ejecutable.

## Matriz auditada
`;

let v20 = encabezado + cuerpo;

v20 += `
---

## Verificacion de cambios respecto a v19

**Cambios de clasificación (Estado): 1** (I6-09: \`P\` → \`INV\`). Puntuable (Incremento 6, dentro del denominador de 199) -- el puntaje SÍ cambia esta ronda.

**Correcciones de evidencia (mismo Estado, texto corregido): 1** (S9-11, se mantiene \`INV\`). Las 207 filas restantes son idénticas carácter por carácter a v19 (verificado abajo en fallo cerrado).

*209 casillas evaluadas individualmente. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decisión sigue siendo de Alex. Preparado en la rama \`codex/i6-24-i6-25-infra-citas-cualitativas\`, ya comiteado (commits \`3c50d7b\` + \`893c6d8\`), sin pushear (mismo bloqueo estándar de siempre: push queda a decisión y credenciales de Alex).*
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

const { filas: filas19 } = extraer(fuente);
const corteV20 = v20.indexOf("\n---\n\n## Verificacion de cambios respecto a v19");
const { filas: filas20 } = extraer(v20, corteV20 < 0 ? undefined : corteV20);

const ids19 = new Set(filas19.map((f) => f.id));
const ids20 = new Set(filas20.map((f) => f.id));

if (filas19.length !== 209 || ids19.size !== 209) {
  throw new Error(`Integridad invalida en v19: filas=${filas19.length}, ids=${ids19.size}`);
}
if (filas20.length !== 209 || ids20.size !== 209) {
  throw new Error(`Integridad invalida en v20: filas=${filas20.length}, ids=${ids20.size}`);
}

const soloEnV19 = [...ids19].filter((id) => !ids20.has(id));
const soloEnV20 = [...ids20].filter((id) => !ids19.has(id));
if (soloEnV19.length > 0 || soloEnV20.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v19 y v20. Solo en v19: ${JSON.stringify(soloEnV19)}. Solo en v20: ${JSON.stringify(soloEnV20)}`);
}

const estadoPorId19 = new Map(filas19.map((f) => [f.id, f.estado]));
const estadoPorId20 = new Map(filas20.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids19].filter((id) => estadoPorId19.get(id) !== estadoPorId20.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones de Estado reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

for (const id of Object.keys(correccionesEvidencia)) {
  if (estadoPorId19.get(id) !== estadoPorId20.get(id)) {
    throw new Error(`Correccion de evidencia para ${id} cambio el Estado (${estadoPorId19.get(id)} -> ${estadoPorId20.get(id)}), no deberia`);
  }
}

const lineaPorId19 = new Map(filas19.map((f) => [f.id, f.linea]));
const lineaPorId20 = new Map(filas20.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids19) {
  if (id in cambios || id in correccionesEvidencia) continue;
  const l19 = lineaPorId19.get(id);
  const l20 = lineaPorId20.get(id);
  if (l19 !== l20) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas difieren caracter por caracter entre v19 y v20: ${JSON.stringify(diferenciasInesperadas)}`);
}

for (const id of Object.keys(cambios)) {
  const l19 = lineaPorId19.get(id);
  const l20 = lineaPorId20.get(id);
  if (l19 === l20) {
    throw new Error(`El cambio declarado para ${id} no produjo ningun cambio de texto en la fila`);
  }
}

for (const id of Object.keys(correccionesEvidencia)) {
  const l19 = lineaPorId19.get(id);
  const l20 = lineaPorId20.get(id);
  if (l19 === l20) {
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

const m19 = medir(filas19);
const m20 = medir(filas20);
if (m19.puntuables !== 199 || m19.puntaje !== 130.6 || Math.abs(m19.porcentaje - 65.628) > 0.01) {
  throw new Error(`No se reprodujo v19: ${JSON.stringify(m19)}`);
}
const deltaEsperado = 0.35; // I6-09: P(0,40) -> INV(0,75)
if (Math.abs(m20.puntaje - (m19.puntaje + deltaEsperado)) > 0.001) {
  throw new Error(`El delta de puntaje no es el esperado (+0,35 por I6-09): v19=${m19.puntaje}, v20=${m20.puntaje}`);
}

if (estadoPorId19.get("I6-09") !== "P" || estadoPorId20.get("I6-09") !== "INV") {
  throw new Error(`I6-09 no transiciono P->INV como se esperaba: v19=${estadoPorId19.get("I6-09")}, v20=${estadoPorId20.get("I6-09")}`);
}
if (estadoPorId19.get("S9-11") !== estadoPorId20.get("S9-11")) {
  throw new Error(`S9-11 no debia cambiar de Estado: v19=${estadoPorId19.get("S9-11")}, v20=${estadoPorId20.get("S9-11")}`);
}

await mkdir(dirname(destinoV20), { recursive: true });
await writeFile(destinoV20, v20, "utf8");
const hash20 = createHash("sha256").update(Buffer.from(v20, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v20 -- 2026-12-18

## Resultado

- v19: ${filas19.length} filas, ${ids19.size} IDs únicos, ${m19.puntuables} puntuables, ${m19.puntaje.toFixed(2)}/${m19.puntuables} = ${m19.porcentaje.toFixed(3)} %.
- v20: ${filas20.length} filas, ${ids20.size} IDs únicos, ${m20.puntuables} puntuables, ${m20.puntaje.toFixed(2)}/${m20.puntuables} = ${m20.porcentaje.toFixed(3)} %.
- Cambios de Estado: 1 (I6-09: P -> INV, dentro del denominador puntuable -- el puntaje SÍ cambia). Correcciones de evidencia: 1 (S9-11, mismo Estado INV). Filas sin ningún cambio: ${209 - Object.keys(cambios).length - Object.keys(correccionesEvidencia).length}.
- Distribución v19 (puntuable): ${JSON.stringify(m19.distribucion)}.
- Distribución v20 (puntuable): ${JSON.stringify(m20.distribucion)}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v19 (fuente, fijado y verificado antes de generar): \`${SHA256_V19_ESPERADO}\`.
- SHA-256 v20: \`${hash20}\`.
- Conjunto de 209 IDs: idéntico entre v19 y v20.
- IDs con Estado distinto entre v19 y v20: exactamente 1 (I6-09).
- I6-09 transicionó P -> INV (verificado explícitamente). S9-11 mantuvo su Estado INV (verificado explícitamente).
- Las 207 filas restantes son idénticas carácter por carácter entre v19 y v20.
- Las filas de I6-09 y S9-11 SÍ difieren carácter por carácter.
- El delta de puntaje es exactamente +0,35 (una sola fila puntuable P->INV), verificado explícitamente contra el valor esperado.

## Reproducción

Ejecutar el generador con la v19 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-17-v19.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v19 no es exactamente \`${SHA256_V19_ESPERADO}\`; la transición declarada para I6-09 no cambia realmente el Estado; la corrección de evidencia de S9-11 no cambia ninguna de sus 5 columnas o sí cambia su Estado; no encuentra 209 IDs únicos en v19 o en v20; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; I6-09 no transiciona exactamente P->INV; S9-11 cambia de Estado; el delta de puntaje no es exactamente +0,35; o si v19 no reproduce 130,60/199 = 65,628 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v19: m19, v20: m20, cambiosEstado: Object.keys(cambios).length, correccionesEvidencia: Object.keys(correccionesEvidencia).length, sha256V19: sha256V19Real, sha256V20: hash20 }, null, 2));
