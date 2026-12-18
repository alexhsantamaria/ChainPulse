import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV14Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV14Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v14.mjs <v13-origen> <v14-destino> <reporte>");
}

const SHA256_V13_ESPERADO = "b7f80676821d2b6742c39575a1b1695b8d2c10d9aafaa18871673d0ef0a32e37";

const origen = resolve(origenArg);
const destinoV14 = resolve(destinoV14Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v13 ya existente en el
// repo (docs/engineering/matriz-individual-209-casillas-2026-12-16-v13.md),
// byte a byte -- no una copia editada ni una version distinta.
const sha256V13Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V13Real !== SHA256_V13_ESPERADO) {
  throw new Error(`SHA-256 de v13 no coincide: esperado ${SHA256_V13_ESPERADO}, obtenido ${sha256V13Real}`);
}

// Alcance explicito de esta ronda (2026-12-17). A diferencia de v11->v12 y
// v12->v13 (que incorporaban codigo construido esa misma sesion), esta v14
// es DELIBERADAMENTE MINIMA: solo 2 casillas, las unicas con evidencia de
// primera mano producida por esta sesion en la ronda inmediatamente
// anterior (auditoria real contra produccion, chainpulse/auditoria-real-
// produccion-s10-i2-22-2026-12-17.md). Se decidio NO tocar ninguna otra de
// las 56 filas P/IND/NI restantes en esta ronda -- varias (el bloque
// Incremento 6 "Datos investigables"/"Espacio del investigador", I6-04 a
// I6-30) tienen evidencia visiblemente mas debil que el resto de la matriz
// ("Revision de X", o literalmente "Identica" sin contenido propio) y
// posiblemente esten desactualizadas frente a entregas reales de
// 2026-12-15/16 (ver chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-
// 2026-12-17.md para el patron equivalente ya encontrado en I4-16/I4-17) --
// pero corregirlas exige releer cada una contra el codigo actual con el
// mismo rigor archivo+linea que uso la auditoria original de 2026-10-21, no
// una pasada rapida. Se deja eso para que Alex decida si prioriza esa
// recalculacion mas grande antes de seguir.
//
// - S10-01 (IND -> INV): auditoria real en vivo contra
//   https://chain-pulse-steel.vercel.app (no local, no simulada): viewport
//   320x568 emulado con el navegador integrado, landing + flujo completo de
//   evaluacion publica (intake -> 7 preguntas -> resultado) + /login, sin
//   overflow horizontal en ningun punto (document.documentElement.
//   scrollWidth === clientWidth verificado en cada pagina). No se testearon
//   las paginas autenticadas de /dashboard ni /plataforma/investigador en
//   esta ronda -- ver Limitacion.
// - S10-03 (IND -> P): medicion real de red contra la misma produccion,
//   mismo documento. Las 3 llamadas de una sesion ya tibia (answers/
//   complete/result) dieron 136-244ms, comodo bajo los 2s del RNF; la
//   PRIMERA llamada de la sesion (POST /evaluations, cold start de Vercel
//   Hobby) dio 2393ms, por encima del RNF. Una sola muestra, no una serie --
//   separar "cold start ocasional" de "lento siempre" necesita una prueba
//   de carga real (k6/autocannon), todavia pendiente. Por eso P (parcial,
//   verificado) y no IND (no medido): ahora SI esta medido, y lo medido
//   muestra un incumplimiento real y concreto en el peor caso.
const cambios = {
  "S10-01": [
    "INV",
    "Auditoria real en vivo contra `https://chain-pulse-steel.vercel.app` (no local, no simulada), 2026-12-17 -- ver `chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md`. Viewport movil 320x568 emulado con el navegador integrado (`resize_window`), verificado con `document.documentElement.scrollWidth === document.documentElement.clientWidth` (sin overflow horizontal) en: landing (`/`), intake de evaluacion (`/evaluacion`), el cuestionario completo (`Q1`..`Q7`, incluida la sub-pregunta \"fuente principal\" anidada en `Q5`), el resultado (`/evaluacion/:id/resultado`, incluido el formulario de \"pregunta sugerida\"), y `/login`. Cero problemas encontrados en las paginas probadas.",
    "Carga real de pagina contra el deploy de produccion de Vercel (no `npm run dev`, no un snapshot local) mas lectura directa del DOM renderizado -- no una inspeccion de CSS/breakpoints en el codigo fuente.",
    "No se probaron las paginas autenticadas (`/dashboard/**`, `/plataforma/investigador/**`) en esta ronda -- el alcance de esta auditoria fue explicitamente el embudo publico de evaluacion + login, no las pantallas de mapa/tablas/wizards de KPI que probablemente tengan un riesgo de overflow mayor a 320px. Tampoco se probaron breakpoints intermedios (ej. 375px, 414px) ni orientacion horizontal.",
    "Alta (para las paginas efectivamente probadas; sin evidencia a favor ni en contra de las paginas autenticadas)",
    "Subir a `INV`. Para `IV` haria falta repetir esta misma auditoria contra `/dashboard/**` y `/plataforma/investigador/**`, o una confirmacion de Alex de que esas pantallas no entran en el alcance de este RNF (estan pensadas para escritorio).",
  ],
  "S10-03": [
    "P",
    "Medicion real de red contra la misma produccion, mismo documento (`chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md`, 2026-12-17), via `performance.getEntriesByType('resource'/'navigation')` sobre una evaluacion real creada en vivo. Las 3 llamadas de una sesion ya tibia dieron 136-244ms (`POST .../answers` 237ms, `POST .../complete` 244ms, `GET .../result` 136ms) -- comodo bajo el limite de 2s. La PRIMERA llamada de la sesion (`POST /api/public/evaluations`, cold start de una funcion serverless de Vercel Hobby) dio 2393ms -- por encima del limite.",
    "Medicion de red real contra el deploy de produccion (no un entorno local, no una estimacion) -- mismo criterio de rigor que el resto de Seccion 10.",
    "Una sola muestra de cada caso (frio y caliente), no una serie estadistica -- no permite distinguir todavia \"cold start ocasional, tolerable\" de \"lento de forma sistematica\"; hace falta una prueba de carga real (k6/autocannon) para eso, todavia pendiente. Tampoco se repitio la medicion en otro horario/dia para descartar variabilidad de Neon/Vercel.",
    "Alta (para las 4 muestras tomadas; media para generalizar el patron sin una serie mas larga)",
    "Bajar la confianza de la recomendacion de `IND` a `P`: ahora SI esta medido (a diferencia de `No medido` en v13), y lo medido muestra que el caso caliente cumple con margen pero el caso frio (la primera peticion de cualquier usuario nuevo) no cumple. Una prueba de carga real decidiria si esto sube a `INV`/`IV` (si el cold start resulta ser raro/aceptable) o si queda documentado como un incumplimiento real del RNF que requiere accion (ej. mover a un plan de Vercel sin cold start, o un endpoint de warm-up).",
  ],
};

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v14 auditada (2026-12-17)

