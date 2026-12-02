---
title: Diseño de migración — Next.js 15.5.29 → Next.js 16
fecha: 2026-12-02
tipo: documento de diseño — ningún código, dependencia ni configuración fue modificado
alcance: inventario completo de configuración y uso de Next.js en el repo + mapeo contra los cambios de ruptura reales de Next.js 16, sobre `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560`
fase: Fase 3 de la ronda integral de cierre técnico autorizada el 2026-12-02 — "no implementes estos saltos mayores en esta ronda"
fuente_oficial: https://nextjs.org/docs/app/guides/upgrading/version-16 (guía oficial, lastUpdated 2026-11-18, leída completa el 2026-12-02)
---

# Diseño — migración de Next.js 15.5.29 a Next.js 16

Documento de diseño de solo lectura. No se modificó `next.config.ts`, `package.json`, `package-lock.json` ni ningún archivo de código. Next.js 15→16 queda explícitamente fuera de la PR de vulnerabilidades sin breaking changes (Fase 2) — es un salto de versión mayor.

## 1. Versión actual y objetivo

- Instalado: `next@"15.5.29"` — **pin exacto, sin caret**, en `package.json`.
- Objetivo: la última versión estable de la rama 16.x en el momento de implementar (confirmar con `npm view next versions --json` al abrir la rama, mismo criterio que el resto de esta ronda).
- Requisitos de Next 16 (guía oficial): Node.js **≥20.9.0** (CI ya usa '22' — cumple), TypeScript **≥5.1.0** (instalado `^5.7.0` — cumple), navegadores Chrome/Edge/Firefox 111+ y Safari 16.4+ (sin relevancia para este backend/SaaS interno salvo que algún usuario final use un navegador más viejo — fuera del alcance de este documento). React 19.2 (canary) recomendado para App Router — instalado `^19.1.0`, revisar si hace falta bump explícito al implementar.

## 2. Advisories que resuelve

- **El advisory de `postcss` (moderado, rango vulnerable `<=8.5.22`) que afecta a la instancia interna de `next`** (`next@15.5.29` embebe `postcss@8.4.31`) **NO está confirmado como resuelto por la guía oficial de migración** — la página de upgrade no menciona `postcss` en ningún punto (verificado explícitamente por el agente de investigación que leyó la página completa). Esto **contradice la suposición de la matriz de Fase 1**, que asumía que el salto a Next 16 "cierra" ese advisory. **Antes de implementar, hay que confirmarlo de forma directa**: `npm view next@<versión 16.x candidata> dependencies --json` y/o instalar esa versión en una copia aislada y correr `npm ls postcss` para ver qué versión queda embebida dentro de `next`. Si Next 16 sigue embebiendo una versión vulnerable de `postcss`, este advisory **no se resuelve con esta migración** y queda como vulnerabilidad transitiva sin solución compatible disponible (igual que hoy).
- Ningún otro advisory de la matriz de Fase 1 depende de `next` directamente.

## 3. Archivos y APIs afectados (inventario real de este repo)

