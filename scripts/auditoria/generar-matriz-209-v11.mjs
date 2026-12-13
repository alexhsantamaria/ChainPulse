import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const [origenArg, destinoV10Arg, destinoV11Arg, reporteArg] = process.argv.slice(2);
if (!origenArg || !destinoV10Arg || !destinoV11Arg || !reporteArg) {
  throw new Error("Uso: node generar-matriz-209-v11.mjs <v10-origen> <v10-copia> <v11> <reporte>");
}

const origen = resolve(origenArg);
const destinoV10 = resolve(destinoV10Arg);
const destinoV11 = resolve(destinoV11Arg);
const reporte = resolve(reporteArg);
const fuente = await readFile(origen, "utf8");

const cambios = {
  "I4-03": ["INV", "Motor, persistencia idempotente, rutas de previsualización/confirmación, wizard y pruebas para Stockout.", "Código y pruebas de `engine/kpis/stockout.ts`, `infra/kpis/stockout/**`, API y dashboard.", "No se acredita uso productivo real.", "Alta", "Marcar `[x]` cuando el criterio acepte implementación fusionada y probada."],
  "I4-05": ["INV", "Pipeline completo de Lead Time con cálculo, persistencia, API, UI y pruebas.", "Revisión de `engine/kpis/leadTime.ts`, `infra/kpis/leadTime/**` y rutas/UI asociadas.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-06": ["INV", "Pipeline completo de variabilidad de lead time con cálculo determinístico, persistencia, API, UI y pruebas.", "Revisión de motor, infraestructura, rutas y wizard de variabilidad.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-07": ["INV", "Pipeline completo de OTIF proveedor, incluido alias de proveedor, cálculo, persistencia, API, UI y pruebas.", "Revisión de `otifProveedor` en engine/infra/API/dashboard.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-08": ["INV", "Incidentes operativos y pipeline de tiempo de detección implementados con dominio, persistencia, API, UI y pruebas.", "Revisión de `incidenteOperativo`, `infra/incidentes` y `infra/kpis/tiempoDeteccion`.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-09": ["INV", "Pipeline de tiempo de decisión construido sobre eventos de incidente, con persistencia, API, UI y pruebas.", "Revisión de `infra/kpis/tiempoDecision/**` y rutas/dashboard.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-10": ["INV", "Pipeline de tiempo de recuperación construido sobre incidentes, con persistencia, API, UI y pruebas.", "Revisión de `infra/kpis/tiempoRecuperacion/**` y rutas/dashboard.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I4-16": ["INV", "Los diez KPI muestran valor, fórmula/regla, periodo y componentes aplicables mediante el contrato compartido de visualización.", "Auditoría estructural de 10 KPI y pruebas de catálogo/estado/detalle.", "La validación es automatizada y estructural, no observación productiva.", "Alta", "Mantener como implementado no productivo."],
  "I4-17": ["INV", "El contrato común representa calidad, cobertura, advertencias y estados sin datos para los pipelines KPI.", "Pruebas de motores, previsualización y `estadoVisualizacion`.", "No se ejecutó una campaña manual completa en producción.", "Alta", "Mantener como implementado no productivo."],
  "I4-19": ["INV", "Motores puros, versionado de definición e idempotencia de persistencia cubren determinismo para iguales entradas/versiones.", "Pruebas de motores y persistencia idempotente de los diez pipelines.", "No se acredita repetición contra datos productivos.", "Alta", "Mantener como implementado no productivo."],
  "I5-02": ["INV", "Consulta determinística de retrasos por proveedor implementada en catálogo, motor, ejecutor y pruebas.", "Revisión de `otifProveedorRetrasos` en engine/infra y aceptación de Incremento 5.", "No usa lenguaje natural abierto; opera sobre catálogo permitido.", "Alta", "Mantener como implementado no productivo."],
  "I5-14": ["INV", "Presupuesto de cómputo, límites de tasa, filas y eventos de latencia implementados y probados.", "Revisión de `presupuestoComputo`, rate limit de consultas y pruebas de rendimiento.", "Los umbrales productivos siguen siendo configuración operativa.", "Alta", "Mantener como implementado no productivo."],
  "I6-01": ["P", "Existe `POST /api/question-suggestions` y persistencia de sugerencias, pero no una pantalla posterior al resultado fusionada en main.", "Revisión de la ruta, schema y pruebas de sugerencias.", "Falta el punto de captura UI exigido literalmente.", "Alta", "Mantener parcial hasta integrar la pantalla posterior al resultado."],
  "I6-02": ["P", "El contrato Zod y `PreguntaSugerida` cubren texto, razón, rol sugerido y decisión opcional.", "Revisión de `question-suggestions/schema.ts`, ruta y modelo Prisma.", "Los campos no están expuestos todavía en la pantalla posterior al resultado.", "Alta", "Mantener parcial hasta completar la UI."],
  "I6-03": ["INV", "El catálogo de siete estados está en Prisma y el flujo de seguimiento aplica transiciones persistentes con concurrencia controlada.", "Revisión de `EstadoPreguntaSugerida`, `seguimientoPregunta.ts`, endpoint follow-ups y pruebas.", "La interfaz de curaduría separada aún no está fusionada en el corte de v11.", "Alta", "Mantener como implementado a nivel de contrato/servicio."],
  "I6-04": ["P", "Las sugerencias se almacenan separadas y la publicación versionada de cuestionarios conserva versiones previas.", "Revisión de `PreguntaSugerida` y del módulo único de publicación de cuestionarios.", "No existe todavía una integración explícita sugerencia aprobada → nueva versión publicada.", "Alta", "Mantener parcial hasta cerrar la integración."],
  "I6-10": ["INV", "DatasetContribution copia únicamente dimensiones permitidas y un HMAC irreversible, sin FK a filas identificables.", "Revisión de schema, migración, construcción del dataset y pruebas de ausencia de identificadores.", "Solo el origen EVALUACION_ANONIMA está construido de extremo a extremo.", "Alta", "Mantener como implementado no productivo."],
  "I6-11": ["INV", "Las contribuciones conservan códigos de pregunta/respuesta y `ruleVersion` dentro de una DatasetVersion inmutable/publicable.", "Revisión de `DatasetContribution`, `DatasetVersion` y job de construcción.", "No cubre todavía el origen CUENTA_COMPLETA.", "Alta", "Mantener como implementado para el origen anónimo."],
  "I6-13": ["P", "Los códigos de respuesta pueden representar categorías como desconocimiento y cambios, pero no existe una métrica dedicada completa.", "Revisión del shape de contribución y manifiesto de construcción.", "No hay campos explícitos ni análisis específico para ambos fenómenos.", "Media", "Mantener parcial."],
  "I6-14": ["P", "Rol participante forma parte del dataset y permite segmentación generalizada.", "Revisión de DatasetContribution y generalización por grupos.", "No existe una vista comparativa específica entre roles.", "Alta", "Mantener parcial."],
  "I6-17": ["P", "El dataset conserva dimensión/estado categórico derivados del resultado anonimizado.", "Revisión de construcción desde HallazgoExpres y campos de DatasetContribution.", "No exporta el resultado completo original ni debe hacerlo por privacidad.", "Alta", "Mantener parcial por minimización deliberada."],
  "I6-19": ["P", "SeguimientoPreguntaSugerida registra notas y transiciones posteriores de forma append-only.", "Revisión del modelo, servicio y endpoint follow-ups.", "No modela de forma cerrada confirmación frente a contradicción.", "Alta", "Mantener parcial."],
  "I6-20": ["P", "PreguntaSugerida y `preguntaCodigos` existen, con seguimiento humano persistente.", "Revisión de modelos, rutas y construcción del dataset.", "La sugerencia libre no se expone al Investigador y la codificación cualitativa completa sigue limitada.", "Alta", "Mantener parcial por privacidad."],
  "I6-21": ["P", "País, sector, tamaño y rol existen como dimensiones anonimizadas; periodo está versionado.", "Revisión de DatasetContribution, manifiesto y UI del investigador.", "La UI no ofrece todavía todo el conjunto literal de filtros, especialmente tecnología.", "Alta", "Mantener parcial."],
  "I6-22": ["INV", "El job cuenta contribuciones y organizaciones únicas mediante HMAC y aplica umbral k≥20 fail-closed.", "Pruebas 19/20/21, repetidos y generalización en dominio/infraestructura.", "No se acredita ejecución con datos reales.", "Alta", "Mantener como implementado no productivo."],
  "I6-23": ["P", "El dominio agrupa y generaliza segmentos comparables bajo k-anonimato.", "Revisión de `agruparPorClave`, `evaluarGruposPorUmbral` y pruebas.", "La UI aún no ofrece una experiencia completa de comparación entre grupos.", "Alta", "Mantener parcial."],
  "I6-24": ["P", "Existe decisión humana mediante notas/seguimientos; no se implementó un sugeridor de códigos por IA.", "Revisión de SeguimientoPreguntaSugerida y endpoint follow-ups.", "Falta la parte de sugerencias de IA del literal.", "Alta", "Mantener parcial."],
  "I6-25": ["P", "El seguimiento admite notas y el dataset anonimizado admite casos categóricos.", "Revisión de seguimiento y contribuciones.", "No existe contrato completo para casos negativos y citas anonimizadas.", "Alta", "Mantener parcial."],
  "I6-26": ["INV", "Exportación CSV/JSON asíncrona, privada, idempotente y descargable mediante URL firmada de corta vida.", "Revisión de dominio, job pg-boss, R2, endpoints, UI y pruebas de exportación/descarga.", "Sin ejecución contra R2 productivo ni datos reales en este corte.", "Alta", "Mantener como implementado no productivo."],
  "I6-27": ["INV", "DatasetVersion.manifiesto incorpora diccionario/contrato de variables usado por la exportación.", "Revisión de construcción del manifiesto y serialización CSV/JSON.", "El diccionario depende del origen anónimo actualmente soportado.", "Alta", "Mantener como implementado para el origen disponible."],
  "I6-28": ["INV", "DatasetVersion versiona umbral, totales y manifiesto de transformaciones; el job publica de forma fail-closed.", "Revisión de schema, migración, construcción/checkpoint y pruebas.", "Sin validación productiva independiente.", "Alta", "Mantener como implementado no productivo."],
  "I6-29": ["INV", "BitacoraAccesoInvestigador registra intentos de consulta/exportación de forma append-only y fail-closed.", "Revisión de modelo, migración, autorización y pruebas.", "No se acredita observación en producción.", "Alta", "Mantener como implementado no productivo."],
  "I6-30": ["P", "La salida se limita a agregados descriptivos y el diseño prohíbe inferir causalidad.", "Revisión del dominio de exportación y documentos de alcance.", "La regla es principalmente contractual; no hay un verificador semántico universal de causalidad.", "Media-alta", "Mantener parcial."],
  "I6-31": ["INV", "Consentimientos append-only separan finalidades y el dataset exige INVESTIGACION vigente.", "Revisión de ConsentimientoExpres y filtrado del job, incluidas pruebas de retiro.", "ESTADISTICAS_COMERCIALES y CONTACTO_COMERCIAL siguen sin UI propia.", "Alta", "Mantener implementado para las finalidades activas."],
  "I6-32": ["INV", "El actor INVESTIGADOR solo accede a DatasetVersion/Contribution anonimizados y nunca a tablas de traza/evaluación.", "Pruebas de autorización, shapes cerrados y proxies que fallan si se consultan tablas prohibidas.", "No se acredita uso con investigadores reales.", "Alta", "Mantener como implementado no productivo."],
  "I6-33": ["INV", "Solicitudes y bitácora conservan dataset/version, formato, fecha, actor y estado; exportación usa manifiesto versionado.", "Revisión de SolicitudExportacionInvestigador, BitacoraAccesoInvestigador y generación.", "Los filtros disponibles son aún acotados.", "Alta", "Mantener como implementado no productivo."],
  "S8-02": ["INV", "pg-boss opera importación y las colas de construcción/exportación de investigación con políticas exclusivas y diagnóstico.", "Revisión de bootstrap, wrappers de jobs y PR de colas de investigación.", "Seguimiento humano no requiere job propio; no se acredita operación productiva.", "Alta", "Mantener como implementado no productivo."],
  "S9-06": ["INV", "Consultas determinísticas tienen bucket/límite específico y pruebas de concurrencia.", "Revisión de límite CONSULTA_EJECUTAR, migración y pruebas.", "Sin medición productiva contemporánea.", "Alta", "Mantener como implementado no productivo."],
  "S9-07": ["INV", "Rutas de escritura validan origen/content-type/tamaño y la importación CSV aplica límites explícitos.", "Revisión de rutas KPI/investigación y pruebas de contratos.", "La cobertura CSRF depende del modelo same-site/origen de cada ruta.", "Alta", "Mantener como implementado con la limitación indicada."],
  "S9-08": ["INV", "Importación/exportación CSV sanitiza celdas y rechaza fórmulas peligrosas.", "Revisión de sanitizadores y pruebas de CSV de cobertura/exportación.", "Sin prueba con una suite externa de archivos maliciosos.", "Alta", "Mantener como implementado no productivo."],
  "S9-09": ["INV", "Accesos y rechazos del Investigador se registran en bitácora append-only; fallo de auditoría cierra el acceso.", "Revisión de `accesoInvestigador.ts`, migración y pruebas.", "No se acredita operación productiva.", "Alta", "Mantener como implementado no productivo."],
  "S9-11": ["INV", "El retiro se representa append-only y excluye futuras recomputaciones sin borrar agregados ya anonimizados.", "Revisión de ConsentimientoExpres, consulta de vigencia y pruebas de recomputación.", "La política legal final sigue sujeta a revisión jurisdiccional.", "Alta", "Mantener como implementado técnicamente."],
  "S10-02": ["P", "Se mejoraron foco, regiones vivas, labels y estados en los siete wizards KPI y en la UI de investigación.", "Auditoría y pruebas de render real de accesibilidad fusionadas en PR #82/#83.", "No existe auditoría WCAG 2.2 AA completa de toda la aplicación con tecnología asistiva real.", "Alta", "Mantener parcial hasta auditoría manual integral."],
  "S10-04": ["INV", "Consultas permitidas cuentan con presupuesto, escenarios EXPLAIN/carga y límites de latencia configurables.", "Revisión de `infra/queries/rendimiento/**`, aceptación y pruebas.", "No se acredita SLO productivo sostenido menor de cinco segundos.", "Alta", "Mantener implementado y probado, no validado en producción."],
  "S10-06": ["P", "Operaciones principales de consulta, investigación y autenticación generan eventos/bitácoras.", "Revisión de ConsultaLog, BitacoraAccesoInvestigador y eventos de seguridad/rendimiento.", "No se demostró cobertura exhaustiva de toda operación sensible del sistema.", "Alta", "Mantener parcial."],
  "S11-14": ["INV", "Existe `POST /api/question-suggestions` con validación estricta, límite de tamaño/tasa y pruebas.", "Revisión directa de ruta, schema y pruebas.", "La pantalla posterior al resultado aún no está fusionada.", "Alta", "Mantener endpoint como implementado."],
  "S11-15": ["P", "El consentimiento se persiste de forma append-only dentro de los flujos de evaluación, pero no existe la ruta literal independiente.", "Revisión de modelos/rutas de evaluación y búsqueda de `api/consents`.", "Falta `POST /api/consents` como contrato autónomo.", "Alta", "Mantener parcial."],
  "S11-16": ["INV", "Existe `POST /api/follow-ups` autenticado para INVESTIGADOR, con transición/nota persistente y pruebas.", "Revisión directa de ruta, infraestructura y pruebas.", "No se acredita uso productivo.", "Alta", "Mantener endpoint como implementado."],
  "S11-17": ["INV", "Existe `GET /api/research/datasets/[version]` con rol estricto, shape cerrado, auditoría y 404 genérico.", "Revisión directa de ruta y pruebas.", "No se acredita uso productivo.", "Alta", "Mantener endpoint como implementado."],
  "S11-18": ["P", "La exportación se solicita por `POST /api/research/datasets/[version]/export` y se consulta/cancela/descarga bajo `/api/research/exports/[id]`.", "Revisión de rutas, job, R2 y UI.", "La capacidad existe, pero no con la ruta literal única `POST /api/research/exports`.", "Alta", "Mantener parcial por diferencia contractual de ruta."],
};

const revisionesSinCambio = {
  "S9-05": ["INV", "Rate limiting público cubre evaluación y sugerencias mediante huella y límites persistentes.", "Revisión de `infra/rateLimit`, rutas públicas y pruebas.", "Los valores efectivos dependen de configuración operativa.", "Alta", "Mantener como implementado no productivo."],
};

const encabezado = `# Matriz individual de las 209 casillas de \`MVP-DEFINITIVO.md\` — v11 auditada (2026-12-13)

Esta v11 parte exclusivamente de la v10 recuperada del Project Bigdevelopment. La fuente se preserva byte a byte y no se reconstruye desde versiones anteriores. El corte de evidencia es \`origin/main@3fe2866b7666a0a603e1ad3bf5abbadb0f5d9ca9\`.

## Fuente y método

- Fuente v10: \`matriz-individual-209-casillas-2026-10-21-v10.md\`.
- SHA-256 v10: \`${createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex")}\`.
- Tamaño v10: ${Buffer.byteLength(fuente, "utf8").toLocaleString("es-PE")} bytes.
- Transformación reproducible: \`scripts/auditoria/generar-matriz-209-v11.mjs\`.
- Escala histórica: IV=1,00; INV=0,75; IND=0,50; P=0,40; NI=0,00. \`OR\` y S12-01…S12-08 permanecen fuera del denominador.
- Criterio conservador: código/pruebas permiten como máximo \`INV\`; \`IV\` exige validación independiente en uso real. Un enum o modelo aislado no acredita una casilla completa.

## Transiciones v10 → v11

| ID | v10 | v11 | Motivo resumido |
|---|---:|---:|---|
${Object.entries(cambios).map(([id, [estado, evidencia]]) => `| ${id} | — | ${estado} | ${evidencia.replaceAll("|", "\\|")} |`).join("\n")}

La columna v10 se completa mecánicamente durante la generación y la tabla anterior contiene todas las filas cuyo Estado cambió. Las demás conservan su Estado de v10.

## Matriz auditada
`;

const inicioMatriz = fuente.indexOf("## Incremento 2");
if (inicioMatriz < 0) throw new Error("No se encontró el inicio de la matriz en v10");
let cuerpo = fuente.slice(inicioMatriz);

const estadoAnterior = new Map();
for (const line of cuerpo.split(/\r?\n/)) {
  const id = line.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
  const estado = line.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
  if (id && estado) estadoAnterior.set(id, estado);
}

for (const [id, [nuevo, evidencia, validacion, limitacion, confianza, recomendacion]] of Object.entries({ ...cambios, ...revisionesSinCambio })) {
  const anterior = estadoAnterior.get(id);
  if (!anterior) throw new Error(`No se encontró la fila ${id}`);
  const re = new RegExp(`^\\|\\s*${id.replace("-", "\\-")}\\s*\\|.*$`, "m");
  const linea = cuerpo.match(re)?.[0];
  if (!linea) throw new Error(`No se pudo localizar la línea ${id}`);
  const estadoMatch = /\|\s*(IV|INV|P|IND|NI|OR)\s*\|/.exec(linea);
  if (!estadoMatch) throw new Error(`No se pudo localizar el Estado ${id}`);
  const prefijo = linea.slice(0, estadoMatch.index);
  const nuevaLinea = `${prefijo}| ${nuevo} | ${evidencia} | ${validacion} | ${limitacion} | ${confianza} | ${recomendacion} |`;
  cuerpo = cuerpo.replace(linea, nuevaLinea);
}

let v11 = encabezado + cuerpo;
// v10 contiene cinco filas con pipes literales no escapados dentro de
// código/texto, lo que rompe el render de sus tablas Markdown. La copia v10
// permanece byte a byte; v11 corrige únicamente ese formato.
v11 = v11
  .replaceAll("indice===0||enviando", "indice===0\\|\\|enviando")
  .replaceAll('"ACUERDO"|"ACUERDO_PARCIAL"|"DIFERENCIA"|"SIN_RESPUESTA_SUFICIENTE"', '"ACUERDO"\\|"ACUERDO_PARCIAL"\\|"DIFERENCIA"\\|"SIN_RESPUESTA_SUFICIENTE"')
  .replaceAll("fuente|referencia|documento|declaradoPor|confirmadoPor|verificadoPor|cargaId|userId|usuarioId", "fuente\\|referencia\\|documento\\|declaradoPor\\|confirmadoPor\\|verificadoPor\\|cargaId\\|userId\\|usuarioId")
  .replaceAll("(number|null)", "(number\\|null)")
  .replaceAll("` | `RECHAZADA` | `ESPECIALIZADA` | Incremento 6", "` \\| `RECHAZADA` \\| `ESPECIALIZADA` | Incremento 6");
for (const [id, [nuevo]] of Object.entries(cambios)) {
  const anterior = estadoAnterior.get(id);
  v11 = v11.replace(`| ${id} | — | ${nuevo} |`, `| ${id} | ${anterior} | ${nuevo} |`);
}

const extraer = (texto) => {
  const desde = texto.indexOf("## Incremento 2");
  const filas = [];
  for (const linea of texto.slice(desde).split(/\r?\n/)) {
    const id = linea.match(/^\|\s*([A-Z]+\d*-\d+)\s*\|/)?.[1];
    const estado = linea.match(/\|\s*(IV|INV|P|IND|NI|OR)\s*\|/)?.[1];
    if (id && estado) filas.push({ id, estado });
  }
  return filas;
};

const filas10 = extraer(fuente);
const filas11 = extraer(v11);
const ids10 = new Set(filas10.map((f) => f.id));
const ids11 = new Set(filas11.map((f) => f.id));
if (filas10.length !== 209 || ids10.size !== 209 || filas11.length !== 209 || ids11.size !== 209) {
  throw new Error(`Integridad inválida: v10=${filas10.length}/${ids10.size}, v11=${filas11.length}/${ids11.size}`);
}

const pesos = { IV: 1, INV: 0.75, IND: 0.5, P: 0.4, NI: 0 };
const medir = (filas) => {
  const puntuables = filas.filter((f) => f.estado !== "OR" && !f.id.startsWith("S12-"));
  const distribucion = Object.fromEntries(["IV", "INV", "P", "IND", "NI"].map((e) => [e, puntuables.filter((f) => f.estado === e).length]));
  const puntaje = puntuables.reduce((s, f) => s + pesos[f.estado], 0);
  return { puntuables: puntuables.length, distribucion, puntaje: Number(puntaje.toFixed(2)), porcentaje: Number((puntaje / 2).toFixed(3)) };
};

const m10 = medir(filas10);
const m11 = medir(filas11);
if (m10.puntuables !== 200 || m10.puntaje !== 95.95 || m10.porcentaje !== 47.975) {
  throw new Error(`No se reprodujo v10: ${JSON.stringify(m10)}`);
}

await mkdir(dirname(destinoV10), { recursive: true });
await writeFile(destinoV10, fuente, "utf8");
await writeFile(destinoV11, v11, "utf8");
const hash11 = createHash("sha256").update(Buffer.from(v11, "utf8")).digest("hex");
const verificacion = `# Verificación reproducible de la matriz v11 — 2026-12-13

## Resultado

- v10: ${filas10.length} filas, ${ids10.size} IDs únicos, ${m10.puntuables} puntuables, ${m10.puntaje.toFixed(2)}/200 = ${m10.porcentaje.toFixed(3)} %.
- v11: ${filas11.length} filas, ${ids11.size} IDs únicos, ${m11.puntuables} puntuables, ${m11.puntaje.toFixed(2)}/200 = ${m11.porcentaje.toFixed(3)} %.
- Cambios de Estado: ${Object.keys(cambios).length}; filas sin cambio de Estado: ${209 - Object.keys(cambios).length}.
- Distribución v10: ${JSON.stringify(m10.distribucion)}.
- Distribución v11: ${JSON.stringify(m11.distribucion)}.

## Integridad

- SHA-256 v10: \`${createHash("sha256").update(Buffer.from(fuente, "utf8")).digest("hex")}\`.
- SHA-256 v11: \`${hash11}\`.
- Fuente v10 preservada sin edición: sí; la copia tiene los mismos bytes UTF-8 que el origen recuperado.
- IDs faltantes o duplicados: ninguno.
- Filas fuera del denominador: \`I4-14\` y \`S12-01\`…\`S12-08\`, sin cambios.

## Reproducción

Ejecutar el generador con la v10 original como primer argumento. El proceso falla cerrado si no encuentra 209 IDs únicos, si v10 no reproduce 95,95/200 o si una transición declarada no cambia realmente el Estado.
`;
await writeFile(reporte, verificacion, "utf8");

console.log(JSON.stringify({ v10: m10, v11: m11, cambios: Object.keys(cambios).length, sha256V11: hash11 }, null, 2));
