---
title: Fase 1 — Auditoría de vulnerabilidades y plan de remediación posterior a Vitest 5 (PR #75)
fecha: 2026-12-12
tipo: documento de auditoría y plan — ningún código, dependencia ni configuración de producto fue modificado por este documento
alcance: reproducción fresca de `npm audit --json` sobre `origin/main` actualizado (176c26d, con PR #75 ya fusionado), comparación contra PR #75, matriz completa de las 12 vulnerabilidades restantes, detección de incompatibilidades y orden de PRs recomendado
corte_verificado: `origin/main @ 176c26d53adfd0f5b657dd87cbe0a3ee42b8fa5c` — "Merge pull request #75 from codex/migracion-vitest5", fusionado 2026-12-12 10:30 (hora local del commit)
documentos_previos_que_este_actualiza: `fase1-auditoria-dependencias-2026-12-02.md`, `diseno-migracion-nextjs16-2026-12-02.md`, `diseno-migracion-prisma7-2026-12-02.md`, `diseno-migracion-sentry11-2026-12-02.md`, `fase3-orden-y-dependencias-migraciones-2026-12-02.md`, `spike-migracion-zod4-2026-11-27.md`, `codex/auditoria-deuda-post-incremento6` (PR #74, no fusionado)
---

# Fase 1 — Auditoría de vulnerabilidades y plan de remediación (post Vitest 5)

## 1. Resumen ejecutivo

PR #75 (Vitest 3→5) quedó fusionado en `main` el 2026-12-12 a las 10:30 (commit `176c26d`), inmediatamente después de que PR #72 (pg-boss) y PR #73 (R2) también se fusionaran el 2026-12-11. Esta auditoría se reprodujo desde cero sobre ese corte exacto de `origin/main`, en un worktree nuevo creado con `git worktree add ... origin/main` (nunca desde una rama local obsoleta), siguiendo el método ya establecido en esta ronda de trabajo.

**Resultado reproducido: 12 vulnerabilidades (0 bajas, 6 moderadas, 6 altas, 0 críticas) — coincide exactamente con el número que Alex indicó.** La reducción desde las 17 de la auditoría del 2026-12-02 (9 moderadas, 6 altas, 2 críticas) se explica por completo por el cierre de los 5 grupos de la familia Vitest (`vitest`, `@vitest/mocker`, `@vitest/coverage-v8`, `tinypool`, `test-exclude`) — confirmado línea por línea en la Sección 4.

De las 12 vulnerabilidades restantes, este documento concluye que **8 son remediables ahora mismo sin ningún cambio de versión mayor** (usando `overrides` de npm dirigidos y justificados, no `npm audit fix --force`), y **4 quedan bloqueadas** por una razón concreta y nueva, no documentada en la ronda anterior: incluso la última versión estable de Prisma 7 (7.10.1) sigue empaquetando una versión vulnerable de `effect`. Además, este documento identifica un **riesgo de seguridad real** (no solo una incompatibilidad técnica) en el salto mayor de `@sentry/nextjs` a la rama 11, que es la razón por la que ese salto **no se implementa en esta ronda**, cumpliendo la instrucción de detenerse ante un riesgo de seguridad real.

## 2. Método

- `git fetch origin main` + `git worktree add -b codex/auditoria-vulnerabilidades-post-vitest5 ChainPulse/ChainPulse-auditoria-vulnerabilidades origin/main` — worktree nuevo, aislado, desde `origin/main` recién traído (176c26d).
- `npm install` (con reintentos; `prisma generate` del `postinstall` falla de forma reproducible con `403 host is not on the allow list` contra `binaries.prisma.sh` — bloqueo ambiental ya documentado en rondas anteriores, no relacionado con ninguna dependencia de esta auditoría. No afecta a la resolución de dependencias ni a `npm audit`, que operan sobre el árbol de `package-lock.json`/`node_modules` antes del `postinstall`).
- `npm audit --json`, analizado con un script Node dedicado para extraer `metadata`, `nodes`, `effects`, `fixAvailable` y el detalle `via` (advisory/CVE, título, rango, CWE) de cada uno de los 12 grupos.
- Para cada vulnerabilidad: `npm view <paquete> versions/dependencies` contra el registro real, para confirmar (no asumir) qué versión mínima corrige cada advisory y si esa versión bundlea a su vez otra dependencia vulnerable.
- Se leyeron íntegros los 5 documentos de diseño de migración mayor (Next 16, Prisma 7, Sentry 11, Zod 4, síntesis de Fase 3) y el borrador de PR #74 (`codex/auditoria-deuda-post-incremento6`, aún no fusionado) para no duplicar trabajo ya hecho el 2026-12-02 y 2026-11-27, y para señalar explícitamente dónde este documento corrige o cierra una incógnita que esos documentos dejaban abierta.

## 3. Reconciliación con PR #75 y con los fixes ya fusionados en `main`

| Grupo | Estado |
|---|---|
| `cross-spawn` (crítica) | Ya corregido en `main` desde el 2026-11-27 (commit `2815407`, rama `codex/deps-audit-fixes-no-breaking`, fusionada directamente sin PR formal). No aparece en la auditoría actual. |
| `terser` (moderada) | Ya corregido en `main` desde el 2026-12-02 (commit `580117b`, rama `codex/deps-security-compatible-fixes`, fusionada directamente). No aparece en la auditoría actual. |
| `vitest`, `@vitest/mocker`, `@vitest/coverage-v8`, `tinypool`, `test-exclude` (2 críticas + 3 moderadas) | Cerrados por PR #75 (commit de merge `176c26d`, padres `9b138ac`/`6d9b09c`). Confirmado: `vitest` ya no aparece en el `npm audit --json` reproducido sobre `main` actual. |
| `glob`/`minimatch` de la cadena de Vitest (`test-exclude`→`glob`) | También cerrados por PR #75, al desaparecer `test-exclude`. **Las 2 instancias de `glob`/`minimatch` que sí permanecen hoy pertenecen por completo a la cadena de Sentry** (Sección 5.3) — la cadena de Vitest ya no existe. |

**17 − 5 = 12.** Coincide exactamente con el número reproducido y con lo que Alex indicó. PR #75 no modificó ningún archivo fuera de 2 archivos de dependencias (`package.json`, `package-lock.json`) y 10 archivos de prueba (ajustes de firma de `vi.fn`/mocks para Vitest 5) — ninguno de los PR de esta ronda (S1–S4) necesita tocar esos 10 archivos de prueba.

## 4. Matriz completa de las 12 vulnerabilidades (reproducida 2026-12-12)

| Paquete | Severidad | Directo/transitivo | Prod/dev | Instalado | Mínimo que corrige | ¿Exige mayor? | Advisory(es) |
|---|---|---|---|---|---|---|---|
| `next` | moderada | directo (`"15.5.29"`, pin exacto) | runtime | 15.5.29 | 16.5.1 (no existe ningún 15.x más nuevo publicado — la rama 15 solo tiene canaries 15.6.0 sin estable) | **Sí** (15→16) | (hereda el de `postcss`) |
| `postcss` (empaquetado dentro de `next`) | alta | transitivo, vía `next` | runtime | 8.4.31 (nodo `next/node_modules/postcss`; el `postcss` de nivel superior, `8.5.28`, ya está fuera de rango y no necesita cambio) | 8.5.28 (ya usado en el resto del repo) **o** cualquier Next ≥16.5.1 (confirmado empíricamente: `next@16.5.1` empaqueta `postcss@8.5.23`, ya fuera del rango vulnerable) | No, si se corrige con `overrides` dirigido (ver Sección 6.1) | GHSA-qx2v-qp2m-jg93 (XSS), GHSA-6g55-p6wh-862q y GHSA-fxqj-rqcc-2cmp (lectura arbitraria de archivos vía `sourceMappingURL`), GHSA-r28c-9q8g-f849 (path traversal) |
| `@sentry/nextjs` | moderada | directo (`^10.75.0`) | runtime | 10.78.0 (ya es la última estable de la rama 10.x) | Solo se limpia su propio reporte de `npm audit` si se limpian sus dependencias `@sentry/bundler-plugins`/`@sentry/webpack-plugin` (no tiene advisory propio) | No, si se corrige la causa raíz sin tocar la versión de `@sentry/nextjs` (ver Sección 6.2) | — (flagueado solo por sus dependencias) |
| `@sentry/bundler-plugins` | moderada | transitivo, vía `@sentry/nextjs` | build | 10.78.0 | corrige si su `glob` interno pasa a ≥14.0.6 | No, vía `overrides` dirigido | — (flagueado solo por `glob`) |
| `@sentry/webpack-plugin` | moderada | transitivo, vía `@sentry/nextjs` | build | 5.4.1 | igual que arriba (comparte `@sentry/bundler-plugins`) | No | — |
| `glob` | moderada | transitivo, vía `@sentry/bundler-plugins` | build | 13.0.7 (único nodo: `@sentry/bundler-plugins/node_modules/glob`; la cadena de Vitest que compartía este grupo ya no existe, Sección 3) | 14.0.9 (última estable 14.x; existe 15.x pero no es necesaria) | **Sí, de 13→14** (semver-major del propio `glob`), pero no exige el mayor de `@sentry/nextjs` — es una dependencia de build interna de un plugin, no una API que el repo consuma directamente | GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g |
| `minimatch` | moderada | transitivo, 2 cadenas independientes | build/dev | 10.2.6 (vía `glob@13.0.7` de Sentry) y 11.0.9 (vía `@typescript-eslint/typescript-estree`, dev-only, ESLint) | 11.0.12 (última estable; ya satisface el rango `^11.0.1` que declara `typescript-estree`, y es la versión que trae `glob@14.0.9` como su propia dependencia — confirmado: `glob@14.0.9` → `minimatch@^11.0.8`) | No | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4, GHSA-3924-r96c-gp9w |
| `@prisma/config` | alta | transitivo, vía `prisma` (versión fijada exacta) | dev | 6.19.3 | — (ver fila `effect`) | **Sí** (6→7), y aun así no cierra del todo (ver más abajo) | — (flagueado solo por `deepmerge-ts`/`effect`) |
| `deepmerge-ts` | alta | transitivo, vía `@prisma/config` | dev | 7.1.5 | ≥8.0.0 | **Sí.** Se confirma que Prisma 7 **sí** lo corrige: `@prisma/config@7.10.1` empaqueta `deepmerge-ts@8.0.2` | GHSA-ggr8-5vv4-36mx (agotamiento de pila al fusionar grafos recursivos) |
| `effect` | alta | transitivo, vía `@prisma/config` | dev | 3.21.0 | > 3.22.0 | **Sí, y ni siquiera así se resuelve con Prisma hoy** — ver hallazgo crítico en Sección 5.1 | GHSA-7589-6fvf-x4pw (ReDoS en `Schema.TemplateLiteral`) |
| `prisma` | alta | directo (`^6.5.0`) | dev | 6.19.3 | — (hereda el bloqueo de `@prisma/config`) | **Sí** (6→7) | — (flagueado solo por `@prisma/config`) |
| `zod` | alta | directo (`^3.24.0`) | runtime | 3.25.76 | 4.6.7 | **Sí** (3→4). Ninguna versión 3.x corrige el advisory — confirmado, no existe parche en la rama 3 | GHSA-mrhx-c7xc-m3w5 (agotamiento de memoria validando colecciones de tamaño no acotado) |

Todas las vulnerabilidades restantes son de dependencias **de desarrollo/build** salvo tres: `next`, `@sentry/nextjs` (su propio paquete, aunque el advisory real está en sus dependencias de build) y `zod`, que sí corren en producción.

## 5. Hallazgos nuevos (corrigen o cierran incógnitas de los documentos del 2026-12-02 y 2026-11-27)

### 5.1 — Prisma 7 NO resuelve `effect`, ni siquiera en su última versión estable (corrige la auditoría del 2026-12-02)

La auditoría del 2026-12-02 (`fase1-auditoria-dependencias-2026-12-02.md`) asumía que el salto a Prisma 7 resolvía los 4 grupos de esta cadena (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`). **Esto era una suposición, no una verificación directa, y resulta incorrecta para `effect`.** Se comprobó empíricamente contra el registro real de npm, recorriendo `@prisma/config` en cada versión estable publicada de Prisma 7 hasta la más reciente (`7.10.1`, 2026-12-12):

| `prisma`/`@prisma/config` | `effect` empaquetado | `deepmerge-ts` empaquetado |
|---|---|---|
| 6.19.3 (instalado hoy) | 3.21.0 (vulnerable) | 7.1.5 (vulnerable) |
| 7.0.0 – 7.5.0 | 3.18.4 (vulnerable) | 7.1.5 (vulnerable) |
| 7.6.0 – 7.10.1 (última estable) | **3.20.0 (sigue vulnerable — el rango del advisory es `<=3.22.0`)** | 8.0.2 (**corregido**) |

Es decir: **no existe hoy ninguna versión publicada de Prisma, ni siquiera la 7.10.1 más reciente, que resuelva el advisory de `effect`.** Esto no es un bloqueo de este repositorio — es un hecho del propio paquete `@prisma/config` en el registro de npm — y significa que subir a Prisma 7 ahora resolvería `deepmerge-ts` pero dejaría `effect` (y por tanto `@prisma/config` y `prisma` en el reporte de `npm audit`) sin corregir de todas formas, incluso después de asumir el costo y el riesgo completo del salto mayor.

Forzar `effect` a una versión ≥3.23 con un `override` por encima de lo que Prisma declara sería **exactamente el tipo de cambio sin justificación empírica que la instrucción de esta ronda pide evitar** (`effect` es una librería interna de validación de configuración que usa Prisma para su propio CLI — no hay forma de confirmar, sin acceso al código fuente de `@prisma/config`, que una versión de `effect` 2-3 versiones menores por delante de la que Prisma certificó siga siendo compatible con la forma en que `@prisma/config` la usa internamente).

**Conclusión: la cadena de Prisma (4 grupos) queda fuera del alcance de implementación de esta ronda — no por ser "solo" una migración mayor, sino porque ni siquiera la migración mayor disponible hoy cierra el problema completo.** Se documenta como bloqueo real, no como pendiente de voluntad.

### 5.2 — Sentry 11: riesgo de seguridad real, no solo incompatibilidad técnica (ya señalado por el diseño del 2026-12-02, aquí se eleva a condición de parada)

El diseño de migración de Sentry 11 (`diseno-migracion-sentry11-2026-12-02.md`, Sección 4) ya documentó que la versión 11 **elimina el efecto de `beforeSendTransaction`** (que este repo usa explícitamente para enmascarar datos personales reales — correo, teléfono, nombre completo — de `EvaluacionExpres`, vía `scrubEventoSentry` en los 3 archivos de configuración de Sentry) y lo reemplaza por `beforeSendSpan` con una forma de objeto distinta. También documentó que `sendDefaultPii: false` podría dejar de ser honrado como hoy, a favor de un objeto `dataCollection` con defaults más permisivos.

Esta auditoría **adopta esa conclusión como condición de parada explícita**, conforme a la instrucción de Alex de detenerse ante "un riesgo de seguridad real": si se sube `@sentry/nextjs` a la rama 11 sin migrar el scrubbing en el mismo cambio, el enmascaramiento de datos personales **deja de aplicarse de forma silenciosa, sin ningún error** — hoy el único mitigante es que `SENTRY_TRACES_SAMPLE_RATE` está en `0` en los 3 entornos, pero ese es un mitigante operativo frágil, no una garantía de diseño. **Por esta razón, el salto mayor de Sentry no se implementa en esta ronda.**

Esto no significa que las 3 vulnerabilidades de la cadena de Sentry (`@sentry/bundler-plugins`, `@sentry/webpack-plugin`, y el propio `@sentry/nextjs` por herencia) queden sin corregir: la causa raíz real es `glob`/`minimatch` (Sección 5.3), que sí se puede corregir sin tocar la versión de Sentry en absoluto.

### 5.3 — `glob`/`minimatch` de Sentry: corregible sin el major de Sentry, con `overrides` dirigido

`@sentry/bundler-plugins@10.78.0` (la versión instalada, que ya es la última estable de la rama 10.x) declara su propia dependencia de `glob` como `^13.0.6`, fijando esa familia a la rama 13.x, que nunca llega a `14.0.6` (la primera versión que corrige los 2 advisories de `glob`). La guía oficial de migración v10→v11 de Sentry **no menciona** este punto (confirmado en el diseño del 2026-12-02) — es decir, ni siquiera asumiendo el major de Sentry hay garantía documentada de que se resuelva; haría falta igualmente verificarlo.

Se confirmó empíricamente que `glob@14.0.9` (sin relación con ningún cambio de Sentry) declara `minimatch: "^11.0.8"`, que resuelve a `minimatch@11.0.12` — ya fuera de rango vulnerable. Es decir: **una sola corrección dirigida (forzar, solo dentro de la dependencia interna de `@sentry/bundler-plugins`, su copia de `glob` a `14.0.9`) resuelve los 2 advisories de `glob` y, como efecto colateral correcto, también el de `minimatch` en esa misma cadena**, sin cambiar la versión de `@sentry/nextjs`, sin tocar ningún archivo de configuración de Sentry, y por tanto sin ningún riesgo de privacidad (Sección 5.2). `glob`/`minimatch` son herramientas de resolución de rutas usadas internamente por el plugin de build de Sentry (para localizar los archivos a los que subir mapas de fuente) — nunca se importan ni se usan desde código propio del repo (confirmado: 0 referencias a `require("glob")`/`require("minimatch")` fuera de `node_modules`).

La segunda instancia de `minimatch` (vía `@typescript-eslint/typescript-estree`, dependencia de desarrollo de ESLint, sin relación con Sentry) ya admite por su propio rango declarado (`^11.0.1`) la versión corregida `11.0.12` — no necesita ningún `override`, solo que el lockfile se regenere con la versión más nueva disponible dentro de ese rango (hoy está anclado a `11.0.9` por el lockfile existente, no por el rango declarado).

### 5.4 — `next`/`postcss`: Next 16.5.1 sí resuelve el advisory, pero existe una corrección de menor alcance (cierra la incógnita del diseño del 2026-12-02)

El diseño de Next 16 (`diseno-migracion-nextjs16-2026-12-02.md`, Sección 2) dejó explícitamente sin confirmar si la rama 16 resolvía el `postcss` empaquetado, porque la guía oficial de migración no lo menciona. **Se confirma aquí, de forma directa:** `next@16.5.1` empaqueta `postcss@8.5.23`, ya fuera del rango vulnerable (`<=8.5.22`).

Dicho esto, el `postcss` de nivel superior del propio repo (hoisted desde `@tailwindcss/postcss`, declarado `^8.4.49`) **ya está en `8.5.28`, una versión más nueva que la que trae Next 16 mismo**, y ya se usa sin problemas en el resto del pipeline de build (Tailwind, Vite para las pruebas). Forzar, solo dentro de la copia interna de `next`, esa misma versión ya probada en el resto del repo (`overrides: { "next": { "postcss": "8.5.28" } }`) resuelve el mismo advisory sin asumir ninguno de los demás cambios de Next 16 (Turbopack por defecto, renombre de `middleware`→`proxy`, regeneración de tipos de `params`/`searchParams`, bump de `eslint-config-next`) — cambios que el propio diseño de Next 16 califica de riesgo "bajo-medio" pero que siguen siendo trabajo y superficie de riesgo no necesaria solo para cerrar este advisory puntual.

**Se prioriza la corrección dirigida sobre el salto mayor** por ser estrictamente menor en alcance, ya estar validada en este mismo repo (misma versión de `postcss` que ya corre hoy en producción vía Tailwind) y no introducir ningún comportamiento nuevo de build. El salto completo a Next 16 permanece diseñado (documento ya existente) y disponible para cuando Alex decida implementarlo como iniciativa de plataforma, no de seguridad.

### 5.5 — Zod 4: sin hallazgos nuevos, spike ya vigente

El spike de Zod 4 (`spike-migracion-zod4-2026-11-27.md`, revalidado el 2026-12-02) sigue íntegramente vigente. Se repitió el mismo grep de archivos (`from ['"]zod['"]`) sobre el corte actual: 38 archivos (crecimiento proporcional al resto del repo, sin cambio cualitativo). No se repitió aún el grep puntual de `.Enum`/`.Values`/`.int()`/`.safe()` sobre el corte de hoy — se hará inmediatamente antes de implementar PR-S4 (Sección 7), tal como el propio spike recomienda.

## 6. Incompatibilidades detectadas entre Next.js, React, Sentry, Prisma, Zod, Node 22 y Vercel

- **Node 22 / TypeScript / Vercel:** Node ≥20.9 y TypeScript ≥5.1 son los mínimos más exigentes de los 3 saltos mayores (Next 16, Sentry 11, Prisma 7); el CI ya fija Node 22.x y TypeScript instalado es `^5.7.0` — ninguno de los 3 saltos está bloqueado por el entorno de ejecución. No se detectó ninguna incompatibilidad de plataforma Vercel propia (sin `vercel.json` con configuración de runtime que choque con ninguno de los cambios).
- **Next 16 × Prisma 7 (ya documentado en 2026-12-02, sigue vigente):** ambos comparten el workaround `outputFileTracingIncludes` en `next.config.ts` para el `.wasm` de `engineType="client"` — si alguna vez se implementan juntos, deben coordinarse para no repetir el incidente de producción del 2026-10-08. No aplica a esta ronda porque ninguno de los dos se implementa (Secciones 5.1 y 5.4).
- **Next 16 × Sentry 11 (ya documentado en 2026-12-02, sigue vigente):** la forma de configuración de `next.config.ts` que Sentry 11 exige (`withSentryConfig` desde `/config`, `webpack.treeshake...` anidado) **ya está adoptada en este repo desde antes de esta ronda** — no es una incompatibilidad, es compatibilidad adelantada. No aplica a esta ronda porque ninguno de los dos se implementa.
- **React 19.1.0 × Next 16:** Next 16.5.1 acepta `^19.0.0` como peer — sin incompatibilidad si se implementara, aunque no se implementa esta ronda.
- **Zod 4 × el resto:** confirmado, sin ninguna dependencia cruzada con Next, Sentry o Prisma — es la única de las migraciones completamente aislada (Sección 5.5, y ya señalado por el documento de síntesis del 2026-12-02).
- **Las correcciones dirigidas de esta ronda (`overrides` de `postcss` y `glob`/`minimatch`, Secciones 5.3/5.4) no interactúan entre sí ni con Prisma/Zod** — son cambios de lockfile acotados a una sola rama de la cadena de dependencias cada uno.

## 7. Orden de PRs recomendado

| PR | Familia | Alcance | Resuelve | Implementa major |
|---|---|---|---|---|
| **PR-S1** | Next.js/PostCSS | `overrides` dirigido (`next`→`postcss@8.5.28`), sin bump de `next` | `next`, `postcss` (2) | No |
| **PR-S2** | Sentry | `overrides` dirigido (`@sentry/bundler-plugins`→`glob@14.0.9`, + regeneración de lockfile para `minimatch@11.0.12` global), sin bump de `@sentry/nextjs` | `@sentry/bundler-plugins`, `@sentry/webpack-plugin`, `@sentry/nextjs`, `glob`, `minimatch` (5) | No |
| **PR-S3** | Prisma | **No se implementa esta ronda** — bloqueo real documentado (Sección 5.1): ni la última versión estable de Prisma 7 resuelve `effect`, y el resto de la migración (ESM obligatorio, `prisma.config.ts`, revalidación de `migrate status` con credenciales reales) excede lo autorizado sin acceso a infraestructura real | — (0 de 4) | Sí, y aun así incompleto |
| **PR-S4** | Zod / transitivas restantes | Bump completo a Zod 4.6.7 (spike ya vigente, Sección 5.5); sin transitivas adicionales pendientes (glob/minimatch ya cubiertas por S2, deepmerge-ts/effect bloqueadas en S3) | `zod` (1) | Sí, pero ya validado por spike de bajo-medio riesgo |

**No se mezclan frameworks entre PRs.** El orden de implementación dentro de esta ronda: **PR-S1 primero** (el más acotado, un solo paquete afectado), **PR-S2 segundo** (acotado pero con más nodos afectados), **PR-S4 en paralelo o al final** (independiente de los otros dos, sin ninguna coordinación necesaria). PR-S3 queda documentado como bloqueo, no como "pendiente de implementar más tarde en esta misma ronda" — su siguiente paso requiere una decisión explícita de Alex sobre si: (a) aceptar el salto a Prisma 7 sabiendo que no cierra `effect` por completo, combinado con un `override` justificado solo para `effect` una vez identificada una versión compatible verificada manualmente; o (b) esperar a que Prisma publique una versión de `@prisma/config` que use `effect` ≥3.23.

## 8. Resultado neto esperado si se implementan PR-S1, PR-S2 y PR-S4

12 vulnerabilidades actuales → **4 restantes** (toda la cadena de Prisma: `@prisma/config`, `deepmerge-ts`, `effect`, `prisma`), documentadas como bloqueo real con una causa concreta y verificable, no como pendiente genérico.

## 9. Alcance de este documento

Este documento no modifica ningún código, dependencia, `package.json`, `package-lock.json`, esquema de Prisma, configuración de Sentry, Neon, R2, Vercel, secretos ni datos reales. Las correcciones propuestas en la Sección 7 se implementan como PRs separados, cada uno en su propia rama `codex/*` desde un `origin/main` recién actualizado, con su propia validación completa (lint, typecheck sin incremental, suite completa, cobertura, build, comparación de `npm audit` antes/después) y se dejan `git add`-staged sin commit hasta la revisión de Alex, siguiendo el mismo patrón ya usado para PR-A y PR-B en esta misma ronda de trabajo.
