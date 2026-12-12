# Auditoría general y registro de deuda técnica — ChainPulse, post PR #75–#78

**Fecha de verificación:** 2026-12-12

**Corte verificado:** `main@e0c88f530ac56d26dcc0db571e35f227d808cda0`

**Documentos que esta auditoría actualiza y, a partir de ahora, deja obsoletos en sus secciones de estado (se conservan sin borrar, por trazabilidad histórica — ver Sección 7):**
- `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` (corte anterior: `main@176c26d`, pre-PR #76/#77/#78)
- `plan-deuda-tecnica-2026-11-27-v3.md` (corte anterior: pre-Vitest5, pre todo este ciclo de remediación de vulnerabilidades)
- `fase1-auditoria-dependencias-2026-12-02.md` (auditoría de 19 vulnerabilidades, pre-Vitest5)
- `diseno-migracion-nextjs16-2026-12-02.md`, `diseno-migracion-prisma7-2026-12-02.md`, `diseno-migracion-sentry11-2026-12-02.md`, `fase3-orden-y-dependencias-migraciones-2026-12-02.md`, `spike-migracion-zod4-2026-11-27.md` (diseños de migración — su contenido técnico (hallazgos, riesgos) sigue vigente y se reutiliza aquí donde corresponde; lo que queda obsoleto es únicamente el estado "no ejecutado" de Zod, que ya se ejecutó)

Este documento no modifica código, dependencias, esquema de Prisma, migraciones, Neon, R2, Vercel, secretos ni datos reales. Es exclusivamente documental, conforme al alcance autorizado para esta ronda.

---

## 1. Resumen ejecutivo

Entre el corte anterior (`176c26d`, inmediatamente después de PR #75) y el corte actual (`e0c88f5`), se fusionaron tres PRs de remediación de vulnerabilidades, diseñados y validados en la ronda de auditoría de Fase 1/Fase 2 de esta serie (`auditoria-vulnerabilidades-post-vitest5-fase1-2026-12-12.md`):

| PR | Fusionado como | Contenido | Resultado en `npm audit` |
|---|---|---|---|
| #76 (S1) | merge `f0a32a2` | override `next→postcss 8.5.28` | 12 → 10 |
| #77 (S2) | merge `d8fe4de` | overrides `@sentry/nextjs→@sentry/bundler-plugins→glob 14.0.9` y `@typescript-eslint/typescript-estree→minimatch 11.0.12` | 10 → 5 |
| #78 (S4) | merge `e0c88f5` | `zod` `^3.24.0` → `^4.6.7` | 5 → 4 |

**Resultado neto: de 17 vulnerabilidades (baseline pre-Vitest5) a 4, todas en la cadena de Prisma (`@prisma/config`, `deepmerge-ts`, `effect`, `prisma`), documentadas como riesgo residual aceptado temporalmente por bloqueo upstream — no como deuda olvidada ni como trabajo pendiente de este equipo.**

Esta verificación final se ejecutó en el entorno autoritativo real de Alex (Windows, con generación completa de Prisma Client y sin conexión a Neon), lo que además **cierra definitivamente** una ambigüedad que había quedado abierta en todas las rondas de validación hechas desde el entorno sandbox de esta sesión: los ~42 errores de `tsc --noEmit` que se venían documentando como "bloqueo ambiental conocido" (stub roto de `@prisma/client` por falta de acceso de red a `binaries.prisma.sh` desde el sandbox) eran, en efecto, **puramente un artefacto de ese sandbox** — en el entorno real, con Prisma Client generado correctamente, el typecheck en frío da **exit 0**, sin ningún error. No era un defecto de código. Este punto pasa de "riesgo residual documentado" a **resuelto y cerrado**.

---

## 2. Estado verificado post PR #75–#78 (entorno autoritativo)

- **`main`:** `e0c88f530ac56d26dcc0db571e35f227d808cda0` — contiene PR #75 (Vitest 3→5), #76 (postcss), #77 (glob/minimatch) y #78 (zod 4).
- **Árbol Git:** limpio, sincronizado con `origin/main`.
- **`npm ci`:** correcto.
- **Prisma Client 6.19.3:** generado correctamente en Windows, sin conexión a Neon (confirma que el código y el schema son correctos; el bloqueo de generación visto en esta sesión era exclusivo del sandbox de red restringida).
- **ESLint:** limpio.
- **Typecheck en frío (`tsc --noEmit`, sin caché incremental):** **exit 0**. Cierra definitivamente el "bloqueo ambiental de Prisma" documentado en rondas anteriores — era del entorno sandbox, no del código.
- **Pruebas focalizadas:** 104/104.
- **Suite completa:** 259/259 archivos, 2885/2885 pruebas. (En el sandbox de esta sesión se había visto 258/259 y 2882/2882 — la diferencia es exactamente la prueba `gobernanzaVersiones.test.ts`, que dependía de un Prisma Client real y que aquí sí pasa, más el resto de la suite confirmando el mismo conteo total que ya se documentaba como estable.)
- **Build de producción:** **exit 0** — webpack, verificación de tipos, recopilación de datos y 88 páginas completados sin fallos. (En el sandbox, el build fallaba en la fase de typecheck interno de Next por el mismo bloqueo de Prisma; aquí se confirma limpio de punta a punta.)
- **`npm audit`:** 4 vulnerabilidades, severidad alta, limitadas exactamente a `prisma`, `@prisma/config`, `effect` y `deepmerge-ts`.
- **Advertencias de `jose`/Edge Runtime:** siguen presentes (son del paquete `jose`, no del build ni del código propio) — ya investigadas y clasificadas como inocuas para el uso actual de JWS de este repo (ver Sección 4.2). No se propone ningún cambio de autenticación para silenciarlas.

Esto confirma, punto por punto, exactamente el resultado que se había diseñado y validado (de forma aislada, PR por PR) durante la Fase 2 de esta serie, ahora consolidado sobre el estado real fusionado.

---

## 3. Corrección a la auditoría anterior (`adenda-auditoria-deuda-post-incremento6-2026-12-11.md`)

| Afirmación del corte anterior (`176c26d`) | Estado actualizado (`e0c88f5`) |
|---|---|
| 12 vulnerabilidades: `@prisma/config`, `@sentry/bundler-plugins`, `@sentry/nextjs`, `@sentry/webpack-plugin`, `deepmerge-ts`, `effect`, `glob`, `minimatch`, `next`, `postcss`, `prisma`, `zod` | **4 vulnerabilidades**: sólo `@prisma/config`, `deepmerge-ts`, `effect`, `prisma` — las otras 8 quedaron resueltas por PR #76/#77/#78 |
| "P2 — migraciones mayores independientes: 1. Zod 4" | **Resuelto por PR #78** — Zod 4.6.7 fusionado y validado en main, sin overrides, sin regresión. No hay evidencia de despliegue productivo verificada en esta ronda. |
| "El script `npm run typecheck` ... al desactivar el caché incremental, el typecheck real pasó" (nota sobre Windows/EPERM) | Reconfirmado y **ampliado**: en el entorno real con Prisma Client generado, el typecheck en frío da exit 0 sin ninguna de las advertencias previas — cierra el tema por completo, no sólo para ese caso puntual de Windows/EPERM |
| Next.js, Sentry y Prisma quedaban "pendientes, orden sugerido" | **Next.js**: resuelto para la vulnerabilidad de `postcss` embebido, vía override acotado (PR #76), sin necesidad de subir a Next 16 todavía. **Sentry**: *no* se sube a mayor (riesgo de seguridad real identificado — ver Sección 4.1); el problema de `glob`/`minimatch` bajo Sentry se resolvió por separado, sin tocar la versión de Sentry (PR #77). **Prisma**: sigue bloqueado, ahora con una causa raíz más precisa y verificada (Sección 5) |

---

## 4. Hallazgos que se mantienen sin cambio y no deben volver a proponerse

### 4.1 Sentry 11 — riesgo de seguridad real, no se sube a mayor

Sentry v11 reemplaza `beforeSendTransaction` por `beforeSendSpan` y puede alterar los valores por defecto de recolección de datos. El repositorio usa hoy `beforeSendTransaction` en `scrubEventoSentry` para enmascarar PII real (correo, teléfono, nombreCompleto de `EvaluacionExpres`). Subir Sentry a v11 sin migrar ese scrubbing en el mismo cambio dejaría de enmascarar PII **en silencio, sin ningún error visible**. Por esto, `@sentry/nextjs` permanece en v10 (hoy `10.78.0`); el PR #77 resolvió `glob`/`minimatch` mediante overrides acotados, sin tocar la versión mayor de Sentry. Este hallazgo sigue vigente sin cambios; no se reabre a menos que alguien diseñe y valide explícitamente la migración del scrubbing junto con la mayor de Sentry.

### 4.2 Advertencias de `jose` en Edge Runtime — inocuas, sin acción

Ya investigadas (`fase3-advertencias-jose-edge-runtime-2026-12-12.md`). El código señalado (`CompressionStream`/`DecompressionStream`, usado sólo para la rama de compresión DEFLATE de JWE) nunca se ejecuta en este repo porque `auth.config.plataforma.ts` sólo usa JWS (`SignJWT`/`jwtVerify`, nunca JWE) — jose arrastra esa rama de código sólo porque reexporta toda su superficie desde un único barrel. La advertencia es, además, un falso positivo del verificador estático de Next.js (las APIs señaladas sí existen en el Edge Runtime real). **No proponer ningún cambio de imports o de autenticación para silenciar esto** — cualquier cambio en esa superficie exigiría la batería de pruebas de login/MFA/roles de plataforma, que no está en alcance de una limpieza cosmética.

### 4.3 `isolate: false` en Vitest — rechazado con evidencia, no volver a recomendar

Probado directamente (`fase3-diseno-vitest-isolate-false-2026-12-12.md`): rompió 55 pruebas por contaminación entre archivos, 10 de ellas en el módulo más sensible del repositorio (`sessionVerification.test.ts`, verificación de sesión y revocación). El ahorro medido (~40% de tiempo de suite) no justifica el riesgo. **No se vuelve a proponer esta optimización** salvo que en el futuro alguien audite, archivo por archivo, cuáles suites son genuinamente libres de estado compartido — trabajo no iniciado y fuera de alcance de esta auditoría.

---

## 5. PR-S3 (Prisma / `effect` / `deepmerge-ts`) — bloqueado por upstream / riesgo residual aceptado temporalmente

**Clasificación explícita: bloqueado por upstream, riesgo residual aceptado temporalmente. No es deuda olvidada ni trabajo completado.**

### 5.1 Por qué no hay fix disponible hoy

Verificado contra el registro npm real: **ninguna versión de Prisma, incluida la más reciente estable (7.10.1), empaqueta `effect` por encima de `3.20.0`** — sigue dentro del rango vulnerable (`<=3.22.0`). Prisma 7 sí resuelve `deepmerge-ts` (llega a `8.0.2`), pero no `effect`, y no se puede aislar ese único sub-fix de la migración mayor completa sin introducir una combinación de versiones no probada por el propio Prisma.

**No se usan overrides forzados de `effect`** por decisión explícita: forzar una versión de `effect` por encima de la que Prisma declara internamente no está validado por Prisma y podría romper el CLI o el cliente generado de forma impredecible — el mismo tipo de riesgo silencioso que se evitó en la Sección 4.1 para Sentry, aplicado aquí a Prisma.

### 5.2 Segunda razón, independiente de la primera

Incluso si `effect` se resolviera, migrar a Prisma 7 completo exige adoptar `prisma.config.ts` y validar `prisma migrate status` contra una base de datos real — paso que requiere credenciales y autorización explícita que no corresponde otorgar en una ronda de auditoría documental.

### 5.3 Condición de reapertura

**Este PR se reabre cuando una versión estable de Prisma o de `@prisma/config` incorpore `effect > 3.22.0`.** Hasta entonces, las 4 vulnerabilidades (`@prisma/config`, `deepmerge-ts`, `effect`, `prisma`) permanecen como riesgo residual aceptado, con seguimiento periódico (sugerido: revisar en cada corte de auditoría general, o cuando Prisma publique un release notes que mencione `effect`).

### 5.4 Diseño del PR futuro, cuando se cumpla la condición

- Rama dedicada `codex/migracion-prisma7-effect-resuelto` (o nombre equivalente), separada de cualquier otro trabajo.
- Adoptar `prisma.config.ts` (diseño ya existente en `fase6-diseno-prisma-config-ts-2026-12-02.md` — sigue vigente como base de partida, revisar contra la versión de Prisma 7 vigente en ese momento).
- Validación explícitamente autorizada contra **Neon de desarrollo/staging, nunca producción**: `prisma migrate status`, generación del cliente, suite de integración.
- Validar en el mismo PR, antes de fusionar: `npm audit` confirmando que las 4 vulnerabilidades quedan en 0; suite completa; build de producción.
- No mezclar con ningún otro cambio de dependencias en el mismo PR.

---

## 6. Matriz de deuda técnica — estado consolidado

Clasificación: **Resuelto** / **Riesgo residual aceptado temporalmente** / **Pendiente funcional** / **Pendiente operativo** / **Pendiente documental** / **Descartado con evidencia**.

| # | Punto | Clasificación | PR / SHA | Evidencia | Fecha de verificación |
|---|---|---|---|---|---|
| 1 | Vitest 3 → 5 (incluye `tinypool`, `@vitest/coverage-v8`, `@vitest/mocker`, `test-exclude`) | Resuelto | #75, merge `176c26d` | `auditoria-vulnerabilidades-post-vitest5-fase1-2026-12-12.md` | 2026-12-12 |
| 2 | `next` / `postcss` embebido vulnerable | Resuelto | #76, merge `f0a32a2` | commit `8d05fc4`; `npm audit` 12→10 | 2026-12-12 |
| 3 | `@sentry/bundler-plugins` / `@sentry/webpack-plugin` / `glob` / `minimatch` (vía Sentry) | Resuelto | #77, merge `d8fe4de` | commit `9e01a14`; `npm audit` 10→5 | 2026-12-12 |
| 4 | `zod` 3 → 4 | Resuelto | #78, merge `e0c88f5` | commit `7d2889e`; `npm audit` 5→4 | 2026-12-12 |
| 5 | `@prisma/config` / `deepmerge-ts` / `effect` / `prisma` | **Riesgo residual aceptado temporalmente** | ninguno (bloqueado) | `pr-s3-prisma-bloqueo-2026-12-12.md`; condición de reapertura en Sección 5.3 de este documento | 2026-12-12 |
| 6 | Sentry 11 (mayor completa) | **Pendiente funcional**, supeditado a 4.1 | — | `diseno-migracion-sentry11-2026-12-02.md` (vigente) | 2026-12-12 |
| 7 | Next.js 16 (mayor completa) | **Pendiente funcional**, no urgente (la vulnerabilidad concreta ya se resolvió por el punto 2) | — | `diseno-migracion-nextjs16-2026-12-02.md` (vigente salvo la pregunta de postcss, ya cerrada) | 2026-12-12 |
| 8 | Advertencias `jose`/Edge Runtime | **Descartado con evidencia** (inocuo, sin acción) | — | `fase3-advertencias-jose-edge-runtime-2026-12-12.md` | 2026-12-12 |
| 9 | `isolate:false` en Vitest | **Descartado con evidencia** (rompe 55 pruebas) | — | `fase3-diseno-vitest-isolate-false-2026-12-12.md` | 2026-12-12 |
| 10 | Bloqueo ambiental de `tsc --noEmit` atribuido a Prisma Client no generado | **Resuelto** (confirmado como artefacto exclusivo del sandbox, no del código) | — | typecheck en frío, exit 0, Windows, este corte | 2026-12-12 |
| 11 | Gate legal Ley 29733 / ANPD (Tarea #58: razón social, RUC, domicilio legal, representante legal) | **Pendiente operativo** (insumo externo, no técnico) | — | `checklist-inscripcion-anpd.md`; pendiente desde 2026-09-16 | sin cambio desde la última verificación |
| 12 | Incremento 7 (Market Signals) no debe habilitarse con datos/usuarios reales | **Pendiente operativo**, condicionado al punto 11 | — | `MVP-DEFINITIVO.md` §6.6; `roadmap-core-proximos-trabajos-2026-11-05.md` | sin cambio |
| 13 | Listado curado de `PreguntaSugerida` (GET/listado) | **Pendiente funcional**, de diseño (actor, propósito, minimización de texto libre) | — | `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` §5 | sin cambio |
| 14 | Nota de reemplazo/complemento a ADR-0002 | **Pendiente documental** | — | `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` §5 | sin cambio |
| 15 | Recalcular la matriz de 209 casillas como v11 | **Pendiente documental** | — | `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` §5 | sin cambio |
| 16 | Accesibilidad transversal de los wizards KPI | **Pendiente funcional** (calidad) | — | `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` §5 | sin cambio |
| 17 | Carpeta de cuarentena Git (`_cuarentena-git-chainpulse-2026-11-27`) y locks residuales | **Pendiente operativo** (retención sugerida 2-4 semanas, sin borrado definitivo todavía autorizado) | — | `plan-deuda-tecnica-2026-11-27-v3.md` §1.3 | sin cambio desde 2026-11-27 |
| 18 | Auditoría del inventario de `git worktree` (activos, fusionados/recuperables, prunable, locked); `git worktree prune` real como paso posterior y separado | **Pendiente operativo** | — | `plan-deuda-tecnica-2026-11-27-v3.md` §1.3; el inventario actual contiene múltiples entradas `prunable` y algunas `locked` — no se fija un número sin una captura fresca | sin cambio |
| 19 | `.gitattributes` / normalización CRLF | **Pendiente documental/operativo**, diseño listo, no ejecutado | — | `plan-deuda-tecnica-2026-11-27-v3.md` §3 | sin cambio |
| 20 | DOCX de planes de deuda técnica — ¿se versiona en el repo o queda como entrega externa? | **Pendiente documental**, decisión de equipo no tomada | — | `plan-deuda-tecnica-2026-11-27-v3.md`, nota inicial | sin cambio |

**Puntos retirados de la matriz anterior por quedar completamente superados (no se listan más arriba porque ya no aplican, ni siquiera como "resuelto" — pasan a histórico puro):** pg-boss (Incremento 6, PR #72), R2 (PR #73), aceptación integral del Investigador (Incremento 6) — todos cerrados y verificados en `adenda-auditoria-deuda-post-incremento6-2026-12-11.md` §2, sin novedad en este corte; no se repiten aquí para no inflar la matriz con trabajo ya consolidado hace más de un corte.

---

## 7. Documentos que quedan obsoletos en su sección de "estado actual" (se conservan en el repositorio por trazabilidad, no se borran)

- `adenda-auditoria-deuda-post-incremento6-2026-12-11.md`: su Sección 4 ("Medición fresca del estado técnico") y su Sección 5 ("Deuda restante, reordenada") quedan reemplazadas por las Secciones 2 y 6 de este documento. El resto (Secciones 1-3, historial de pg-boss/R2/Investigador) sigue siendo la referencia correcta y no se modifica.
- `plan-deuda-tecnica-2026-11-27-v3.md`: su Sección 2b ("resto del lote sin breaking") y su Sección 4 ("Spikes Zod/Vitest") quedan completamente resueltas por PR #75 y #78 — ya no son trabajo pendiente. Sus Secciones 1 (cuarentena Git) y 3 (CRLF) **siguen vigentes sin cambio** (ver matriz, puntos 17-19).
- `fase1-auditoria-dependencias-2026-12-02.md`: superado en su totalidad por `auditoria-vulnerabilidades-post-vitest5-fase1-2026-12-12.md`, que ya corrigió sus cifras (19→17→12) y sus suposiciones (en particular, la suposición errónea de que Prisma 7 resolvía las 4 vulnerabilidades de esa cadena — corregida en esa misma auditoría y reconfirmada aquí en la Sección 5.1).

Recomendación: no eliminar ninguno de estos archivos del repositorio (son evidencia histórica de decisiones y de la evolución del estado), pero no deben consultarse ya como fuente de verdad del estado actual — ese rol lo cumple este documento hasta el próximo corte.

---

## 8. Lista priorizada de lo que realmente falta

### P0 — bloqueos de lanzamiento o seguridad

1. **Gate legal Ley 29733 / ANPD (Tarea #58).** Bloquea el Incremento 7 con datos o usuarios reales. Insumo pendiente de Alex (razón social, RUC, domicilio legal, representante legal), no de ingeniería. Sin esto, no se debe iniciar ni habilitar nada del Incremento 7 con datos reales. **Este gate no bloquea, por sí mismo, el lanzamiento general de ChainPulse ni el de la Fase 1 — su alcance se limita al Incremento 7 con datos/usuarios reales, salvo que exista otra decisión formal que amplíe ese alcance.**

No hay ningún otro bloqueo P0 de seguridad abierto: las 4 vulnerabilidades restantes (Prisma/`effect`) están clasificadas como riesgo residual aceptado, no como bloqueo activo, dado que no hay remediación disponible hoy y el riesgo real para ChainPulse ya fue evaluado como bajo en la Fase 1 de esta serie (dependencia de desarrollo/build, no expuesta en runtime de producción del lado del cliente).

### P1 — cierre funcional/operativo

1. Decidir y ejecutar la limpieza final de la cuarentena Git (`_cuarentena-git-chainpulse-2026-11-27`) y los locks residuales — pendiente desde 2026-11-27, sin plazo límite fijado pero acumulando antigüedad.
2. Auditar el inventario completo de `git worktree` (captura fresca, no la de este documento), clasificando cada entrada como activo, fusionado/recuperable, prunable o locked. `git worktree prune` real es un paso posterior y separado, a ejecutar únicamente después de demostrar que ningún worktree conserva trabajo único no fusionado.
3. PR de `.gitattributes` / normalización CRLF — diseño ya completo, sólo falta ejecutarlo.
4. Decidir si el DOCX de los planes de deuda técnica se versiona en el repo o queda como entrega externa (decisión de equipo, no técnica).

### P2 — calidad, accesibilidad y mantenimiento

1. Diseñar el listado curado de `PreguntaSugerida` (GET/listado) — actor, propósito y minimización de texto libre, antes de implementar.
2. Nota de reemplazo/complemento a ADR-0002.
3. Recalcular la matriz de 209 casillas como v11.
4. Accesibilidad transversal de los wizards KPI.

### P3 — mejoras futuras

1. Migración a Sentry 11 — sólo cuando se diseñe y valide explícitamente la migración del scrubbing de PII (`beforeSendTransaction` → `beforeSendSpan`) en el mismo cambio.
2. Migración a Next.js 16 — ya no urgente (la vulnerabilidad concreta de `postcss` se resolvió por separado); sigue siendo una mejora de superficie, no una necesidad de seguridad.
3. Migración a Prisma 7 / resolución de `effect` — supeditada a que upstream resuelva `effect > 3.22.0` (ver Sección 5.3); hasta entonces, no hay nada ejecutable de este punto.

---

## 9. Propuesta de siguiente ronda — sólo diseño, nada se implementa en esta ronda

Esta sección es una propuesta de alcance para una futura ronda de PRs pequeños e independientes. **No se implementa nada de lo siguiente en esta ronda** (instrucción explícita: primero auditoría y plan).

| PR propuesto | Alcance | Riesgo | Archivos probables | Pruebas necesarias |
|---|---|---|---|---|
| `codex/chore-gitattributes-crlf` | Agregar `.gitattributes`, restaurar 6 archivos CRLF→LF si corresponde | Bajo (diseño ya anticipa que probablemente no haya cambio de contenido, sólo el archivo nuevo) | `.gitattributes` (nuevo); los 6 archivos listados en `plan-deuda-tecnica-2026-11-27-v3.md` §3 | Lint + typecheck + suite focalizada de esos 6 archivos; suite completa si el tiempo lo permite |
| `codex/chore-limpieza-cuarentena-git` | Auditar el inventario completo de `git worktree` (captura fresca) clasificando cada entrada como activo, fusionado/recuperable, prunable o locked; con base en esa clasificación, decidir el destino de la carpeta de cuarentena Git (`_cuarentena-git-chainpulse-2026-11-27`): borrado definitivo o extensión de retención. **`git worktree prune` queda fuera del alcance de este PR** — es un paso posterior y separado, condicionado a que la auditoría demuestre que ningún worktree conserva trabajo único no fusionado | Bajo (auditoría y decisión documentadas; ninguna operación destructiva —ni prune, ni borrado de la cuarentena— se ejecuta en este PR) | Ninguno de código — sólo metadata de Git (inventario de worktrees) y la carpeta de cuarentena (fuera del árbol de trabajo) | `git worktree list` con captura fresca, clasificado entrada por entrada; `git fsck --full --unreachable --dangling` como línea base, sin ejecutar ninguna operación destructiva en este PR |
| `codex/docs-diseno-pregunta-sugerida-listado` | Diseño (no implementación) del listado curado de `PreguntaSugerida`: actor, propósito, minimización de texto libre, shape de API propuesto | Bajo (sólo documento) | Ninguno de código — documento nuevo en `docs/engineering/` | N/A (documental) |
| `codex/fix-accesibilidad-wizards-kpi` (a dimensionar) | Auditoría puntual de accesibilidad (roles ARIA, foco, contraste) de los wizards de KPI, seguida de correcciones focalizadas | Medio (toca componentes de UI compartidos; requiere pruebas de regresión visual/funcional, no sólo unitarias) | Componentes de wizard bajo `src/app/dashboard/kpis/*/page.tsx` y sus componentes compartidos | Suite completa + revisión manual con lector de pantalla o herramienta automatizada (axe/Lighthouse) antes/después |
| `codex/docs-adr-0002-nota-reemplazo` | Agregar nota de reemplazo/complemento a ADR-0002, sin reescribir la decisión original | Muy bajo (documental) | `docs/ADR/0002-*.md` | N/A (documental) |
| `codex/docs-matriz-209-casillas-v11` | Recalcular y versionar la matriz de 209 casillas como v11 | Bajo (documental, pero requiere verificar cada casilla contra el estado real del código — trabajo de auditoría, no sólo redacción) | Documento de matriz existente | Verificación cruzada contra el código real antes de publicar v11 |

Ninguno de estos PRs depende de que se resuelva el bloqueo de Prisma/`effect` (Sección 5) ni del gate legal (Sección 8, P0) — todos son ejecutables de forma independiente cuando se autoricen.

---

## 10. Alcance y limitaciones de este documento

Este documento es exclusivamente una actualización de auditoría y de registro de deuda técnica. No se modificó código, dependencias, `package.json`/`package-lock.json`, esquema de Prisma, migraciones, datos de Neon, objetos de R2, configuración de Vercel ni ningún secreto. No se ejecutó ningún comando de instalación, build o prueba contra infraestructura real durante la redacción de este documento — todas las cifras de la Sección 2 provienen de la verificación reportada por Alex desde el entorno autoritativo, y todas las cifras de las Secciones 3-6 provienen de los documentos de Fase 1/Fase 2 ya producidos y entregados en esta misma serie de trabajo, cuya evidencia (comandos ejecutados, SHAs, diffs) está documentada en sus propios archivos fuente.
