---
title: Diseño de migración — @sentry/nextjs 10 → @sentry/nextjs 11
fecha: 2026-12-02
tipo: documento de diseño — ningún código, dependencia ni configuración fue modificado
alcance: inventario completo de configuración y uso de Sentry en el repo + mapeo contra los cambios de ruptura reales de @sentry/nextjs 11, sobre `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560`
fase: Fase 3 de la ronda integral de cierre técnico autorizada el 2026-12-02 — "no implementes estos saltos mayores en esta ronda"
fuente_oficial: https://docs.sentry.io/platforms/javascript/guides/nextjs/migration/v10-to-v11/ (guía oficial, leída en gran parte verbatim el 2026-12-02)
---

# Diseño — migración de @sentry/nextjs 10.78.0 a @sentry/nextjs 11

Documento de diseño de solo lectura. No se modificó ningún archivo de configuración de Sentry, código de aplicación, `package.json` ni `package-lock.json`.

## 1. Versión actual y objetivo

- Instalado: `@sentry/nextjs@10.78.0` (confirmado en Fase 1 como la última estable de la rama 10.x — no existe fix no-mayor disponible).
- Objetivo: última estable de la rama 11.x al momento de implementar.
- Requisitos de v11 (guía oficial): Node.js **≥20.19.0** (CI ya cumple con '22'), Next.js **≥14** (este repo corre 15.5.29, cumple; sigue cumpliendo tras el eventual bump a Next 16), TypeScript **≥5.0.4** (cumple), webpack **≥5.1** (el plugin de build de Sentry lo exige internamente, sin relación con el `webpack` custom de Next — este repo no tiene ninguno, ver diseño de Next 16), Safari 14 dejado de soportar (irrelevante para un backend).

## 2. Advisories que resuelve

- **`glob`/`minimatch` (2 grupos moderados de la matriz de Fase 1)**, originados en la cadena `@sentry/bundler-plugins` → `@sentry/webpack-plugin`. La guía oficial de v10→v11 **no confirma ni menciona directamente** un bump de `glob`/`minimatch` (verificado: el agente de investigación leyó el 45% inicial de la página verbatim y un resumen del resto, y ninguna de las dos partes menciona estos paquetes). **Esto es una brecha real de evidencia, no una confirmación** — antes de dar por buena la suposición de la matriz de Fase 1 ("Vitest 5 + Sentry 11 juntos cierran el grupo compartido de `glob`/`minimatch`"), hace falta una verificación directa: `npm view @sentry/bundler-plugins@<versión que trae el @sentry/nextjs 11.x candidato> dependencies --json`, o instalar la versión candidata en una copia aislada y correr `npm ls glob minimatch` + `npm audit`. **Este documento no puede confirmar el cierre de este advisory sin ese paso adicional.**

## 3. Archivos y APIs afectados (inventario real de este repo) — hallazgo principal: parte de la migración ya está hecha