Esta v14 parte EXCLUSIVAMENTE de la v13 ya existente en el repo. La fuente se preserva byte a byte y no se reconstruye desde v12 ni desde ninguna otra version. El corte de evidencia de esta ronda es la auditoria real contra produccion (\`https://chain-pulse-steel.vercel.app\`) de 2026-12-17, documentada en \`chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md\` (Project "Bigdevelopment").

## Fuente y metodo

- Fuente v13: \`docs/engineering/matriz-individual-209-casillas-2026-12-16-v13.md\`.
- SHA-256 v13 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V13_ESPERADO}\`.
- Tamano v13: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformacion reproducible: \`scripts/auditoria/generar-matriz-209-v14.mjs\`.
- Escala historica (sin cambios): IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador.
- Criterio conservador (heredado, sin cambios): codigo/pruebas acreditan como maximo \`INV\`, verificados localmente; \`IV\` exige validacion independiente en uso real/produccion. Esta ronda es la primera en aplicar ese criterio con evidencia de produccion REAL (no codigo ni pruebas automatizadas) para S10-01/S10-03 -- de ahi que S10-01 suba a \`INV\` (no \`IV\`: ver Limitacion, el alcance probado fue parcial) y S10-03 baje de \`IND\` a \`P\` (estaba "no medido"; medido, resulta parcial, no pleno).

## Alcance DELIBERADAMENTE MINIMO de esta ronda

Esta v14 cambia **2 casillas**, no un recalculo completo. Motivo explicito: al cerrar la ronda anterior (I4-17, ver \`chainpulse/entrega-i4-17-advertencias-cobertura-2026-12-17.md\`) se encontro que varias filas del bloque Incremento 6 "Datos investigables"/"Espacio del investigador" (I6-04, I6-09, I6-12 a I6-30) y las propias I4-16/I4-17 (ver \`chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md\`) tienen evidencia visiblemente mas debil que el resto de esta matriz -- "Revision de X y Y", o literalmente "Identica" sin contenido propio en varias filas \`NI\` consecutivas -- y posiblemente ya esten resueltas por entregas reales de 2026-12-15/16 que nunca se reflejaron en ninguna version de la matriz (v11 es de antes de esas entregas). Corregir eso bien exige releer cada una contra el codigo ACTUAL con el mismo rigor archivo+linea de la auditoria original de 2026-10-21 -- no se hizo en esta ronda a proposito, para no repetir el mismo problema de evidencia superficial que se esta senalando. Se deja como una recalculacion mas grande, pendiente de que Alex decida si la prioriza.

Las 2 casillas que SI cambian en esta ronda tienen el estandar de evidencia mas alto de toda la matriz hasta ahora -- no codigo leido, sino comportamiento real verificado contra el deploy de produccion:

- **S10-01** (\`IND\` -> \`INV\`): sin overflow horizontal a 320px en landing, el flujo completo de evaluacion publica y login, verificado en vivo.
- **S10-03** (\`IND\` -> \`P\`): medido por primera vez contra produccion real -- caso caliente cumple el RNF de 2s con margen, caso frio (cold start) no.

Documentacion de respaldo de ambas: \`chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md\`.

## Matriz auditada
`;

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v13");
let cuerpo = fuente.slice(inicioMatriz);
const cuerpoOriginalV13 = cuerpo;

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
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v13`);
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

let v14 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v14 = v14.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

v14 += `
---

## Verificacion de cambios respecto a v13

**Cambios de clasificacion: 2** (S10-01, S10-03). Ninguna otra de las 209 filas cambio de Estado en esta ronda; las 207 restantes son identicas caracter por caracter a v13 (verificado abajo en fallo cerrado, no solo declarado aqui). Ambos cambios estan respaldados por auditoria real contra produccion (no lectura de codigo, no pruebas automatizadas) de esta misma sesion, documentada en \`chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md\`.

**Cambios de formato: el formato de las 209 filas NO cambio** (mismas 9 columnas, mismo orden, misma estructura de tabla que v13). No se agrego ninguna seccion de "Transiciones v13 -> v14" tabular (a diferencia de v12->v13) -- el alcance de esta ronda es pequeno (2 filas) y se documenta en prosa arriba, en "Alcance DELIBERADAMENTE MINIMO de esta ronda".

*209 casillas evaluadas individualmente, 2 con cambio de Estado en esta ronda. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decision sigue siendo de Alex. Preparado en una rama dedicada, sin commit hasta revision (bloqueo estandar de Prisma Client desactualizado).*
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

const { filas: filas13 } = extraer(fuente);
const corteV14 = v14.indexOf("\n---\n\n## Verificacion de cambios respecto a v13");
const { filas: filas14 } = extraer(v14, corteV14 < 0 ? undefined : corteV14);

const ids13 = new Set(filas13.map((f) => f.id));
const ids14 = new Set(filas14.map((f) => f.id));

if (filas13.length !== 209 || ids13.size !== 209) {
  throw new Error(`Integridad invalida en v13: filas=${filas13.length}, ids=${ids13.size}`);
}
if (filas14.length !== 209 || ids14.size !== 209) {
  throw new Error(`Integridad invalida en v14: filas=${filas14.length}, ids=${ids14.size}`);
}

// Fallo cerrado #3: el CONJUNTO de 209 IDs debe ser EXACTAMENTE igual
// entre v13 y v14 -- ningun ID agregado, eliminado ni renombrado.
const soloEnV13 = [...ids13].filter((id) => !ids14.has(id));
const soloEnV14 = [...ids14].filter((id) => !ids13.has(id));
if (soloEnV13.length > 0 || soloEnV14.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v13 y v14. Solo en v13: ${JSON.stringify(soloEnV13)}. Solo en v14: ${JSON.stringify(soloEnV14)}`);
}

