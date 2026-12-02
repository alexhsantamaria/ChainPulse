---
title: Diseño de migración — Prisma 6 → Prisma 7
fecha: 2026-12-02
tipo: documento de diseño — ningún código, esquema, dependencia ni configuración fue modificado
alcance: inventario completo de configuración y uso de Prisma en el repo + mapeo contra los cambios de ruptura reales de Prisma 7, sobre `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560`
fase: Fase 3 de la ronda integral de cierre técnico autorizada el 2026-12-02 — "no implementes estos saltos mayores en esta ronda"
fuente_oficial: https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7 (guía oficial de upgrade, leída completa el 2026-12-02)
---

# Diseño — migración de Prisma 6.5.0 a Prisma 7 (versión estable aplicable)

Documento de diseño de solo lectura. No se modificó `prisma/schema.prisma`, `package.json`, `package-lock.json` ni ningún archivo de código. Prisma 6→7 queda explícitamente excluido de la PR de vulnerabilidades sin breaking changes (Fase 2) por instrucción expresa — es un salto de versión mayor completo.

## 1. Versión actual y objetivo

- Instalado: `prisma@^6.5.0` / `@prisma/client@^6.5.0` (`package.json`). Lockfile fija `prisma`/`@prisma/client`/`@prisma/config` a versiones 6.x exactas (sin reconfirmar el patch exacto en este documento — no es relevante para el diseño, sí para la implementación).
- Objetivo: la última versión estable publicada de la rama 7.x en el momento de implementar (no fijar aquí un número exacto; confirmar con `npm view prisma versions --json` al abrir la rama de implementación, como ya es el criterio establecido en la Fase 1/2 de esta misma ronda).
- Requisitos de entorno que exige Prisma 7 (página oficial): Node.js **≥20.19.0** (recomendado 22.x) y TypeScript **≥5.4.0** (recomendado 5.9.x). El CI (`ci.yml`) fija `node-version: '22'` (última 22.x) — cumple de sobra. El Mac del bridge corre `v22.23.5` — cumple. TypeScript instalado es `^5.7.0` — cumple el mínimo pero conviene subirlo junto con esta migración si Prisma 7 recomienda 5.9.x explícitamente (confirmar en el momento de implementar, no es bloqueante por sí solo).

## 2. Advisories que resuelve

Ninguno de los 19 hallazgos de la matriz de la Fase 1 está anclado a una vulnerabilidad directa de `prisma`/`@prisma/client` en sí (el grupo `@prisma/config` de esa matriz es una dependencia transitiva de versión exacta, sin CVE propio — ver Fase 1). Esta migración **no cierra ningún advisory de `npm audit` por sí sola**; su justificación es otra: Prisma anuncia en su propio CLI (capturado durante la validación de Fase 2) que `package.json#prisma` queda obsoleto y se elimina en Prisma 7 (`warn The configuration property 'package.json#prisma' is deprecated and will be removed in Prisma 7`), y Prisma 6.x es la última rama que sigue aceptando esa configuración junto con `prisma.config.ts`. La migración es de **deuda de plataforma**, no de seguridad.

## 3. Archivos y APIs afectados (inventario real de este repo)

