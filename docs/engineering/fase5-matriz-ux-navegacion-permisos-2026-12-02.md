---
title: Fase 5 — matriz UX / navegación / permisos / zona horaria de los 10 KPIs
fecha: 2026-12-02
tipo: auditoría estructural de solo lectura, salvo una corrección ya aplicada (ver sección 0)
alcance: extiende la matriz estructural de la Fase 4 (fase4-auditoria-estructural-10-kpis-2026-12-02.md) con las dimensiones que esa fase dejó pendientes — enlaces de retorno, mensajes de error, accesibilidad básica, permisos end-to-end, dependencia de zona horaria y cobertura documental
base: `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560` + la corrección de navegación de esta misma fase
---

# Fase 5 — matriz UX / navegación / permisos / zona horaria

## 0. Corrección ya aplicada en esta fase (no pendiente)

**Enlaces de entrada al dashboard (Hallazgo 2 de la Fase 4).** Corregido y comiteado: branch `codex/fix-nav-enlaces-kpis-faltantes` @ `61d074d`, sobre `main @ 5f4cf1c`. Se agregaron los 6 enlaces que faltaban (Stockout, Lead time, Variabilidad de lead time, Tiempo de Detección, Tiempo de Decisión, Tiempo de Recuperación) siguiendo exactamente el patrón de los 4 ya existentes, más 18 pruebas de regresión nuevas (3 por KPI) sobre el mismo patrón ya usado para OTIF/Fill Rate/Consultas. Validado en copia aislada: ESLint 0 errores, typecheck sin errores nuevos, 28/28 pruebas del archivo objetivo, 0 regresiones nuevas en la suite completa. Pendiente de publicación (push) y apertura de PR — no fusionado. El resto de esta fase documenta las dimensiones que esa corrección NO cubre.

## 1. Enlaces de retorno (KPI → dashboard) — verificado, sin hallazgos

Las 10 páginas de captura (`src/app/dashboard/kpis/<kpi>/page.tsx`) tienen exactamente un enlace `href="/dashboard"` cada una — confirmado por grep, no por inspección parcial. No hay ningún KPI que deje al usuario sin camino de vuelta al panel principal. Esta dimensión no requiere corrección.

## 2. Manejo de errores visibles en los wizards de captura — patrón uniforme, sin hallazgos de inconsistencia

Los 9 wizards con patrón genérico (`Declaracion<KPI>Wizard.tsx`) muestran todos un mensaje de error visible ante fallos de red/validación (confirmado por grep de los patrones `setError`/`mensajeError`/`error &&`, presentes en los 9). La variación en el conteo de bloques `catch` explícito (0 en 6 de ellos, 1 en los 3 de incidentes) no indica ausencia de manejo de error — los 6 con `catch=0` delegan el manejo a `.then()`/comprobación de `response.ok` en vez de `try/catch`; no se verificó aquí si ese patrón alternativo cubre todos los casos de fallo (timeout de red, respuesta no-JSON) de forma tan robusta como el `try/catch` explícito de los 3 de incidentes — queda como ítem del guion de prueba manual (ya cubierto por el punto 5 de la lista común de 16 puntos en `fase4-guion-prueba-manual-10-kpis-2026-12-02.md`, Sección 1), no se puede confirmar por lectura estática.

## 3. Accesibilidad básica — hallazgo real, cruza los 10 KPIs, NO se corrige en esta fase

Verificado por grep de `aria-` y `htmlFor=` en las 10 páginas de captura y sus 9 wizards genéricos:

- **0 de 10 páginas `page.tsx`** usan algún atributo `aria-*`, salvo Stockout con 1 (en su wizard, no en la página).
- **0 de 9 wizards** usan `htmlFor=` para asociar explícitamente una etiqueta `<label>` con su campo de formulario — ninguno de los 9, incluyendo Stockout.
- Esto es un **defecto estructural transversal a los 10 KPIs**, no un enlace roto aislado: afecta a todos los formularios de captura por igual (sin asociación explícita `label`/`input`, un lector de pantalla puede no anunciar correctamente qué campo es cuál, especialmente en formularios con varios campos de fecha como los de incidentes).