// Fallo cerrado #4: cualquier ID cuyo Estado difiera entre v13 y v14
// debe ser EXACTAMENTE el conjunto declarado en "cambios".
const estadoPorId13 = new Map(filas13.map((f) => [f.id, f.estado]));
const estadoPorId14 = new Map(filas14.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids13].filter((id) => estadoPorId13.get(id) !== estadoPorId14.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #5: las 207 filas NO declaradas en "cambios" deben ser
// IDENTICAS caracter por caracter entre v13 y v14.
const lineaPorId13 = new Map(filas13.map((f) => [f.id, f.linea]));
const lineaPorId14 = new Map(filas14.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids13) {
  if (id in cambios) continue;
  const l13 = lineaPorId13.get(id);
  const l14 = lineaPorId14.get(id);
  if (l13 !== l14) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas en "cambios" difieren caracter por caracter entre v13 y v14: ${JSON.stringify(diferenciasInesperadas)}`);
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  const porcentaje = puntuables.length > 0 ? (puntaje / puntuables.length) * 100 : 0;
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number(porcentaje.toFixed(3)) };
};

const m13 = medir(filas13);
const m14 = medir(filas14);
if (m13.puntuables !== 199 || m13.puntaje !== 124.65 || Math.abs(m13.porcentaje - 62.638) > 0.01) {
  throw new Error(`No se reprodujo v13: ${JSON.stringify(m13)}`);
}

await mkdir(dirname(destinoV14), { recursive: true });
await writeFile(destinoV14, v14, "utf8");
const hash14 = createHash("sha256").update(Buffer.from(v14, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v14 -- 2026-12-17

## Resultado

- v13: ${filas13.length} filas, ${ids13.size} IDs unicos, ${m13.puntuables} puntuables, ${m13.puntaje.toFixed(2)}/${m13.puntuables} = ${m13.porcentaje.toFixed(3)} %.
- v14: ${filas14.length} filas, ${ids14.size} IDs unicos, ${m14.puntuables} puntuables, ${m14.puntaje.toFixed(2)}/${m14.puntuables} = ${m14.porcentaje.toFixed(3)} %.
- Cambios de Estado: ${Object.keys(cambios).length} (${Object.keys(cambios).join(", ")}); filas sin cambio de Estado: ${209 - Object.keys(cambios).length}.
- Distribucion v13: ${JSON.stringify(m13.distribucion)}.
- Distribucion v14: ${JSON.stringify(m14.distribucion)}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v13 (fuente, fijado y verificado antes de generar): \`${SHA256_V13_ESPERADO}\`.
- SHA-256 v14: \`${hash14}\`.
- Conjunto de 209 IDs: identico entre v13 y v14 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v13 y v14: exactamente los 2 declarados -- ninguno mas, ninguno menos.
- Las 207 filas no declaradas en "cambios" son identicas caracter por caracter entre v13 y v14 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador en v14 (sin cambios respecto a v13): \`I4-14\`, \`S8-04\` y \`S12-01\`...\`S12-08\` -- 10 en total, igual que en v13.
- Ninguno de los 2 cambios fue pusheado a \`origin/main\` ni corrio CI/despliegue (son hallazgos de auditoria de solo lectura contra produccion, no codigo nuevo) -- respaldados exclusivamente por \`chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md\`.

## Alcance deliberadamente minimo (ver cabecera de la matriz v14 para el detalle completo)

Esta ronda NO reevaluo las ~54 filas P/IND/NI restantes de v13, varias de las cuales (bloque Incremento 6 "Datos investigables"/"Espacio del investigador": I6-04, I6-09, I6-12 a I6-30; tambien I4-16/I4-17, ver \`chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md\`) muestran evidencia visiblemente mas debil que el resto de la matriz y posiblemente ya esten resueltas por entregas de 2026-12-15/16 nunca reflejadas en ninguna version. Se deja pendiente de que Alex decida si prioriza una recalculacion mas grande.

## Reproduccion

Ejecutar el generador con la v13 existente (\`docs/engineering/matriz-individual-209-casillas-2026-12-16-v13.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v13 no es exactamente \`${SHA256_V13_ESPERADO}\`; no encuentra 209 IDs unicos en v13 o en v14; el conjunto de IDs difiere entre v13 y v14; alguna de las 207 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente los 2 declarados; alguna transicion declarada no cambia realmente el Estado; o si v13 no reproduce 124,65/199 = 62,638 %.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v13: m13, v14: m14, cambios: Object.keys(cambios).length, sha256V13: sha256V13Real, sha256V14: hash14 }, null, 2));