| Archivo/patrón | Estado actual en este repo | Cambio de v11 | ¿Ya migrado? |
|---|---|---|---|
| `next.config.ts` → `import { withSentryConfig } from "@sentry/nextjs/config"` | Ya importa desde el subpath `/config`, no desde `@sentry/nextjs` a secas. | v11 mueve `withSentryConfig` de `@sentry/nextjs` a `@sentry/nextjs/config`. | **Sí.** Confirmado además que el subpath `./config` ya existe y resuelve correctamente en la versión instalada `10.78.0` (extraído del `exports` publicado del paquete vía `npm view`) — no es un riesgo de compatibilidad, es forward-compatible desde v10. |
| `next.config.ts` → `webpack: { treeshake: { removeDebugLogging: true }, automaticVercelMonitors: false }` | Ya usa la forma anidada bajo `webpack`. | v11 mueve `disableLogger` (flat) → `webpack.treeshake.removeDebugLogging`, y `automaticVercelMonitors` (flat) → `webpack.automaticVercelMonitors`. | **Sí.** Confirmado extrayendo los tipos publicados del paquete (`package/build/types/config/types.d.ts` de `@sentry/nextjs@10.78.0`): las claves flat `disableLogger`/`automaticVercelMonitors` ya están marcadas `@deprecated — Use webpack.treeshake.removeDebugLogging instead` / `@deprecated — Use webpack.automaticVercelMonitors instead` **dentro de la propia v10.78.0** — este repo ya usa la forma no deprecada. |
| `sentry.server.config.ts`, `sentry.edge.config.ts`, `src/instrumentation-client.ts` | Los 3 llaman `sendDefaultPii: false` explícito. | **v11 reemplaza `sendDefaultPii` por un objeto `dataCollection` más granular**; sin `dataCollection` explícito, el nuevo default recolecta más (cookies, cuerpos de request/response completos, datos de consultas de base de datos). **No está confirmado si `sendDefaultPii: false` sigue siendo honrado como alias de compatibilidad en v11 o si se ignora silenciosamente** — la guía oficial no lo aclara en la parte leída. | **No — riesgo real de regresión de privacidad si no se confirma antes de implementar.** Ver Sección 4.1, es el hallazgo de mayor severidad de este documento. |
| Los mismos 3 archivos → `beforeSendTransaction: scrubEventoSentry` | Los 3 usan `beforeSendTransaction` para aplicar el scrubbing explícito de campos reales (`correo`, `telefono`, `nombreCompleto`, etc. — ver `PLAN-DE-TRABAJO.md` Sección 18.1.B y `src/infra/sentryScrub.ts`). | **v11 reemplaza transacciones por streaming de spans; la guía dice explícitamente que `beforeSendTransaction` e `ignoreTransactions` "no hacen nada" en v11.** El reemplazo es `beforeSendSpan` (con un shape de objeto distinto: `attributes` en vez de `data`, `name` en vez de `description`, etc.) + `ignoreSpans`. | **No — segundo hallazgo de severidad alta.** Si se hace el bump sin migrar `beforeSendTransaction` → `beforeSendSpan`, el scrubbing explícito de datos personales (`EvaluacionExpres`: correo, teléfono, nombre completo) **deja de aplicarse a los spans/transacciones silenciosamente**, sin ningún error visible — el único mitigante hoy es que `tracesSampleRate` está en `0` por defecto (`SENTRY_TRACES_SAMPLE_RATE ?? "0"`) en los 3 entornos, así que mientras esa variable siga en 0 no se envían spans de todas formas; pero en el momento en que se active el sampling (el propio `PLAN-DE-TRABAJO.md` lo contempla como paso futuro), este dejaría de scrubbear sin que nadie lo note. |
| `src/app/global-error.tsx`, 5 rutas de `src/app/api/public/evaluations/**` | 6 sitios usan `Sentry.captureException(err)` con un `err` real de un bloque `catch` (no valores no-`Error`, a juzgar por el patrón de los 6 sitios — no se confirmó de forma exhaustiva el tipo exacto de cada `err` en este documento). | v11 adjunta stack traces por defecto a valores no-`Error` pasados a `captureException()` — si todos los `err` capturados son instancias reales de `Error` (el patrón estándar de JS/TS en un `catch`), este cambio no tiene efecto observable. | Riesgo bajo, pendiente de una confirmación puntual de los 6 sitios antes de implementar (no bloqueante). |
| `src/instrumentation-client.ts` | Usa la convención ya migrada de Next.js 15.3+/Sentry SDK 10 (reemplaza `sentry.client.config.ts`, deprecado) — comentario in situ confirma que esto ya es intencional. | Sin cambios documentados de v11 sobre esta convención de archivo. | Ya correcto, sin acción. |
| `tunnelRoute`, `disableManifestInjection` (claves deprecadas de v11) | **0 usos** en el repo (confirmado por grep). | Sin impacto. | — |
| OpenTelemetry (`skipOpenTelemetrySetup`/`enableOpenTelemetrySetup`, `SentryContextManager`, etc.) | **0 usos** de ningún símbolo de OTel custom en el repo (sin un setup propio de OpenTelemetry fuera de lo que el SDK de Sentry ya hace internamente). | v11 cambia el default de registro automático del tracer provider de OTel. | Riesgo bajo-nulo, sin un setup custom que pueda chocar — pendiente de confirmar en Preview tras el bump que las trazas (si se activa sampling) se sigan generando. |