| Archivo | Qué contiene hoy | Por qué lo toca Prisma 7 |
|---|---|---|
| `package.json` → bloque `"prisma": { "seed": "tsx prisma/seed.ts" }` | Única clave usada del bloque: `seed`. No hay `schema` ni ninguna otra clave en `package.json#prisma`. | El bloque completo queda obsoleto; `seed` se mueve a `prisma.config.ts` → `migrations.seed`. |
| `prisma/schema.prisma` (bloque `generator client`) | `provider = "prisma-client-js"` + `engineType = "client"` (ADR-0003, adenda ARM64: **ya sin motor binario nativo**, cliente TypeScript puro vía driver adapter). | `prisma-client-js` queda deprecado (se elimina en una futura release, no necesariamente en 7 mismo — confirmar en el momento de implementar); el reemplazo es `provider = "prisma-client"` + `output` **obligatorio** (hoy no se declara `output`: el cliente se genera en la ubicación default de `node_modules/@prisma/client`, confirmado por `src/infra/prisma/client.ts` que importa `from "@prisma/client"` sin ruta generada custom). |
| `prisma/schema.prisma` (bloque `datasource db`) | `url = env("DATABASE_URL")`, `shadowDatabaseUrl = env("SHADOW_DATABASE_URL")`, `directUrl = env("SEED_DATABASE_URL")`. | Los 3 campos quedan deprecados en el bloque `datasource`; se mueven a `prisma.config.ts` → `datasource.url` / `datasource.shadowDatabaseUrl`. La guía oficial no documenta un equivalente en config para `directUrl` fuera de "poner ese valor en `datasource.url` si se usaba para migraciones" — **punto a confirmar con soporte/changelog de Prisma antes de implementar**, porque este repo usa las 3 URLs con roles de Postgres distintos (`chainpulse_app` vs `neondb_owner`), no son intercambiables. |
| `src/infra/prisma/client.ts` | Ya usa `new PrismaPg({ connectionString: ... })` + `new PrismaClient({ adapter })` (driver adapter `@prisma/adapter-pg`, puro TypeScript, sin binario nativo). | **Este es el cambio de mayor impacto de Prisma 7 ("PrismaClient ahora exige un driver adapter para toda base de datos") y este repo YA lo cumple desde ADR-0003.** No se espera ningún cambio de código en este archivo específico. |
| `next.config.ts` → `outputFileTracingIncludes: { "/*": ["./node_modules/.prisma/client/**/*"] }` | Workaround documentado (comentario extenso in situ) para que Vercel empaquete `query_compiler_bg.wasm` del motor `engineType="client"`. | Si Prisma 7 cambia la ruta de salida del cliente generado (por el nuevo `output` obligatorio, p. ej. `./generated/prisma`), esta ruta de `outputFileTracingIncludes` **debe actualizarse en el mismo cambio** o el incidente real de producción de 2026-10-08 (ENOENT del `.wasm`) se repite. Es el punto de mayor riesgo operativo de esta migración completa. |
| `scripts/verificarTrazadoPrismaWasm.ts` | Verifica post-`next build` que el `.nft.json` de cada ruta incluye `query_compiler_bg.wasm`. | Debe re-ejecutarse (y posiblemente ajustar la ruta que busca) tras cualquier cambio de `output`/ubicación del cliente generado. |
| `.env.example`, scripts PowerShell de RF24 (`rf24-produccion-aplicar-migraciones-v8-bloqueado.ps1` y relacionados) | Cargan `DATABASE_URL`/`SEED_DATABASE_URL` como variables de entorno del proceso ANTES de invocar `prisma migrate deploy`/`migrate status`, explícitamente para que Prisma nunca dependa de un archivo `.env` en producción (comentario in situ: "nunca sobrescribe una variable que el PROCESO ya" tiene). | Prisma 7 **no carga `.env` automáticamente** (cambio confirmado en la guía oficial) — hay que instalar `dotenv` e importarlo explícitamente en `prisma.config.ts` si se quiere ese comportamiento. Este repo ya tiene la disciplina inversa (variables de entorno del proceso, nunca `.env`, en producción) para RF24 — compatible sin cambios en esos scripts. Para desarrollo local (`npm run dev`, `prisma:generate`, `prisma:migrate`) si hoy se depende de un `.env` real no versionado, **hace falta confirmar si existe tal `.env` local** (fuera del alcance de este bridge — el Mac no tiene acceso al `.env` real, ver ADR-0003) y si hace falta agregar `dotenv` como dependencia de desarrollo. |
| CI (`.github/workflows/ci.yml`) | `npm ci` dispara el `postinstall` (`prisma generate`) automáticamente; no se invoca `migrate dev`/`db push` en CI. | Prisma 7 elimina la auto-ejecución de `prisma generate` en `migrate dev`/`db push` — **no afecta a este CI**, que nunca llama a esos dos comandos (solo a `prisma generate` vía `postinstall`, que no cambia). |
| Variables de entorno de Prisma referenciadas en el repo | No se encontró ningún uso de `PRISMA_CLI_QUERY_ENGINE_TYPE`, `PRISMA_CLIENT_ENGINE_TYPE`, `PRISMA_QUERY_ENGINE_BINARY/LIBRARY`, `PRISMA_GENERATE_*`, `PRISMA_MIGRATE_SKIP_*` en ningún script, workflow ni `.env.example` (pendiente de una verificación grep final dedicada antes de implementar — no se hizo en este documento por no haber indicio previo de su uso). | Prisma 7 elimina esas variables; si no se usan, no hay impacto. |