| Área | Estado actual en este repo | Impacto de Next 16 |
|---|---|---|
| `next.config.ts` — webpack custom | **No existe** una clave `webpack:` a nivel de Next (la única clave `webpack:` presente está anidada dentro de las opciones de `withSentryConfig`, que es un objeto de configuración del plugin de Sentry, no de Next). | Turbopack pasa a ser el default de `next dev`/`next build`; como no hay config `webpack` custom de Next, **no hay conflicto** — no se espera el error de build que la guía advierte para proyectos con `webpack` custom. |
| `next.config.ts` — `outputFileTracingIncludes` | Presente, nivel superior (no bajo `experimental`), documentado extensamente in situ (workaround del incidente real de 2026-10-08, ver diseño de Prisma 7). | La guía no menciona cambios a esta clave en Next 16. Sigue siendo necesaria **mientras Prisma siga usando `engineType="client"`** — coordinar con la migración de Prisma 7 (que puede cambiar la ruta de salida del cliente generado) antes de dar esta clave por estable. |
| `src/middleware.ts` | Archivo nombrado `middleware.ts` (no `proxy.ts`), exporta `{ auth }` envuelto y un `matcher: ["/activar-mfa", "/dashboard/:path*", "/plataforma/:path*"]`. Corre explícitamente en el **Edge runtime** (comentario in situ: "el Edge runtime no soporta el driver de Postgres"). | Next 16 renombra `middleware` a `proxy`, pero la guía dice explícitamente: **"si tu middleware usa el runtime edge, mantén el archivo `middleware`"**. Este repo cae exactamente en ese caso documentado — **no haría falta renombrar el archivo**, pero sí confirmar que Next 16 sigue soportando el nombre legado `middleware.ts` con runtime edge sin warnings bloqueantes (no documentado explícitamente más allá de esa frase; confirmar en un entorno aislado antes de implementar). |
| `params`/`searchParams` async | **48 archivos** ya usan `params: Promise<...>`/`searchParams: Promise<...>` (grep `params:\s*Promise<\|searchParams:\s*Promise<` sobre `src`). **0 archivos** usan la forma sincrónica vieja (`{ params }: { params: { ... } }`, grep específico sin resultados). | **Ya migrado por completo** — este repo adoptó la API async de `params`/`searchParams` desde antes de esta ronda (probablemente ya con Next 15). Riesgo nulo en este punto, el más citado de la guía oficial. |
| `cookies()`/`headers()`/`draftMode()` | Único uso real en código de aplicación: `src/infra/auth/sessionPlataforma.ts:120` → `const almacen = await cookies();` (ya `await`-eado). El otro hit del grep es un comentario de test, no código real. | Ya cumple el requisito de Next 16 (estas APIs deben ser `await`-eadas). Riesgo nulo. |
| `next/image` | **0 usos** en `src/` (confirmado por grep). No hay clave `images:` en `next.config.ts`. | Ninguno de los cambios de default de `next/image` (TTL de caché, `qualities`, bloqueo de IPs locales, `remotePatterns` vs `domains`) aplica — el repo no usa este componente. |
| ESLint | `eslint.config.mjs` (flat config, ya formato ESLint 9). `eslint: "^9.17.0"`, `eslint-config-next: "^15.5.0"`. El script `lint` llama a `eslint .` directamente — **nunca a `next lint`** (confirmado, 0 referencias a `next lint` en `package.json` ni en `.github/`). | `next lint` y la opción `eslint` de `next.config.ts` se eliminan en Next 16 — **no afecta a este repo**, que ya no depende de ninguno de los dos. Sí hace falta bump de `eslint-config-next` a `^16.x` (mecánico, dependiente del propio bump de `next`). ESLint 9 ya cumple el mínimo que exige `eslint-config-next@16`. |
| Rutas paralelas (`@carpeta`) | **0 directorios** `@*` bajo `src/app` (confirmado por `find`). | El requisito de Next 16 de un `default.js` explícito en cada slot paralelo no aplica — el repo no usa este patrón. |
| `scroll-behavior: smooth` (CSS) | **0 usos** en el repo (confirmado por grep). | El cambio de comportamiento de scroll de Next 16 (ya no fuerza el override de CSS) no tiene nada que revertir — riesgo nulo, cosmético. |
| `revalidateTag(tag)` sin segundo argumento | **0 usos** (confirmado por grep `revalidateTag\(`). | La deprecación (exige `revalidateTag(tag, 'max')`) no aplica — el repo no usa cache tags todavía. |
| `@sentry/nextjs` + `withSentryConfig` | Ver documento de diseño de Sentry 11 — dependencia cruzada directa (Sección 6). | — |
| `next.config` cargado dos veces en dev (`'dev' in process.argv`) | **0 usos** de ese patrón en `next.config.ts` ni en la config de Sentry pasada a `withSentryConfig` (confirmado por lectura directa del archivo completo). | Sin impacto — el repo no depende de ese comportamiento legado. |

## 4. Cambios incompatibles (resumen oficial, filtrado por relevancia a este repo)