## 4. Cambios incompatibles de mayor severidad para este repo

### 4.1 — `sendDefaultPii`/`dataCollection` (severidad alta, posible regresión de privacidad)

Este repo trata la privacidad de datos de `EvaluacionExpres` (correo, teléfono, nombre completo) como un requisito explícito y documentado (`PLAN-DE-TRABAJO.md`, `src/infra/sentryScrub.ts`). La migración a v11 **no debe tratarse como un bump mecánico de versión en este punto específico** — antes de implementar, hay que:
1. Confirmar en la documentación de la API de `Sentry.init()` de la v11 candidata si `sendDefaultPii: false` sigue siendo un alias funcional de `dataCollection` con todo en `false`, o si se ignora.
2. Si se ignora o el comportamiento no es idéntico, configurar `dataCollection` explícito con `userInfo: false`, `cookies: false`, `httpBodies: []`, `databaseQueryData: false`, `genAI: { inputs: false, outputs: false }` en los 3 archivos de configuración — replicando la intención actual de `sendDefaultPii: false`, no asumiendo que basta con dejar la clave vieja.

### 4.2 — `beforeSendTransaction` → `beforeSendSpan` (severidad alta, mismo motivo de privacidad)

El scrubbing de `scrubEventoSentry` debe migrarse explícitamente a `beforeSendSpan`, adaptando el shape del objeto recibido (`StreamedSpanJSON`: `attributes` en vez de `data`, `name` en vez de `description`). **Esta migración de código debe ir en el mismo commit que el bump de versión** — nunca como un paso posterior "para después", porque el riesgo es silencioso (sin error, sin test que lo detecte automáticamente a menos que se escriba uno nuevo específico para esto).

### 4.3 — `glob`/`minimatch` sin confirmar (severidad media, impacta la matriz de seguridad de la ronda)

Ver Sección 2. Hasta que se confirme con un `npm view`/instalación real, **no debe asumirse que este bump cierra esos 2 grupos de advisories** en ningún reporte de cierre de fase.

## 5. Inventario de usos reales en el repositorio

`sendDefaultPii` → 3 usos (los 3 configs, todos `false`). `beforeSendTransaction`/`tracesSampler`/`ignoreTransactions` → `beforeSendTransaction` en los 3 configs (scrubbing); `tracesSampler`/`ignoreTransactions` → 0 usos. `disableLogger`/`disableManifestInjection`/`tunnelRoute` (claves flat deprecadas) → 0 usos. `Sentry.captureException(`/`captureMessage(` → 6 sitios, todos `captureException` con un `err` de `catch`, 0 usos de `captureMessage`. `withSentryConfig` → 1 uso, ya desde `/config`. `skipMiddlewareUrlNormalize` → 0 usos (y de todas formas no aplica, es de Next.js no de Sentry — ver diseño de Next 16 para el renombre `middleware`→`proxy`).

## 6. Estrategia de migración propuesta (no implementada en esta ronda)

1. Confirmar el comportamiento exacto de `sendDefaultPii` en v11 (Sección 4.1) — leer el changelog/tipos publicados de la versión 11.x candidata antes de cualquier otro paso, mismo método que se usó en este documento para confirmar que `webpack.treeshake...` ya es válido en v10.78.0.
2. Migrar `beforeSendTransaction` → `beforeSendSpan` en los 3 archivos de configuración, adaptando `scrubEventoSentry` (o una variante) al nuevo shape de `StreamedSpanJSON` — con una prueba de caracterización nueva que confirme que el scrubbing sigue aplicándose, antes del bump de versión en sí si es posible (para separar el cambio de comportamiento del cambio de versión en commits distintos y revisables).
3. Confirmar o descartar el cierre del grupo `glob`/`minimatch` (Sección 2) con `npm view`/instalación aislada.
4. Bump de versión en una copia aislada (mismo patrón `git archive` + `npm ci`).
5. Validar que `next.config.ts` sigue funcionando sin cambios (ya está en la forma correcta, Sección 3) — confirmar solo que no hay un tercer cambio de shape no documentado en la parte de la guía no leída verbatim.
6. Coordinar con la migración de Next.js 16 si ambas están en vuelo (Sección 7 del diseño de Next 16).