## 4. Cambios incompatibles (resumen oficial, filtrado por relevancia a este repo)

1. **ESM obligatorio.** Prisma ORM 7 se distribuye como ES module. La guía pide `"type": "module"` en `package.json` y ajustes de `tsconfig.json` (`module: "ESNext"`, `moduleResolution: "bundler"`, `target: "ES2023"`, `esModuleInterop: true`). **Este es el punto de mayor incertidumbre del documento**: Next.js 15 con App Router normalmente ya opera en un modo compatible con ESM para el código de aplicación, pero forzar `"type": "module"` a nivel de todo `package.json` puede afectar a `scripts/*.ts` ejecutados con `tsx` (hay decenas de scripts operativos, varios de uso manual en producción vía PowerShell) y a la configuración de Vitest. **No implementar sin una verificación dedicada de que los ~30 scripts de `scripts/` y la suite de Vitest siguen funcionando bajo ESM puro** — esto puede by sí solo ser más grande que el resto de la migración de Prisma combinada.
2. **`prisma-client-js` → `prisma-client` + `output` obligatorio.** Ver fila correspondiente en la Sección 3. Cambia la ruta de import (`@prisma/client` → ruta generada) en potencialmente **todos los archivos que importan `@prisma/client`** — inventario pendiente de un grep dedicado `from ['"]@prisma/client['"]` antes de implementar (no se hizo en este documento; es mecánico pero puede tocar decenas de archivos, afortunadamente automatizable con una migración de imports, no lógica).
3. **Campos de `datasource` deprecados → `prisma.config.ts`.** Ver fila correspondiente. Riesgo medio por las 3 URLs con roles distintos (Sección 3).
4. **Driver adapter obligatorio.** Ya cumplido (`@prisma/adapter-pg` desde ADR-0003). Riesgo nulo.
5. **`migrate dev`/`db push` ya no ejecutan `prisma generate` automáticamente.** No afecta a este repo: ningún script ni CI depende de esa auto-ejecución (el único punto que depende de la generación automática es el `postinstall` vía `npm ci`, que no cambia).
6. **Seeding ya no corre automáticamente en `migrate dev`/`migrate reset`.** Hay que confirmar si algún flujo documentado (RF24, scripts de `seed:*`) depende de ese comportamiento automático — inventario pendiente, no se hizo en este documento.
7. **`prisma db execute`: `--schema`/`--url` eliminados; `prisma migrate diff`: varios flags `--from-url`/`--to-url`/`--shadow-database-url` eliminados.** Sin evidencia de uso de estos comandos en scripts del repo (grep pendiente de confirmación final).
8. **Variables de entorno eliminadas.** Ver fila correspondiente en la Sección 3.
9. **Métricas preview y middleware de cliente (`$use`) eliminados.** `$use(` tiene **0 usos** en este repo (confirmado por grep sobre `src` y `scripts` en este documento) — no aplica.
10. **No documentado por la página oficial:** cambios a `prisma validate`, comportamiento en Windows, binarios/engine targets más allá de las variables de entorno eliminadas. Estos tres puntos quedan como incógnitas explícitas a resolver en el entorno de Windows antes de implementar (ver Sección 9).

## 5. Inventario de usos reales en el repositorio