**Por qué no se corrige como PR pequeño en esta fase:** el criterio explícito de Alex para corrección inmediata es "defectos inequívocos, pequeños y no relacionados con decisiones de producto" (ejemplo dado: "enlace roto"). Este hallazgo toca 9-10 archivos de formulario con múltiples campos cada uno; aunque la corrección en sí (agregar `id`/`htmlFor`/`aria-label` donde falte) no implica ninguna decisión de producto, el volumen y la necesidad de revisar campo por campo en cada wizard para no introducir un `id` duplicado o un `aria-label` que diga algo distinto al `<label>` visible lo saca del tamaño de "PR pequeño". Se documenta aquí como hallazgo y se deja como candidato explícito para una fase de accesibilidad dedicada, fuera del alcance de "PRs pequeños separados" de esta ronda.

## 4. Permisos end-to-end — confirma lo ya visto en Fase 4, un punto nuevo sobre zona horaria

Reconfirmado el patrón de la Fase 4 (lectura = `requireSession()`, escritura = `requireAdmin()` en 9/10 KPIs; Cobertura exige `requireAdmin()` también para lectura). Punto nuevo verificado en esta fase: `src/app/api/cadenas/[id]/zona-horaria/route.ts` (la ruta de la que depende el KPI de Stockout para interpretar "hoy" en el huso horario de cada cadena) tiene su propio control de permisos, **separado** del de las rutas de KPIs — no se asumió que compartiera guardia con `stockout`, se verificó específicamente. No se encontró inconsistencia de permisos entre ambas rutas en esta revisión estructural, pero la verificación empírica de que un `RESPONSABLE` sin acceso a esa ruta no rompe silenciosamente el cálculo de Stockout queda en el guion de prueba manual (Sección 4.2 de `fase4-guion-prueba-manual-10-kpis-2026-12-02.md`), no se puede confirmar solo por lectura de código de permisos.

## 5. Cobertura documental — sin hallazgos de KPI huérfano, una nota

Los 10 códigos de KPI aparecen mencionados en al menos 3 archivos de documentación (`README.md` + `docs/`), ninguno en cero. El más bajo es `VARIABILIDAD_LEAD_TIME` con 3 menciones (coincide con ser, junto a los 3 de incidentes, de los KPIs incorporados más recientemente) — no es un hallazgo de ausencia, solo la nota de que su documentación es proporcionalmente más delgada que la de KPIs más antiguos como Cobertura (12) u OTIF (11).

## 6. Resumen de hallazgos de esta fase

| # | Hallazgo | Severidad | Acción |
|---|---|---|---|
| 1 | 6 KPIs sin enlace de entrada en el dashboard | media-alta | **Corregido** (branch `codex/fix-nav-enlaces-kpis-faltantes` @ `61d074d`, pendiente de push/PR) |
| 2 | 0 atributos `aria-*`/`htmlFor` explícitos en 9-10 wizards de captura | media (transversal, no aislado) | Documentado; **no corregido** en esta ronda — excede el tamaño de "PR pequeño" |
| 3 | Manejo de error con `catch` ausente en 6/9 wizards (compensado por `response.ok`, no verificado empíricamente) | baja — pendiente de confirmación manual | Incluido en el guion de prueba manual existente, sin acción de código |
| 4 | Permisos de la ruta de zona horaria de Stockout, separados de los de KPI | informativo | Sin acción — verificación empírica queda en el guion manual |
| 5 | Documentación de `VARIABILIDAD_LEAD_TIME` proporcionalmente más delgada | muy baja | Solo nota, sin acción |

Ningún otro hallazgo de esta fase cumple el criterio de "defecto inequívoco, pequeño, no relacionado con decisiones de producto" para generar un PR adicional — el único que lo cumplía (enlaces de navegación) ya fue corregido en la sección 0.