## 7. Pruebas de aceptación propuestas

- Prueba de caracterización nueva (antes del bump) que confirme que `scrubEventoSentry` sigue redactando los campos reales (`correo`, `telefono`, `nombreCompleto`, etc.) después de migrar a `beforeSendSpan` — esta prueba debe poder fallar de forma determinística si el scrubbing deja de aplicarse, no depender de observar Sentry en producción.
- `npm run typecheck`/`npm run lint`/`npm run test` sin regresiones nuevas tras el bump.
- `npm run build` en Windows — confirmar que `withSentryConfig`/`next.config.ts` siguen funcionando sin cambios adicionales.
- Confirmación explícita y documentada de si `glob`/`minimatch` quedan resueltos tras el bump (Sección 2) — este resultado debe volcarse de vuelta a la matriz de vulnerabilidades de la Fase 1.
- Smoke test manual en un Preview con `SENTRY_TRACES_SAMPLE_RATE` temporalmente en un valor no-cero (solo en Preview, nunca en Production sin autorización separada) para confirmar en la consola de Sentry que los spans de prueba llegan ya scrubbeados — es la única forma real de validar la Sección 4.2 fuera de la prueba de caracterización de código.

## 8. Estrategia de rollback

- Rama de implementación desde `main` limpio; si la Sección 7 falla, se abandona sin fusionar.
- Si se fusiona y aparece una fuga de datos personales hacia Sentry (el riesgo real de este documento), el rollback inmediato es revertir el commit del bump — no hay estado persistente del lado de la aplicación que revertir, pero **los eventos ya enviados a Sentry con datos sin scrubbear no se pueden revertir retroactivamente** — por eso la Sección 4.2 exige la prueba de caracterización antes de cualquier bump real, no como medida posterior.
- Si solo el punto de `glob`/`minimatch` resulta no resuelto (Sección 2), eso no es motivo de rollback por sí solo — se documenta como vulnerabilidad transitiva sin solución compatible, igual que otros grupos ya identificados en la Fase 1.

## 9. Riesgo

**Riesgo global: medio-alto**, no por la mecánica de la migración en sí (gran parte ya está hecha en este repo, Sección 3) sino por el riesgo específico de privacidad de datos de la Sección 4 — un repo sin el requisito explícito de scrubbing de `EvaluacionExpres` calificaría este mismo bump como riesgo bajo-medio. Es el único de los 5 documentos de esta ronda donde el riesgo dominante es de **privacidad/cumplimiento**, no de ruptura técnica.

## 10. Tamaño estimado

**S-M.** La mayor parte de la configuración de `next.config.ts` ya está en la forma correcta de v11. El esfuerzo real se concentra en migrar el scrubbing de spans (Sección 4.2) con su prueba de caracterización, y en confirmar los dos puntos de incertidumbre documental (`sendDefaultPii`, `glob`/`minimatch`).

## 11. Orden recomendado y dependencias con otras migraciones

- **Acoplada con Next.js 16** en `next.config.ts` (Sección 3 de este documento y Sección 6 del diseño de Next 16) — coordinar si ambas están en vuelo.
- **Comparte el grupo de advisories `glob`/`minimatch` con Vitest 5** (vía `@sentry/bundler-plugins` aquí, vía `test-exclude`→`glob` en Vitest) — la matriz de Fase 1 asumía que ambas migraciones juntas cierran esos 2 grupos; este documento marca esa suposición como **no confirmada** (Sección 2) y recomienda verificarla con las dos migraciones ya implementadas en una misma rama aislada antes de dar el hallazgo por cerrado en el documento de cierre de fase (Fase 7).
- Recomendación de orden: implementar el punto 4.2 (migración de scrubbing a `beforeSendSpan`, con su prueba de caracterización) **antes** del bump de versión en sí, en el mismo PR — nunca separarlos en PRs distintos dado el riesgo de privacidad silencioso.