- `$use(` (middleware de cliente deprecado/eliminado): **0 usos** (`src`, `scripts`).
- `previewFeatures` en `prisma/schema.prisma` o `package.json`: **0 usos**.
- `engineType` en `prisma/schema.prisma`: **1 uso**, ya en `"client"` (no `"binary"`) — el estado deseado por Prisma 7, adoptado en este repo desde ADR-0003 por una razón distinta (compatibilidad ARM64), no por anticipación de esta migración.
- `new PrismaClient(` en código de aplicación: inventario pendiente de grep dedicado (`src/infra/prisma/client.ts` es el único punto confirmado en este documento — por diseño, es la única instanciación permitida fuera de `tenantClient()`, según el propio comentario del archivo y ADR-0001).
- `import ... from "@prisma/client"`: inventario pendiente de grep dedicado antes de implementar — necesario para dimensionar el cambio de ruta de import de la Sección 4.2.
- Scripts PowerShell de producción que invocan `prisma migrate deploy`/`migrate status` fijando variables de entorno explícitamente (nunca `.env`): `rf24-produccion-aplicar-migraciones-v8-bloqueado.ps1`, `rf24-post-deploy-verificacion-solo-lectura-v3.ps1`, y sus pruebas asociadas (`rf19-rf20-pruebas-revoke-create-public-v1.ps1`). Esta disciplina ya es compatible con que Prisma 7 no cargue `.env` por defecto (Sección 3).

## 6. Estrategia de migración propuesta (no implementada en esta ronda)

1. Grep de cierre de las incógnitas de la Sección 4 (`from ['"]@prisma/client['"]`, uso de `prisma db execute --schema/--url`, dependencia de auto-seed en `migrate dev`/`reset`, variables de entorno `PRISMA_*` eliminadas) — acotado, antes de abrir ninguna rama.
2. Confirmar en un entorno aislado (`git archive` + `npm ci`, mismo patrón que Fase 1/2) si Prisma 7 exige realmente `"type": "module"` para que `prisma generate`/`validate` funcionen, o si es solo una recomendación para el **código de aplicación** que consume el cliente generado — esta distinción decide si el punto 1 de la Sección 4 es bloqueante o no.
3. Migrar `prisma/schema.prisma`: `provider = "prisma-client"`, agregar `output` explícito, mover `shadowDatabaseUrl`/`directUrl`/`url` a un nuevo `prisma.config.ts`.
4. Actualizar todos los imports de `@prisma/client` a la ruta generada (mecánico, un solo commit dedicado, separable de los pasos 3 y 5).
5. Actualizar `next.config.ts` (`outputFileTracingIncludes`) y `scripts/verificarTrazadoPrismaWasm.ts` a la nueva ruta de salida del cliente — **validar explícitamente en un Preview de Vercel antes de promover a Production**, dado que el incidente de 2026-10-08 fue exactamente este tipo de fallo silencioso en build-time que solo se manifestó en producción.
6. Validar en Windows (obligatorio, no solo en el Mac): `prisma generate`, `prisma validate --schema prisma/schema.prisma`, `prisma migrate deploy` contra una base de prueba (nunca Neon real sin autorización separada), y los 3 scripts PowerShell de RF24 en modo de solo lectura/dry-run si existe esa opción.
7. Confirmar que `prisma.config.ts` no rompe la carga de variables en Vercel (que inyecta variables de entorno de plataforma, no `.env`) ni en CI (`actions/checkout` + `npm ci`, sin `.env` tampoco).

## 7. Pruebas de aceptación propuestas

- `npm run prisma:generate` y `npx prisma validate --schema prisma/schema.prisma` sin errores, en una copia aislada creada desde el commit exacto de la rama de implementación (mismo patrón de Fase 1/2).
- `npm run typecheck` sin nuevos errores atribuibles al cambio de ruta de import de `@prisma/client` (los errores TS2305 ya documentados por el bloqueo ambiental de `binaries.prisma.sh` en este bridge deben seguir siendo los únicos, y deben desaparecer si el entorno de validación sí puede descargar el engine).
- `npm run build` completo en Windows (no en el Mac, por el bloqueo de red a `binaries.prisma.sh` ya documentado) — con foco explícito en que `scripts/verificarTrazadoPrismaWasm.ts` siga confirmando el trazado del `.wasm` bajo la nueva ruta de salida.
- `npx vitest run --maxWorkers=1 --minWorkers=1` sin regresiones nuevas más allá de la lista de 27 archivos de riesgo ya identificada para la migración de Vitest 5 (independiente de esta migración, no se espera solapamiento salvo que algún mock de Prisma dependa de la ruta de import exacta de `@prisma/client`).
- Smoke test manual en un Preview de Vercel: login (la ruta que causó el incidente real de 2026-10-08), y al menos una consulta real de KPI que ejecute Prisma (confirmar que no reaparece el `ENOENT` del `.wasm`).
- Validación explícita en Windows de `prisma migrate deploy` contra una base de prueba (nunca Neon real sin autorización separada) antes de considerar esta migración lista para producción.