1. **Turbopack como default.** Sin config `webpack` custom de Next → riesgo nulo (Sección 3).
2. **APIs async obligatorias (`cookies()`, `headers()`, `draftMode()`, `params`, `searchParams`).** Ya cumplido al 100% (Sección 3) — el único punto de la guía con mayor cobertura de riesgo en otros proyectos es, en este repo, **ya trabajo hecho**.
3. **`middleware` → `proxy`.** Caso documentado explícitamente de excepción (Edge runtime) — este repo lo cumple sin cambios, pendiente solo de confirmación práctica (Sección 3).
4. **`next/image` defaults.** No aplica, 0 usos.
5. **Remociones (`next lint`, `serverRuntimeConfig`/`publicRuntimeConfig`, `amp`, `experimental.dynamicIO`/`useCache`, `unstable_rootParams`, `experimental_ppr`).** Inventario pendiente de un grep final dedicado a cada una antes de implementar — no se encontró evidencia de uso de ninguna en los greps ya hechos para otras secciones de este documento, pero no se hizo el grep específico de cada símbolo (`serverRuntimeConfig`, `publicRuntimeConfig`, `unstable_rootParams`, `experimental_ppr`) — **pendiente, acotado**.
6. **Postcss embebido en `next` — advisory NO confirmado como resuelto.** Ver Sección 2. Este es el hallazgo más importante de este documento para la matriz de seguridad general de la ronda: **no asumir que Next 16 cierra ese advisory sin verificarlo primero**.
7. **`cacheLife`/`cacheTag` estables (sin prefijo `unstable_`).** Sin uso de ninguno de los dos en el repo (sin grep dedicado — inferencia de que el repo no usa Next Cache Components todavía, dado que tampoco usa `revalidateTag`).

## 5. Inventario de usos reales en el repositorio

Resumen de los greps ejecutados directamente sobre `main @ 5f4cf1c`: `params:\s*Promise<`/`searchParams:\s*Promise<` → 48 archivos; forma sincrónica vieja → 0; `cookies()`/`headers()`/`draftMode()` → 1 archivo real (`sessionPlataforma.ts`, ya `await`-eado); `next/image` → 0; `images:` en config → 0; `webpack:` a nivel Next → 0 (el único hit es dentro de las opciones de Sentry); `turbopack` → 0; rutas `@carpeta` → 0; `scroll-behavior` → 0; `revalidateTag(` → 0; `next lint` → 0.

## 6. Dependencias entre migraciones

- **@sentry/nextjs 11 y Next.js 16 están acopladas en un punto concreto**: el `next.config.ts` actual ya importa `withSentryConfig` desde `@sentry/nextjs/config` (no desde `@sentry/nextjs` a secas) y ya usa la forma anidada `webpack: { treeshake: { removeDebugLogging: true }, automaticVercelMonitors: false }` — ambas son, según el propio paquete `@sentry/nextjs@10.78.0` (confirmado extrayendo sus tipos publicados), las formas **ya no deprecadas** que la migración a Sentry v11 pide adoptar. Es decir: **la parte de la migración de Sentry v11 que toca a `next.config.ts` ya está hecha en este repo, antes incluso de hacer el bump de versión.** Ver documento de diseño de Sentry 11, Sección 3, para el detalle completo.
- **Prisma 7 y Next 16 comparten el workaround `outputFileTracingIncludes`** (Sección 3 de este documento y Sección 3 del diseño de Prisma 7) — si se implementan en paralelo, coordinar para no dejar esa ruta desactualizada entre una y otra.
- Next 16 **no depende** de Vitest 5 ni de Zod 4 para implementarse.

## 7. Estrategia de migración propuesta (no implementada en esta ronda)

