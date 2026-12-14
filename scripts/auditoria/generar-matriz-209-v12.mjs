import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV12Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV12Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v12.mjs <v11-origen> <v12-destino> <reporte>");
}

const SHA256_V11_ESPERADO = "88df03ebc72ec603f8bfa38c664254cf6c608e2a2d0400c672a0fe331ce48d88";

const origen = resolve(origenArg);
const destinoV12 = resolve(destinoV12Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

// Fallo cerrado #1: la fuente debe ser EXACTAMENTE la v11 fusionada por
// PR #86, byte a byte -- no una copia editada ni una version distinta.
const sha256V11Real = createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex");
if (sha256V11Real !== SHA256_V11_ESPERADO) {
  throw new Error(`SHA-256 de v11 no coincide: esperado ${SHA256_V11_ESPERADO}, obtenido ${sha256V11Real}`);
}

// Alcance explicito de esta ronda, por instruccion directa de Alex:
// auditar UNICAMENTE el efecto de PR #87 (P1, flujo seguro de curador,
// merge 1ba67c2383c13db42afa452a018083ba1f512772) y PR #88 (captura
// posterior al resultado, merge 33d92931a45dba4def8a921bf5fc4a2eb732c414)
// sobre I6-01 e I6-02. Ninguna otra casilla cambia en esta ronda, aunque
// P1 tambien resuelve -- como observacion fuera de alcance, sin tocarla
// aqui -- la limitacion citada en I6-03 ("la interfaz de curaduria
// separada aun no esta fusionada").
const cambios = {
  "I6-01": [
    "INV",
    "PR #88 fusionado en `33d92931a45dba4def8a921bf5fc4a2eb732c414` (commit de contenido `6dae39cf964d70d5f7ea80bc97560b19fe844b84`): `FormularioPreguntaSugerida.tsx` (linea 136) renderiza el texto literal exacto \"¿Hay algo importante sobre tu cadena que ChainPulse no pregunto?\", montado en `ResultadoForm.tsx` (linea 143) unicamente dentro de la rama `fase:\"listo\"` (linea 31), es decir solo cuando ya existe un resultado valido cargado; nunca bloquea el acceso al resultado.",
    "Pruebas de render real (`@testing-library/react`): `ResultadoForm.test.tsx` (4 pruebas -- la invitacion aparece solo con resultado valido, esta ausente con resultado en error, es opcional y no bloquea el resultado/enlace de salida, y el hallazgo principal permanece visible durante/despues del envio) y `FormularioPreguntaSugerida.test.tsx` (17 pruebas). Verificado durante la revision independiente del PR #88: CI exitoso y Vercel Ready. Documentado en `docs/engineering/captura-pregunta-sugerida-post-resultado-2026-12-14.md`.",
    "Mismo criterio conservador de esta matriz: codigo y pruebas automatizadas, con CI/despliegue exitosos, acreditan como maximo `INV`; `IV` exige validacion independiente en USO REAL/produccion (no en CI ni en un despliegue exitoso), que todavia no existe para esta pantalla.",
    "Alta",
    "Mantener `INV`; subir a `IV` solo con evidencia de uso real independiente en produccion.",
  ],
  "I6-02": [
    "INV",
    "Mismo PR #88 (`33d92931a45dba4def8a921bf5fc4a2eb732c414` / `6dae39cf964d70d5f7ea80bc97560b19fe844b84`): `FormularioPreguntaSugerida.tsx` lineas 155-210 son los 4 controles visibles exigidos por el literal, cada uno con `<label htmlFor>` enlazado -- `texto` (155-168, textarea obligatoria con contador), `razon` (171-185, `<select>` con las 6 opciones exactas RIESGO/DEPENDENCIA/COORDINACION/DESEMPENO/SECTOR/OTRA derivadas por introspeccion directa de `crearSugerenciaPreguntaSchema.shape.razon.options`, nunca duplicadas a mano), `rolSugerido` (188-198, input opcional) y `decisionAyuda` (201-210, elemento `<textarea>` completo, opcional). Las lineas 63-66 (estado interno `useState`) se citan solo como evidencia complementaria de que esos mismos 4 campos tambien existen en el estado de React detras de esos controles, no como la evidencia principal.",
    "`preguntaSugerida.test.ts` (10 pruebas: catalogo exacto de 6 razones, limites de longitud derivados del esquema del servidor, omision correcta de campos opcionales en blanco) y los casos correspondientes de `FormularioPreguntaSugerida.test.tsx` que verifican la forma exacta del body enviado. Verificado durante la revision independiente del PR #88: CI exitoso y Vercel Ready. Documentado en `docs/engineering/captura-pregunta-sugerida-post-resultado-2026-12-14.md`.",
    "Mismo criterio conservador de esta matriz: codigo y pruebas automatizadas, con CI/despliegue exitosos, acreditan como maximo `INV`; `IV` exige validacion independiente en uso real/produccion, que todavia no existe para estos campos.",
    "Alta",
    "Mantener `INV`; subir a `IV` solo con evidencia de uso real independiente en produccion.",
  ],
};

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` -- v12 auditada (2026-12-14)

Esta v12 parte EXCLUSIVAMENTE de la v11 fusionada por PR #86. La fuente se preserva byte a byte y no se reconstruye desde v10 ni desde ninguna otra version. El corte de evidencia es \`origin/main@33d92931a45dba4def8a921bf5fc4a2eb732c414\` (incluye la fusion de PR #87 y PR #88).

## Fuente y metodo

- Fuente v11: \`matriz-individual-209-casillas-2026-12-13-v11.md\` (fusionada por PR #86 en \`70deb11\`, contenido en \`34d5045\`).
- SHA-256 v11 (fijado y verificado en fallo cerrado antes de generar): \`${SHA256_V11_ESPERADO}\`.
- Tamano v11: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformacion reproducible: \`scripts/auditoria/generar-matriz-209-v12.mjs\`.
- Escala historica: IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01...S12-08 permanecen fuera del denominador (sin cambios respecto a v11).
- Criterio conservador (heredado de v11, sin cambios): codigo/pruebas -- incluido un CI/despliegue exitosos -- permiten como maximo \`INV\`; \`IV\` exige validacion independiente en uso real/produccion. Un enum o modelo aislado no acredita una casilla completa.

## Alcance explicito de esta ronda

Por instruccion directa de Alex, esta ronda audita UNICAMENTE el efecto de dos PRs ya fusionados en \`origin/main\`, sobre dos casillas:

- **PR #87** -- "flujo seguro de PreguntaSugerida para curador metodologico (P1)". Merge \`1ba67c2383c13db42afa452a018083ba1f512772\`, contenido \`379d80308506026e9afdc2798e67280324ff9f55\`.
- **PR #88** -- "capturar PreguntaSugerida despues del resultado". Merge \`33d92931a45dba4def8a921bf5fc4a2eb732c414\`, contenido \`6dae39cf964d70d5f7ea80bc97560b19fe844b84\`. CI exitoso y despliegue Vercel en estado "Ready", verificado durante la revision independiente del PR #88.

Ninguna otra casilla fue reevaluada ni cambiada en esta ronda, incluso cuando hay evidencia visible de que PR #87 tambien resuelve la limitacion citada en v11 para **I6-03** ("la interfaz de curaduria separada aun no esta fusionada en el corte de v11" -- PR #87 fusiona exactamente \`src/app/plataforma/curaduria/preguntas-sugeridas/**\`). Esa observacion queda registrada como candidata para una futura ronda documental, sin tocar I6-03 aqui, por instruccion explicita de alcance.

## Transiciones v11 -> v12

| ID | v11 | v12 | Motivo resumido |
|---|---:|---:|---|
${Object.entries(cambios).map(([id, [estado, evidencia]]) => `| ${id} | — | ${estado} | ${evidencia.replaceAll("|", "\\|")} |`).join("\n")}

La columna v11 se completa mecanicamente durante la generacion. Las demas 207 filas conservan su Estado de v11 caracter por caracter (verificado mas abajo en fallo cerrado, no solo declarado).

## Matriz auditada
`;

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontro el inicio de la matriz en v11");
let cuerpo = fuente.slice(inicioMatriz);
const cuerpoOriginalV11 = cuerpo;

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
  if (!anterior) throw new Error(`No se encontro la fila ${id} en v11`);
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

let v12 = encabezado + cuerpo;
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v12 = v12.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

// Nota final de verificacion, analoga a la que cierra v11 (alli decia
// "respecto a la v1"; aqui se corrige a "respecto a v11", que es la
// comparacion real de esta ronda), con la correccion pedida: el formato
// de las 209 filas NO cambio -- lo que se agrego son secciones
// documentales nuevas (alcance, transiciones), no una columna o
// estructura de fila distinta.
v12 += `
---

## Verificacion de cambios respecto a v11

**Cambios de clasificacion: 2 (I6-01, I6-02).** Ninguna otra de las 209 filas cambio de Estado en esta ronda; las 207 restantes son identicas caracter por caracter a v11 (verificado abajo en fallo cerrado, no solo declarado aqui). Ambos cambios estan respaldados por codigo y pruebas ya fusionadas en \`origin/main\` (PR #88), con CI y despliegue Vercel exitosos, evaluadas bajo el mismo criterio conservador que ya regia en v11 (maximo \`INV\` sin validacion independiente en uso real).

**Cambios de formato: el formato de las 209 filas NO cambio** (mismas 9 columnas, mismo orden, misma estructura de tabla que v11). Lo que se agrego frente a v11 son dos secciones documentales nuevas -- "Alcance explicito de esta ronda" y la tabla de "Transiciones v11 -> v12" -- y este cierre de verificacion; ninguna fila individual cambio de forma, solo de contenido en I6-01/I6-02.

*209 casillas evaluadas individualmente, 2 con cambio de Estado en esta ronda. Ninguna fue marcada \`[x]\` en \`MVP-DEFINITIVO.md\` -- esa decision sigue siendo de Alex. Preparado en una rama dedicada, sin commit hasta revision.*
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

const { filas: filas11 } = extraer(fuente);
// Para v12, el cuerpo puntuable termina antes del cierre "---\n\n##
// Verificacion..." que se le agrego; se recorta ahi para no contar las
// lineas de ese cierre como filas de la matriz.
const corteV12 = v12.indexOf("\n---\n\n## Verificacion de cambios respecto a v11");
const { filas: filas12 } = extraer(v12, corteV12 < 0 ? undefined : corteV12);

const ids11 = new Set(filas11.map((f) => f.id));
const ids12 = new Set(filas12.map((f) => f.id));

if (filas11.length !== 209 || ids11.size !== 209) {
  throw new Error(`Integridad invalida en v11: filas=${filas11.length}, ids=${ids11.size}`);
}
if (filas12.length !== 209 || ids12.size !== 209) {
  throw new Error(`Integridad invalida en v12: filas=${filas12.length}, ids=${ids12.size}`);
}

// Fallo cerrado #3: el CONJUNTO de 209 IDs debe ser EXACTAMENTE igual
// entre v11 y v12 -- ningun ID agregado, eliminado ni renombrado.
const soloEnV11 = [...ids11].filter((id) => !ids12.has(id));
const soloEnV12 = [...ids12].filter((id) => !ids11.has(id));
if (soloEnV11.length > 0 || soloEnV12.length > 0) {
  throw new Error(`Conjuntos de IDs distintos entre v11 y v12. Solo en v11: ${JSON.stringify(soloEnV11)}. Solo en v12: ${JSON.stringify(soloEnV12)}`);
}

// Fallo cerrado #4: cualquier ID cuyo Estado difiera entre v11 y v12
// debe ser EXACTAMENTE el conjunto declarado en "cambios" -- ni uno
// menos, ni uno de mas, ni una transicion distinta de I6-01/I6-02.
const estadoPorId11 = new Map(filas11.map((f) => [f.id, f.estado]));
const estadoPorId12 = new Map(filas12.map((f) => [f.id, f.estado]));
const idsConCambioReal = [...ids11].filter((id) => estadoPorId11.get(id) !== estadoPorId12.get(id));
const idsConCambioDeclarado = Object.keys(cambios).sort();
const idsConCambioRealOrdenado = idsConCambioReal.sort();
if (JSON.stringify(idsConCambioRealOrdenado) !== JSON.stringify(idsConCambioDeclarado)) {
  throw new Error(
    `Las transiciones reales no coinciden con las declaradas. Declaradas: ${JSON.stringify(idsConCambioDeclarado)}. Reales: ${JSON.stringify(idsConCambioRealOrdenado)}.`,
  );
}

// Fallo cerrado #5: las 207 filas NO declaradas en "cambios" deben ser
// IDENTICAS caracter por caracter entre v11 y v12 -- no solo "mismo
// Estado", sino la linea Markdown completa (evidencia, validacion,
// limitacion, confianza, recomendacion incluidas).
const lineaPorId11 = new Map(filas11.map((f) => [f.id, f.linea]));
const lineaPorId12 = new Map(filas12.map((f) => [f.id, f.linea]));
const diferenciasInesperadas = [];
for (const id of ids11) {
  if (id in cambios) continue;
  const l11 = lineaPorId11.get(id);
  const l12 = lineaPorId12.get(id);
  if (l11 !== l12) diferenciasInesperadas.push(id);
}
if (diferenciasInesperadas.length > 0) {
  throw new Error(`Filas no declaradas en "cambios" difieren caracter por caracter entre v11 y v12: ${JSON.stringify(diferenciasInesperadas)}`);
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number((puntaje / 2).toFixed(3)) };
};

const m11 = medir(filas11);
const m12 = medir(filas12);
if (m11.puntuables !== 200 || m11.puntaje !== 119.6 || m11.porcentaje !== 59.8) {
  throw new Error(`No se reprodujo v11: ${JSON.stringify(m11)}`);
}

await mkdir(dirname(destinoV12), { recursive: true });
await writeFile(destinoV12, v12, "utf8");
const hash12 = createHash("sha256").update(Buffer.from(v12, "utf8")).digest("hex");
const verificacion = `# Verificacion reproducible de la matriz v12 -- 2026-12-14

## Resultado

- v11: ${filas11.length} filas, ${ids11.size} IDs unicos, ${m11.puntuables} puntuables, ${m11.puntaje.toFixed(2)}/200 = ${m11.porcentaje.toFixed(3)} %.
- v12: ${filas12.length} filas, ${ids12.size} IDs unicos, ${m12.puntuables} puntuables, ${m12.puntaje.toFixed(2)}/200 = ${m12.porcentaje.toFixed(3)} %.
- Cambios de Estado: ${Object.keys(cambios).length} (${Object.keys(cambios).join(", ")}); filas sin cambio de Estado: ${209 - Object.keys(cambios).length}.
- Distribucion v11: ${JSON.stringify(m11.distribucion)}.
- Distribucion v12: ${JSON.stringify(m12.distribucion)}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v11 (fuente, fijado y verificado antes de generar): \`${SHA256_V11_ESPERADO}\`.
- SHA-256 v12: \`${hash12}\`.
- Conjunto de 209 IDs: identico entre v11 y v12 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v11 y v12: exactamente \`I6-01\` e \`I6-02\` -- ninguno mas, ninguno menos.
- Las 207 filas no declaradas en "cambios" son identicas caracter por caracter entre v11 y v12 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador: \`I4-14\` y \`S12-01\`...\`S12-08\`, sin cambios respecto a v11.
- Alcance de esta ronda: unicamente I6-01 e I6-02, por instruccion explicita.

## Reproduccion

Ejecutar el generador con la v11 fusionada (PR #86, \`docs/engineering/matriz-individual-209-casillas-2026-12-13-v11.md\`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v11 no es exactamente \`${SHA256_V11_ESPERADO}\`; no encuentra 209 IDs unicos en v11 o en v12; el conjunto de IDs difiere entre v11 y v12; alguna de las 207 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente \`I6-01\`/\`I6-02\`; alguna transicion declarada no cambia realmente el Estado; o si v11 no reproduce 119,60/200.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v11: m11, v12: m12, cambios: Object.keys(cambios).length, sha256V11: sha256V11Real, sha256V12: hash12 }, null, 2));