## 8. Estrategia de rollback

- La rama de implementación se abre desde `main` limpio; si cualquier paso de la Sección 7 falla de forma no resoluble en un tiempo acotado, la rama se abandona sin fusionar — no hay cambio de esquema ni de datos involucrado en esta migración (es un cambio de configuración/generador/cliente, no de `schema.prisma` en el sentido de modelos/migraciones SQL), así que el rollback de código es un simple "no mergear" sin pasos adicionales de base de datos.
- Si se llega a fusionar y aparece una regresión en Preview/Production (el escenario de mayor riesgo real, dado el precedente de 2026-10-08), el rollback es revertir el commit de Vercel al deploy anterior (mecanismo nativo de Vercel, "Promote to Production" sobre el deploy previo) — no requiere revertir migraciones de base de datos porque esta migración no las toca.
- `package-lock.json` y `package.json` vuelven a sus versiones 6.x anteriores con `git revert` del commit de bump si hace falta deshacer en el propio repositorio.

## 9. Riesgo

**Riesgo global: medio-alto.** Más alto que Vitest 5 o Zod 4 por tres factores concretos de este repo, no genéricos del changelog: (a) el requisito de ESM puro (`"type": "module"`) con incertidumbre real sobre su alcance exacto (Sección 4.1); (b) el cambio obligatorio de `output`/ruta del cliente generado interactúa directamente con un incidente real de producción ya ocurrido una vez por esta misma causa raíz (el `.wasm` de `engineType="client"`, Sección 3); (c) 3 URLs de base de datos con roles de Postgres distintos que deben moverse a `prisma.config.ts` sin una confirmación oficial clara de cómo tratar `directUrl` (Sección 3). Mitigantes reales: el driver adapter (el cambio de mayor impacto típico de Prisma 7 en otros proyectos) **ya está implementado** en este repo desde ADR-0003, y Node/TypeScript en CI ya cumplen los mínimos.

## 10. Tamaño estimado

**M-L.** La adopción del driver adapter (normalmente el grueso del esfuerzo de una migración a Prisma 7) ya está hecha. El esfuerzo real se concentra en: confirmar el alcance de ESM, migrar imports de `@prisma/client` (mecánico pero extenso), reconstruir `prisma.config.ts` con las 3 URLs, y re-validar el workaround de `outputFileTracingIncludes` en un Preview real de Vercel antes de promover a Production.

## 11. Orden recomendado y dependencias con otras migraciones

- **No depende** de Vitest 5, Zod 4, Next.js 16 ni @sentry/nextjs 11 para implementarse de forma aislada — es la migración más independiente de las 5.
- **Next.js 16 depende indirectamente de esta** solo en un punto: si Prisma 7 cambia la ruta de salida del cliente generado, `next.config.ts` (`outputFileTracingIncludes`) debe reflejar esa ruta — si ambas migraciones ocurren en paralelo, deben coordinarse para no dejar ese workaround desactualizado entre una y otra.
- Recomendación de orden dentro del conjunto de 5: implementar **después** de Vitest 5 y Zod 4 (las dos de menor riesgo y ya con spikes previos completos), y **antes o junto con** Next.js 16 (por la dependencia del workaround de `outputFileTracingIncludes` mencionada arriba) — nunca después de Next.js 16 sin re-validar ese punto explícitamente.