1. Cerrar las incógnitas puntuales de la Sección 4.5 (grep dedicado de `serverRuntimeConfig`, `publicRuntimeConfig`, `unstable_rootParams`, `experimental_ppr`) — acotado.
2. **Confirmar de forma directa y antes de cualquier otro paso** si la versión 16.x candidata resuelve o no el advisory de `postcss` embebido (Sección 2) — esto puede cambiar la prioridad relativa de esta migración dentro del conjunto de 5.
3. En una copia aislada (mismo patrón `git archive` + `npm ci` de Fase 1/2): correr `npx @next/codemod@canary upgrade latest` y revisar el diff generado antes de aceptarlo — no aplicar codemods a ciegas sobre el checkout autoritativo.
4. Ejecutar `npx next typegen` para regenerar los tipos de `PageProps`/`LayoutProps`/`RouteContext` y confirmar que no aparecen errores de tipo nuevos más allá de los ya documentados (bloqueo ambiental de Prisma en este Mac).
5. Confirmar en un entorno aislado que `src/middleware.ts` (sin renombrar a `proxy.ts`, por la excepción de Edge runtime) sigue funcionando sin warnings bloqueantes.
6. Bump de `eslint-config-next` a la versión `^16.x` correspondiente (mecánico).
7. Coordinar el paso de `outputFileTracingIncludes` con la migración de Prisma 7 si ambas están en vuelo al mismo tiempo (Sección 6).

## 8. Pruebas de aceptación propuestas

- `npm run typecheck` sin nuevos errores más allá del bloqueo ambiental ya documentado (Prisma/`binaries.prisma.sh` en este Mac).
- `npm run lint` sin nuevas advertencias atribuibles al bump (separar de las 5 advertencias preexistentes ya conocidas, Fase 6).
- `npm run test` (Vitest) sin regresiones nuevas.
- `npm run build` en Windows (no en el Mac, por el bloqueo de red ya documentado) — confirmar explícitamente que Turbopack-por-defecto no rompe el build y que `scripts/verificarTrazadoPrismaWasm.ts` sigue pasando.
- Smoke test manual en un Preview de Vercel: login, navegación por `/dashboard`, `/plataforma` y al menos una ruta protegida por `middleware.ts`, para confirmar que el middleware en Edge runtime sigue funcionando sin renombrar a `proxy.ts`.
- Confirmación explícita y documentada de si el advisory de `postcss` queda o no resuelto tras el bump (Sección 2) — este resultado debe volcarse de vuelta a la matriz de vulnerabilidades de la Fase 1.

## 9. Estrategia de rollback

- Rama de implementación abierta desde `main` limpio; si cualquier paso de la Sección 8 falla, se abandona sin fusionar.
- Si se fusiona y aparece una regresión en Preview/Production, rollback vía "Promote to Production" del deploy anterior en Vercel (mismo mecanismo que el diseño de Prisma 7) — no hay migraciones de base de datos involucradas en este cambio.
- El workaround de `outputFileTracingIncludes` debe quedar documentado con su estado anterior (la línea exacta de este documento, Sección 3) para poder revertirlo de forma aislada si solo ese punto falla tras el bump, sin tener que revertir el resto de la migración de Next.

## 10. Riesgo

**Riesgo global: bajo-medio.** La mayoría de los puntos de ruptura más citados de Next 16 (APIs async, `next/image`, rutas paralelas, `next lint`) ya están resueltos o no aplican a este repo por diseño previo. El riesgo real se concentra en dos puntos específicos de este proyecto, no genéricos del changelog: (a) la incertidumbre sobre si el advisory de `postcss` embebido realmente se resuelve (Sección 2) — si no se resuelve, cambia el valor de seguridad de esta migración, no su viabilidad técnica; (b) la coordinación del workaround `outputFileTracingIncludes` con la migración de Prisma 7, dado el precedente real de incidente en producción por este mismo mecanismo.

## 11. Tamaño estimado

**S-M.** Gran parte de los cambios de ruptura más grandes de Next 16 (APIs async) ya están implementados en este repo. El esfuerzo real es de verificación (confirmar el estado del advisory de `postcss`, confirmar que `middleware.ts` sigue siendo válido sin renombrar) más el trabajo mecánico de bump y regeneración de tipos.

## 12. Orden recomendado

Ver Sección 6 para las dependencias cruzadas con Prisma 7 y @sentry/nextjs 11. Dentro del conjunto de 5 migraciones de esta ronda, Next.js 16 debería implementarse **junto con o inmediatamente después de** @sentry/nextjs 11 (por la configuración ya compartida en `next.config.ts`, Sección 6) y **coordinado explícitamente** con Prisma 7 si ambas están en vuelo (por `outputFileTracingIncludes`). No tiene dependencia técnica real con Vitest 5 ni Zod 4.
