# Auditoría de accesibilidad — asistentes de captura de KPI (ChainPulse)

**Fecha:** 2026-12-13
**Alcance:** auditoría de solo lectura. No se modificó código, no se creó rama ni worktree, no se hizo staging/commit/push/PR. No se agregó ninguna dependencia nueva. No se ejecutó ninguna prueba manual real — ningún resultado de prueba manual se reporta como ejecutado; donde se afirma una medición (contraste de color), se indica el cálculo exacto realizado y la herramienta usada para calcularlo.
**Base de código revisada:** rama `main`, commit `633fd0f653acfaa153c2a093c8fb685a0ae13db6` (estado post-PR #80, inmediatamente después de la normalización de Fase A de este mismo informe).

## 1. Inventario de asistentes revisados

| # | KPI | Archivo | Líneas | Patrón |
|---|-----|---------|--------|--------|
| 1 | OTIF | `src/app/dashboard/kpis/otif/DeclaracionOtifWizard.tsx` | 442 | 3 pasos (formulario → previsualización → confirmado) |
| 2 | OTIF Proveedor | `src/app/dashboard/kpis/otif-proveedor/DeclaracionOtifProveedorWizard.tsx` | 498 | 3 pasos, resultado en arreglo (N proveedores) |
| 3 | Fill Rate | `src/app/dashboard/kpis/fill-rate/DeclaracionFillRateWizard.tsx` | 429 | 3 pasos |
| 4 | Cobertura | `src/app/dashboard/kpis/cobertura/ImportadorCoberturaWizard.tsx` | 696 | 3 pasos (subir → revisar → resultado), con polling asíncrono |
| 5 | Lead time | `src/app/dashboard/kpis/lead-time/DeclaracionLeadTimeWizard.tsx` | 503 | 3 pasos |
| 6 | Stockout | `src/app/dashboard/kpis/stockout/DeclaracionStockoutWizard.tsx` | 470 | 3 pasos |
| 7 | Variabilidad de lead time | `src/app/dashboard/kpis/variabilidad-lead-time/DeclaracionVariabilidadLeadTimeWizard.tsx` | 477 | 3 pasos |
| 8 | Tiempo de detección | `src/app/dashboard/kpis/tiempo-deteccion/DeclaracionTiempoDeteccionWizard.tsx` | 38 | formulario único, sin paso de previsualización separado |
| 9 | Tiempo de decisión | `src/app/dashboard/kpis/tiempo-decision/DeclaracionTiempoDecisionWizard.tsx` | 76 | ídem #8 |
| 10 | Tiempo de recuperación | `src/app/dashboard/kpis/tiempo-recuperacion/DeclaracionTiempoRecuperacionWizard.tsx` | 76 | ídem #8 |

**Componentes compartidos revisados** (usados por las vistas de detalle/decisión que siguen a la captura, para los 8 KPI con detalle habilitado):

| Componente | Archivo | Líneas | Uso |
|---|---|---|---|
| `DetalleObservacionKpi` | `src/app/dashboard/kpis/_compartido/DetalleObservacionKpi.tsx` | 524 | Página de detalle duradero de una observación (OTIF, Fill Rate, Lead time, Stockout, Variabilidad, los 3 KPI de tiempo de incidentes) |
| `AccionesDecisionKpi` | `src/app/dashboard/kpis/_compartido/AccionesDecisionKpi.tsx` | 361 | Registro y seguimiento de acciones de decisión, embebido en `DetalleObservacionKpi` y en el detalle de importaciones de Cobertura |
| `accionesDecisionKpiUi.ts` | `src/app/dashboard/kpis/_compartido/accionesDecisionKpiUi.ts` | 138 | Lógica pura (mensajes de error, estilos de insignia, transiciones de estado) usada por `AccionesDecisionKpi` |

No existe ninguna biblioteca de componentes de UI compartida (`src/components` no existe en este repositorio): cada campo de formulario está escrito a mano con elementos HTML nativos, sin un design system intermedio.

## 2. Metodología

Lectura completa de los 13 archivos de arriba (3705 líneas de wizards + 1023 líneas de componentes compartidos). Búsquedas dirigidas (`grep`) sobre todo `src/app/dashboard/kpis/` para confirmar con evidencia mecánica, no solo lectura visual: presencia de `fieldset`/`legend` (cero coincidencias), presencia real de atributos `aria-*` (cero coincidencias reales — dos falsos positivos de la cadena `"aria"` dentro de la palabra `zonahoraria` descartados explícitamente), presencia de `role=` (cero coincidencias), y presencia/ausencia del atributo `name` en cada grupo de radio buttons. Verificación de contraste de color: cálculo exacto de la fórmula de luminancia relativa y razón de contraste de WCAG 2.1 (fórmula estándar W3C), ejecutado con un script Python de un solo uso sobre los valores hexadecimales por defecto de la paleta de Tailwind v4 (confirmado que el proyecto no sobrescribe esa paleta — no existe `tailwind.config.*` con tema extendido, y `globals.css` solo importa `tailwindcss` sin tokens de color propios). Verificación de infraestructura de pruebas existente (`package.json`, `vitest.config.ts`, búsqueda de archivos `*.test.tsx` con el pragma `@vitest-environment jsdom`) para fundamentar las recomendaciones de prueba de la sección 5 sin asumir nada no confirmado.

No se instaló ni ejecutó ninguna herramienta de auditoría automatizada (axe, Lighthouse, etc.) — ver sección 4 sobre por qué y qué se propone al respecto.

## 3. Hallazgos

Ningún hallazgo se clasificó P0 (bloqueante): en el análisis estático de código realizado, no se encontró un bloqueo estático absoluto que impida completar la funcionalidad central (captura, previsualización, confirmación, persistencia) con mouse/teclado. Los problemas encontrados son de **calidad y robustez** de la experiencia asistida; varios de ellos (en particular H1, sobre foco y anuncios) describen un riesgo identificado por análisis estático, no una conclusión validada con un lector de pantalla real — ver la sección "Revisión manual pendiente" al final de este documento.

### P1 — Alto

**H1. Cero regiones `aria-live`/`role="status"` en los 13 archivos revisados, con riesgo alto de pérdida o reposicionamiento impredecible del foco en cada transición de paso, pendiente de validación manual.**

Confirmado mecánicamente: cero atributos `aria-*` reales en los 10 wizards y los 2 componentes compartidos (`grep -rc "aria-"` sobre los 12 archivos .tsx dio 2 coincidencias, ambas falsos positivos de la subcadena `aria` dentro de `zonahoraria`, verificado línea por línea).

Consecuencia concreta en los 7 wizards de patrón de 3 pasos (OTIF, OTIF Proveedor, Fill Rate, Lead time, Stockout, Variabilidad, Cobertura): cada uno implementa el paso actual como una rama `if (paso === "...") return (...)` que **reemplaza por completo el árbol de React** — no hay un contenedor persistente del asistente. Al pasar de "formulario" a "previsualización" (o de ahí a "confirmado"), ningún código mueve el foco al nuevo contenido (por ejemplo al `<h3>Previsualización</h3>`) ni anuncia el cambio. Esto implica un riesgo alto de pérdida o reposicionamiento impredecible del foco de un usuario de teclado, y de que un usuario de lector de pantalla no reciba ningún anuncio de que la vista cambió ni de que la operación de guardado tuvo éxito o falló — ambos efectos son, por ahora, una inferencia a partir del código (ausencia confirmada de manejo de foco y de `aria-live`), pendiente de validación manual con un lector de pantalla real, no una observación de comportamiento efectivamente reproducida.

Evidencia por archivo (línea donde se reemplaza el árbol sin gestión de foco):
- OTIF: líneas 260–286 (paso "confirmado"), 288–348 (paso "previsualización").
- OTIF Proveedor: líneas 295–329, 331–390.
- Fill Rate: líneas 246–275, 277–335.
- Lead time: líneas 309–338, 340–413.
- Stockout: líneas 288–318, 320–383.
- Variabilidad de lead time: líneas 276–305, 307–379.
- Cobertura: líneas 325–389 (paso "resultado"), 391–430 (paso "subir"), 434–696 (paso "revisar").

El caso más severo es Cobertura: el paso "resultado" hace *polling* cada 2.5 segundos (líneas 160–188, función `consultarEstado`) y el mensaje principal cambia de "procesando en segundo plano" a "procesada correctamente" o "terminó en error" (líneas 330–336) sin ningún `aria-live`. Un usuario que depende de un lector de pantalla y se aleja de esa pantalla mientras el job corre en segundo plano no se entera de que terminó salvo que vuelva a leer la pantalla manualmente.

Los 3 wizards mínimos (Tiempo de detección/decisión/recuperación) no reemplazan el árbol completo por paso (el formulario permanece montado y el resultado aparece debajo), por lo que no sufren la pérdida de foco entre pasos, pero comparten el mismo vacío de `aria-live` para el bloque de resultado/error que aparece dinámicamente (línea 34/64 de cada archivo).

**WCAG:** 4.1.3 Status Messages (Nivel AA), 2.4.3 Focus Order (Nivel A).

**H2. Dos casos verificados de contraste de color insuficiente (cálculo exacto, no estimado).**

Fórmula de contraste WCAG 2.1 aplicada sobre los valores hexadecimales por defecto de Tailwind (confirmado: sin tema propio en este proyecto):

| Uso | Color texto / fondo | Contraste calculado | Mínimo exigido | Resultado |
|---|---|---|---|---|
| Valor "--" cuando no hay datos, `DetalleObservacionKpi.tsx:321` (`text-3xl font-semibold text-slate-400`) | `#94a3b8` / `#ffffff` | **2.56:1** | 3:1 (texto grande, 1.4.3 AA) | **Falla** |
| Insignia de estado "Descartada", `accionesDecisionKpiUi.ts:24` (`ESTILO_ESTADO_ACCION.DESCARTADA`, usada en `AccionesDecisionKpi.tsx:303`) | `#64748b` / `#e2e8f0` | **3.86:1** | 4.5:1 (texto normal `text-xs`, 1.4.3 AA) | **Falla** |

El primer caso es particularmente relevante: es el valor principal del KPI en la vista de detalle cuando no hay datos — exactamente el estado que más necesita ser legible, no un texto decorativo.

Para que quede constancia de qué se revisó y no solo de lo que falló, se verificaron también los demás pares de color usados en insignias/alertas de todo el flujo y **todos cumplen** el mínimo AA correspondiente:

| Uso | Contraste calculado |
|---|---|
| Insignia "Pendiente" (`bg-slate-100 text-slate-600`) | 6.92:1 |
| Insignia "En progreso" (`bg-blue-100 text-blue-700`) | 5.49:1 |
| Insignia "Completada" (`bg-emerald-100 text-emerald-700`) | 4.84:1 |
| Insignia prioridad "Alta" (`bg-red-100 text-red-700`) | 5.30:1 |
| Insignia prioridad "Media" (`bg-amber-100 text-amber-700`) | 4.51:1 |
| Mensajes de advertencia ámbar sobre fondo ámbar claro (`amber-700`/`amber-50`) | 4.84:1 |
| Mensajes de error rojo sobre blanco (`red-600`/blanco) | 4.83:1 |
| Confirmación esmeralda (`emerald-800`/`emerald-50`) | 7.29:1 |
| Texto secundario (`slate-600`/blanco) | 7.58:1 |

**WCAG:** 1.4.3 Contrast (Minimum), Nivel AA.

### P2 — Medio

**H3. Ningún grupo de radio buttons usa `<fieldset>`/`<legend>`, y 6 de 7 wizards grandes tampoco usan el atributo `name`.**

Confirmado: cero coincidencias de `fieldset`/`legend` en todo `src/app/dashboard/kpis/`. Además, los radios de "Nivel 1 — manual" / "Nivel 2 — pegado" en OTIF (líneas 354, 358), OTIF Proveedor (396, 400), Fill Rate (341, 345), Lead time (419, 423), Stockout (389, 393) y Variabilidad de lead time (385, 389) **no tienen atributo `name`**: funcionan como grupo excluyente solo porque React controla `checked` manualmente, pero un lector de pantalla no puede anunciarlos de forma fiable como un grupo nombrado ("radio 1 de 2 de..."), y la navegación por flechas del sistema operativo entre radios del mismo grupo no está garantizada sin `name`. El wizard de Cobertura sí usa `name="estrategia"` en su grupo de radios (líneas 554, 569) — confirma que el patrón correcto ya existe en el propio código base, pero tampoco agrega `fieldset`/`legend`.

**WCAG:** 1.3.1 Info and Relationships, 4.1.2 Name Role Value (Nivel A).

**H4. Unidad de medida fija no asociada programáticamente al campo numérico (Lead time, Variabilidad de lead time).**

En Lead time línea 479 y Variabilidad de lead time línea 449, el texto de la unidad ("días") vive en un `<span>` separado, fuera del `<label>` que envuelve el `<input>`, sin `aria-describedby` que los vincule. Un usuario de lector de pantalla enfocado en el campo escucha la etiqueta ("Promedio (ya calculado)" / "Desviación estándar (ya calculada)") pero no la unidad, salvo que explore manualmente el contenido vecino.

**WCAG:** 1.3.1, 3.3.2 Labels or Instructions (Nivel A).

**H5. Encabezados ausentes o inconsistentes entre pasos.**

En los 7 wizards de patrón de 3 pasos, el paso final ("confirmado"/"resultado") nunca tiene un encabezado propio — solo un `<p>` con el mensaje de confirmación. El paso inicial ("formulario") tampoco tiene encabezado propio en 6 de 7 (el único rótulo de "paso 1" vive en el `<h1>` de la página contenedora, fuera del componente). Cobertura es la excepción parcialmente positiva: numera sus pasos en el texto del propio encabezado ("1. Subir archivo CSV", línea 394; "2. Revisar mapeo, estrategia y contexto de consumo", línea 437), aunque su paso "resultado" tampoco tiene encabezado. Un usuario que navega por encabezados (tecla H de lector de pantalla) no tiene forma de detectar, por encabezados, que llegó a una vista nueva al confirmar.

**WCAG:** 2.4.6 Headings and Labels (Nivel AA, buena práctica), 1.3.1.

**H6. Botones deshabilitados sin motivo perceptible, y validación nativa ausente en los wizards mínimos.**

En Cobertura, "Ver vista previa (del retiro)" (líneas 639–646) y "3. Confirmar importación" (líneas 684–693) se deshabilitan según combinaciones de `puedeVerVistaPrevia`/`puedeConfirmar` (columnas sospechosas sin reconocer, contexto de consumo incompleto, alcance incompleto, falta marcar la casilla de confirmación de retiro) sin que el botón ni ningún texto visible indiquen cuál de esas condiciones falta cumplir. En los 3 wizards mínimos (Tiempo de detección/decisión/recuperación), el botón "Previsualizar" se deshabilita por `!cadenaId || !periodoInicio || !periodoFin` (línea 36/73/73) sin que ningún campo tenga el atributo `required` — a diferencia de los otros 7 wizards grandes, que sí usan `required` en sus campos obligatorios (validación nativa del navegador como mínimo, con mensaje del navegador al intentar enviar).

**WCAG:** 3.3.1 Error Identification, 4.1.2 (Nivel A/AA).

**H7. Patrón de divulgación (disclosure) sin `aria-expanded`/`aria-controls`.**

El botón "Registrar acción" (`AccionesDecisionKpi.tsx:178-185`) y el botón "Cambiar estado" (líneas 326–328, dentro de `FilaAccion`) expanden/contraen una sección del formulario sin exponer su estado (expandido/contraído) a tecnología de asistencia.

**WCAG:** 4.1.2 Name, Role, Value (Nivel A).

**H8. Pares etiqueta/valor sin estructura semántica en `DetalleObservacionKpi.tsx`.**

Las secciones "Fórmula", "Valor", "Numerador", "Denominador", "Estado del dato", "Fuente", "Declarada el", "Versión de regla" (líneas 312–399) se presentan como pares de `<p>` con estilo visual de etiqueta pequeña + valor grande, pero ninguna es un encabezado real (`h3`/`h4`) ni forma parte de una lista de definición (`<dl>/<dt>/<dd>`). Un usuario que navega por encabezados salta directamente de la primera etiqueta visual ("Fórmula") al único `<h2>` real del componente ("Análisis y decisión", línea 408) sin ninguna parada intermedia, y no existe asociación programática entre cada etiqueta y su valor (un lector de pantalla no puede anunciar "Fuente: manual" como par). Es el hallazgo de mayor impacto estructural de esta sección porque el componente es compartido por las 8 vistas de detalle habilitadas.

**WCAG:** 1.3.1 Info and Relationships (Nivel A).

**H9. Código de error crudo mostrado al usuario en los 3 wizards mínimos.**

`No se pudo calcular: {error}` (Tiempo de detección línea 34, decisión línea 64, recuperación línea 64) muestra literalmente el código que devuelve el servidor (por ejemplo `NO_SESION`, `DATOS_INVALIDOS`, `ERROR_INTERNO`) en vez de traducirlo a un mensaje comprensible. Los otros 7 wizards grandes y el componente compartido `accionesDecisionKpiUi.ts` (función `mensajeParaError`, líneas 110–112) sí tienen un diccionario de mensajes que nunca deja un código crudo visible — esto es una inconsistencia/regresión dentro del propio código base, no una limitación técnica del proyecto.

**WCAG:** 3.3.1 Error Identification (Nivel A).

### P3 — Mejora

**H10. Tablas de previsualización sin `<caption>` ni `scope="col"`.**
Afecta las 7 tablas de `filasInterpretadas`/`muestra` en OTIF, OTIF Proveedor, Fill Rate, Lead time, Stockout, Variabilidad y Cobertura. Mejora de bajo costo (WCAG 1.3.1).

**H11. Objetivo táctil de botones secundarios.**
Botones como "Volver a editar" o "Cambiar estado" usan `px-2 py-1 text-xs` / `px-3 py-2 text-sm`, por debajo de los 44×44px recomendados por el criterio AAA 2.5.5. Se declara explícitamente como estimación a partir del CSS, no como medición en dispositivo real — probablemente cumple el mínimo AA 2.5.8 (24×24px), por lo que se reporta solo como mejora, no como hallazgo bloqueante.

**H12. Ausencia de indicador de progreso tipo "stepper" con `aria-current="step"`.**
Ninguno de los 7 wizards de 3 pasos usa el patrón ARIA de progreso — Cobertura mitiga parcialmente numerando los pasos en el texto del encabezado.

## 4. Verificaciones que pasaron (para que el balance del informe no sea solo de fallos)

- **Asociación label/campo:** en los 13 archivos, cada campo de texto/número/fecha/archivo/textarea está envuelto dentro de su propio `<label>` (asociación implícita nativa correcta) — no se encontró ningún campo sin nombre accesible.
- **Jerarquía de encabezados a nivel de página** (`page.tsx` de los 10 flujos): consistente, `h1` seguido de `h2` "Historial reciente", sin saltos de nivel.
- **Mensajería de "--"/cero/sin datos:** `DetalleObservacionKpi.tsx` distingue explícitamente "sin datos" de "cero real" con texto propio para cada uno de los 8 códigos habilitados, incluyendo redacción específica para los KPI de tiempo de incidentes (donde "0" significa "instantáneo", no "ninguna fila cumplió un criterio") y para Variabilidad (que exige un mínimo de 2 filas evaluables, no 1). Ejemplo sólido de buena práctica ya presente.
- **Preservación de datos ante fallo:** en los 7 wizards de 3 pasos, un error de `/previsualizar` o `/confirmar` nunca borra lo ya tipeado por el usuario — el estado del formulario permanece intacto, solo se agrega el mensaje de error.
- **Guard de "cadena vacía":** los 10 `page.tsx` verifican `cadenas.length === 0` **antes** de montar el wizard y muestran un mensaje con enlace a "Declará una cadena primero" en su lugar — nunca se monta un wizard con un `<select>` vacío sin explicación.
- **Dependencia del color:** no se encontró ningún caso de significado transmitido solo por color — los estados y prioridades siempre llevan texto (`ETIQUETA_ESTADO_ACCION`, `ETIQUETA_PRIORIDAD_ACCION`, etc.), el color es siempre un refuerzo visual adicional.
- **Infraestructura de pruebas de render real:** contrario a lo que afirman los comentarios de cabecera de los 7 wizards grandes ("este repositorio no tiene infraestructura para probar componentes React interactivos"), `@testing-library/react`, `@testing-library/user-event` y `jsdom` **sí están instalados** (`package.json`, agregados en Incremento 5 PR1, 2026-11-18, con autorización de Alex) y **sí se usan activamente** en 7 archivos de prueba fuera de `kpis/` (`src/app/dashboard/consultas/__tests__/ConsultasPanel.test.tsx` y 6 archivos bajo `src/app/plataforma/investigador/`), mediante el pragma `// @vitest-environment jsdom` por archivo. Es decir: la infraestructura para probar render + interacción de estos wizards **ya existe en el repositorio** — simplemente nunca se aplicó a `kpis/`. Esto cambia la recomendación de la sección 5: las pruebas propuestas para las correcciones de accesibilidad pueden ser pruebas de render reales (no solo pruebas de función pura), reutilizando exactamente este patrón, sin agregar ninguna dependencia nueva.
- **`@testing-library/jest-dom` NO está instalado** (confirmado, ausente de `package.json`) — el patrón existente usa aserciones DOM/Vitest puras (`queryBy*`/`getBy*` + `.disabled`), nunca matchers de `jest-dom`. Cualquier prueba nueva debe seguir ese mismo patrón para no introducir una dependencia no autorizada.
- **`axe-core`/`jest-axe`/`@axe-core/playwright` NO están instalados** (confirmado, ausentes de `package.json`) — ver sección 5 para la recomendación al respecto.

## 5. Diseño de implementación propuesto (no ejecutado en esta auditoría)

Se agrupan las correcciones en 5 PR pequeños e independientes, cada uno con una sola rama `codex/*`, siguiendo la regla de no mezclar más de un incremento de trabajo por PR.

### PR 1 — Fundación de accesibilidad para los 7 wizards de 3 pasos
- **Rama propuesta:** `codex/a11y-fundacion-wizards-kpi`
- **Alcance:** (a) un contenedor de anuncio (`<div role="status" aria-live="polite" className="sr-only">`, o equivalente) para el mensaje de error y el de éxito de cada paso; (b) mover el foco programáticamente al encabezado del nuevo paso tras cada transición (`tabIndex={-1}` + `.focus()` en un `useEffect` sobre el cambio de `paso`); (c) agregar `fieldset`/`legend` + atributo `name` a los grupos de radio "Nivel 1/Nivel 2" de los 6 wizards que carecen de `name` (H3); (d) `aria-describedby` para vincular el campo numérico con su unidad fija "días" en Lead time y Variabilidad (H4).
- **Archivos probablemente afectados:** los 6 wizards de patrón OTIF (otif, otif-proveedor, fill-rate, lead-time, stockout, variabilidad-lead-time) + Cobertura (que ya tiene `name=` en su radio, solo necesita fieldset/legend + la región de anuncio + gestión de foco).
- **Cambios compartidos vs. por wizard:** el contenedor de anuncio y el manejo de foco son candidatos naturales para un helper compartido pequeño (por ejemplo un hook `useAnuncioDePaso`), pero esta auditoría no diseña ese helper en detalle — queda como decisión de implementación del PR mismo.
- **Riesgo de regresión:** bajo — son adiciones de atributos/wrapper y un `useEffect` de foco, no cambios de lógica de negocio ni del payload enviado al servidor.
- **Pruebas sugeridas:** pruebas de render real con `@testing-library/react` + `user-event` + pragma `@vitest-environment jsdom` (infraestructura ya instalada, ver sección 4), siguiendo el patrón de `ConsultasPanel.test.tsx`: verificar que el foco llega al encabezado del paso nuevo tras enviar el formulario, y que el contenedor `aria-live` recibe el texto del error/éxito. Pendiente de revisión manual (no automatizable sin un lector de pantalla real): confirmar con NVDA/VoiceOver que el anuncio efectivamente se escucha.
- **Criterios de aceptación:** cero regresiones en las pruebas de función pura existentes (`construirMensajeError`, `construirPayload*`, parsers); el foco es visible (outline) tras cada transición de paso; los 2 radios de cada wizard comparten `name` y están dentro de un `fieldset` con `legend` accesible (puede estar visualmente oculto con una clase `sr-only` si ya hay un rótulo visual redundante, a decidir en el PR).

### PR 2 — Estructura semántica de `DetalleObservacionKpi`
- **Rama propuesta:** `codex/a11y-detalle-observacion-semantica`
- **Alcance:** convertir los pares etiqueta/valor (Fórmula, Valor, Numerador, Denominador, Estado del dato, Fuente, Declarada el, Versión de regla) en una lista de definición (`<dl><dt><dd>`) o en encabezados reales `h3` (H8); corregir `text-slate-400` → un tono con contraste verificado ≥3:1 sobre blanco para texto grande (por ejemplo `text-slate-500`, que mide 4.76:1 sobre blanco — a confirmar con herramienta de contraste antes de fijar el valor final, no se afirma aquí como decisión cerrada).
- **Archivos:** únicamente `_compartido/DetalleObservacionKpi.tsx` (componente de servidor, sin estado de cliente que tocar).
- **Riesgo:** bajo, cambio de marcado/estilo puro, sin tocar las consultas a Prisma ni la lógica de `generarAnalisisObservacionKpi`.
- **Pruebas sugeridas:** dado que es un componente de servidor (async, sin interacción), una prueba de render real (sin `user-event`) verificando la presencia de los elementos `dt`/`dd` o `h3` esperados es suficiente; no requiere jsdom si se prueba con un renderer de servidor, a decidir según lo que ya exista en el repo para componentes async similares.

### PR 3 — Divulgación y contraste en `AccionesDecisionKpi`
- **Rama propuesta:** `codex/a11y-acciones-decision-disclosure`
- **Alcance:** `aria-expanded`/`aria-controls` en los botones "Registrar acción" y "Cambiar estado" (H7); corregir el color de la insignia "Descartada" en `accionesDecisionKpiUi.ts` (H2) — a verificar con herramienta de contraste antes de fijar el valor final, no una decisión cerrada en esta auditoría.
- **Archivos:** `_compartido/AccionesDecisionKpi.tsx`, `_compartido/accionesDecisionKpiUi.ts`.
- **Riesgo:** bajo.
- **Pruebas sugeridas:** extender las pruebas de función pura ya existentes en `__tests__/accionesDecisionKpiUi.test.ts` si el color se expone como constante testeable; prueba de render real para `aria-expanded` siguiendo el mismo patrón de PR 1.

### PR 4 — Mensajes de error y validación nativa en los 3 wizards mínimos
- **Rama propuesta:** `codex/a11y-wizards-tiempo-incidentes`
- **Alcance:** reemplazar el código crudo por un diccionario de mensajes equivalente al ya usado en los otros 7 wizards (H9); agregar `required` a los 3 campos obligatorios de cada uno (H6); agregar el mismo contenedor de anuncio de PR 1 para el bloque de resultado/error (H1, aplicado a estos 3).
- **Archivos:** los 3 wizards de Tiempo de detección/decisión/recuperación — muy similares entre sí; se podría extraer un único diccionario de mensajes compartido en vez de triplicarlo, pero esa es una decisión de diseño adicional que el PR debe tomar explícitamente, no algo que esta auditoría resuelve de antemano.
- **Riesgo:** bajo — son los componentes más pequeños del conjunto y no tienen funciones puras exportadas ni pruebas existentes que ajustar.
- **Pruebas sugeridas:** pruebas de render real mínimas verificando que un código de error conocido se traduce a texto legible y que el botón "Previsualizar" permanece deshabilitado con el motivo visible cuando falta un campo.

### PR 5 — Mejoras P3 (tablas y progreso)
- **Rama propuesta:** `codex/a11y-tablas-wizards-kpi`
- **Alcance:** `<caption>` + `scope="col"` en las 7 tablas de previsualización (H10); opcionalmente, un indicador de progreso textual tipo "Paso X de 3" con `aria-current="step"` en los 7 wizards de 3 pasos (H12), reutilizando la numeración que Cobertura ya tiene en su texto.
- **Riesgo:** mínimo.
- **Pruebas sugeridas:** verificación de presencia de los atributos nuevos, sin necesidad de interacción.

### Orden recomendado
PR 1 (fundación, mayor cobertura e impacto) → PR 2 y PR 3 en paralelo (tocan archivos distintos del mismo directorio compartido) → PR 4 (independiente, wizards más chicos) → PR 5 (mejoras, al final).

### Sobre pruebas automatizadas de accesibilidad (axe)
`axe-core`, `jest-axe` y `@axe-core/playwright` **no están instalados** en este repositorio (confirmado por búsqueda en `package.json`). Por mandato explícito de esta auditoría, no se agregó ninguna dependencia nueva. Si se quisiera adoptar una verificación automatizada de accesibilidad (axe sobre los componentes renderizados con la infraestructura de Testing Library que ya existe), esa es una **decisión de infraestructura de pruebas separada**, previa a cualquiera de los 5 PR de arriba, que debe tomarse explícitamente con Alex — no se incluye como parte de ningún PR propuesto.

### Revisión manual pendiente (no ejecutada, no simulada)
Ningún hallazgo de esta sección se basa en una prueba manual con lector de pantalla real — todo el análisis es estático (lectura de código + cálculo de contraste). Antes de dar por cerrado cualquiera de los 5 PR, se recomienda una pasada manual con al menos un lector de pantalla (NVDA o VoiceOver) sobre el flujo completo de un wizard representativo (por ejemplo OTIF) para confirmar en la práctica los hallazgos H1, H3, H5 y H7, que son los que más dependen de cómo un lector de pantalla concreto interpreta la ausencia de semántica ARIA.
