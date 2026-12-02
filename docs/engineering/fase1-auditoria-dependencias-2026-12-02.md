# Fase 1 — Línea base y auditoría de dependencias

**Fecha:** 2026-12-02
**SHA de `main` / `origin/main` (idénticos, árbol limpio):** `5f4cf1c0bb3647e523914a4357626372d3b31560`
**Método:** copia aislada creada con `git archive 5f4cf1c... | tar -x`, nunca desde el `node_modules` del checkout autoritativo. `npm ci --no-audit --no-fund --ignore-scripts`: **OK**, exit 0, 792 paquetes instalados.

## 1. Estado de `npm ls --depth=0`

Sin paquetes `invalid` ni `UNMET`. 6 paquetes `extraneous`, todos del mismo origen: variantes opcionales de plataforma del binario WASM de `sharp` (dependencia opcional de `next`) — `@emnapi/core`, `@emnapi/runtime`, `@emnapi/wasi-threads`, `@img/sharp-wasm32`, `@napi-rs/wasm-runtime`, `@tybys/wasm-util`. Causa: la restricción de borrado de este puente de dispositivo impide que `npm` complete la limpieza de variantes de plataforma no usadas (se ve literalmente en los `npm warn cleanup ... EPERM` del log de `npm ci`). **No es un problema real del árbol de dependencias del proyecto** — es un artefacto ambiental de este entorno, reproducible de forma idéntica en cualquier copia aislada nueva.

## 2. `npm audit --json` — línea base reconfirmada

```
19 vulnerabilidades: 10 moderadas, 6 altas, 3 críticas
937 dependencias (294 prod, 516 dev, 170 optional, 52 peer)
```

Coincide exactamente con el conteo y los 19 grupos que me diste. Matriz completa:

| Paquete (grupo de audit) | Severidad | Instalado | Raíz que lo introduce | Mínimo que corrige | ¿Cabe en el rango actual? | ¿Exige cambiar `package.json`? | ¿Exige mayor? | dev/runtime |
|---|---|---|---|---|---|---|---|---|
| `cross-spawn` | **crítica** | 7.0.6 | `eslint` (directo, `^9.17.0`) **y** `@vitest/coverage-v8` → `test-exclude` → `glob` → `foreground-child` (transitivo) | 7.1.2 | **Sí** — ambos padres declaran `^7.0.6` | No | No | dev |
| `terser` | moderada | 5.51.2 | `@sentry/nextjs` (directo, `^10.75.0`) → `@sentry/bundler-plugins` → `webpack` → `minimizer-webpack-plugin`; también `vitest` → `vite` (peerOptional) | 5.51.4 | **Sí** — declarado `^5.51.0` / `^5.16.0` | No | No | dev (build) |
| `@prisma/config` | alta | 6.19.3 | `prisma` (directo, `^6.5.0`) — versión **fijada exacta** por `prisma`, no controlable aparte | próxima estable de `prisma` que la fije más arriba | No | Sí (bump de `prisma`) | **Sí** (6→7) | dev |
| `deepmerge-ts` | alta | 7.1.5 | `@prisma/config@6.19.3` (versión fijada exacta, `7.1.5`) | ≥8.0.0, vía nueva versión de `@prisma/config` | No | Sí (bump de `prisma`) | **Sí** (indirecto) | dev |
| `effect` | alta | 3.21.0 | `@prisma/config@6.19.3` (versión fijada exacta, `3.21.0`) | >3.22.0, vía nueva versión de `@prisma/config` | No | Sí (bump de `prisma`) | **Sí** (indirecto) | dev |
| `prisma` | alta | 6.19.3 | directo, `^6.5.0` | 7.10.1 (última estable; 8.x solo existe como `-dev`/`-rc`) | No | Sí | **Sí** (6→7) | dev |
| `@sentry/nextjs` | moderada | 10.78.0 | directo, `^10.75.0` — **10.78.0 ya es la última 10.x estable que existe** | 11.x (próxima estable ≥11.18.0) | No | Sí | **Sí** (10→11) | runtime |
| `@sentry/bundler-plugins` | moderada | 10.78.0 | `@sentry/nextjs` + `@sentry/webpack-plugin` (ambos fijan `glob@^13.0.6` internamente) | requiere `@sentry/nextjs` 11.x | No | Sí (indirecto) | **Sí** (indirecto) | build |
| `@sentry/webpack-plugin` | moderada | 5.4.1 | `@sentry/nextjs` (directo) | requiere `@sentry/nextjs` 11.x | No | Sí (indirecto) | **Sí** (indirecto) | build |
| `glob` | moderada | 10.5.0 (cadena Vitest) **y** 13.0.7 (cadena Sentry) | dos cadenas independientes: `@vitest/coverage-v8`→`test-exclude` **y** `@sentry/bundler-plugins` | se limpia solo si se migran **ambas** familias (Vitest 5 **y** Sentry 11) | Parcial | Sí (indirecto) | **Sí** | dev/build |
| `minimatch` | moderada | 3 instancias (9.0.9 / 10.2.6 ×2) | mismas dos cadenas que `glob` | igual que `glob` — requiere ambas migraciones | Parcial | Sí (indirecto) | **Sí** | dev/build |
| `next` | moderada | 15.5.29 (pin exacto, sin `^`) | directo | 16.5.0 | No | Sí | **Sí** (15→16) | runtime |
| `postcss` (instancia de `next`) | alta | 8.4.31 (empaquetado DENTRO de `next`, fijo) | `next@15.5.29` | se resuelve solo con `next` 16.x | No | Sí (indirecto) | **Sí** (indirecto) | runtime |
| `test-exclude` | moderada | 7.0.2 | `@vitest/coverage-v8` (directo, `^3.0.0`) | se resuelve con Vitest 5 | No | Sí (indirecto) | **Sí** (indirecto) | dev |
| `tinypool` | **crítica** | 1.1.1 | `vitest` (directo, `^3.0.0`) | se resuelve con Vitest 5 | No | Sí (indirecto) | **Sí** (indirecto) | dev |
| `@vitest/mocker` | moderada | 3.2.7 | `vitest` (directo) | se resuelve con Vitest 5 | No | Sí (indirecto) | **Sí** (indirecto) | dev |
| `@vitest/coverage-v8` | moderada | 3.2.7 | directo, `^3.0.0` | 5.1.2 (salta la 4.x) | No | Sí | **Sí** (3→5) | dev |
| `vitest` | **crítica** | 3.2.7 | directo, `^3.0.0` | 5.1.2 (salta la 4.x) | No | Sí | **Sí** (3→5) | dev |
| `zod` | alta | 3.25.76 | directo, `^3.24.0` | 4.6.7 | No | Sí | **Sí** (3→4) | runtime |

**Nota sobre `postcss` en el nivel superior:** la instancia *top-level* `postcss@8.5.28` (hoisted desde `@tailwindcss/postcss`, declarado `^8.4.49`) **ya está fuera del rango vulnerable** (`<=8.5.22`) y no requiere ningún cambio. La única instancia vulnerable es la que `next` empaqueta internamente de forma fija (`8.4.31`), que solo se resuelve subiendo `next`.

## 3. Clasificación pedida

- **Correcciones compatibles y no disruptivas (2 de 19):** `cross-spawn` 7.0.6→7.1.2 (crítica) y `terser` 5.51.2→7.1.2→5.51.4 (moderada). Ninguna requiere tocar `package.json`; ambas caben en los rangos ya declarados por sus padres.
- **Actualizaciones mayores que requieren migración (17 de 19, agrupadas en 4 familias):**
  1. **Vitest 3→5** (salta la 4.x): resuelve `vitest`, `@vitest/mocker`, `@vitest/coverage-v8`, `tinypool`, `test-exclude`, y la instancia de `glob`/`minimatch` de esa cadena (7 grupos).
  2. **Prisma 6→7** (`prisma`, `@prisma/client`, `@prisma/adapter-pg`): resuelve `prisma`, `@prisma/config`, `deepmerge-ts`, `effect` (4 grupos).
  3. **Next.js 15→16**: resuelve `next` y su `postcss` empaquetado (2 grupos).
  4. **@sentry/nextjs 10→11**: resuelve `@sentry/nextjs`, `@sentry/bundler-plugins`, `@sentry/webpack-plugin`, y la instancia de `glob`/`minimatch` de esa cadena (3 grupos, más contribuye a limpiar del todo `glob`/`minimatch` junto con Vitest).
  5. Además, **Zod 3→4** (1 grupo), independiente de las anteriores.
- **Vulnerabilidades transitivas sin solución compatible:** ninguna queda huérfana — las 17 restantes caen todas dentro de una de las 4 migraciones mayores de arriba; no hay ningún grupo sin camino de corrección identificado.
- **Falsos positivos / avisos sin efecto en runtime de producción:** ninguno de los 19 es falso positivo. Sí hay diferencia de exposición real: `eslint`, `vitest` y toda su cadena, `terser`, `@sentry/bundler-plugins`/`webpack-plugin` son herramientas de build/test (nunca se ejecutan en el runtime de producción desplegado); `next`, `@sentry/nextjs` (su SDK runtime), `zod` y `prisma`/`@prisma/client` sí corren en producción.
- **Dev vs runtime:** marcado en la última columna de la matriz.

## 4. `npm audit fix --dry-run` — resultado y por qué se descarta como insumo directo

Se ejecutó sobre la misma copia aislada. Propuso **136 líneas de cambio**, de las cuales **~130 son ruido de variantes de binarios nativos por plataforma** (`@unrs/resolver-binding-*`, `@tailwindcss/oxide-*`, `@node-rs/argon2-*`, `lightningcss-*`, `@sentry/cli-*`, `@next/swc-*`, `fsevents`, `@napi-rs/lzma-*`) que npm intenta añadir para *todas* las plataformas soportadas (Windows, Linux glibc/musl, Android, FreeBSD, etc.) cada vez que resuelve el árbol de dependencias opcionales, sin relación con ninguna vulnerabilidad ni con nuestra plataforma real. Esto **no es el mismo síntoma de "árbol desincronizado"** que describiste (la copia es byte-exacta desde `git archive`, recién instalada) — es un comportamiento inherente de `npm` con dependencias opcionales multiplataforma — pero coincide en la forma (cientos de líneas de ruido), así que lo descarté como insumo directo tal como pediste, y me quedé solo con los cambios reales y no relacionados a plataforma:

```
change terser 5.51.2 => 5.51.4
change cross-spawn 7.0.6 => 7.1.2
```

Ningún otro paquete (sentry, glob, minimatch, prisma, vitest, zod, next, effect, deepmerge-ts, test-exclude, tinypool) recibió una propuesta de cambio real sin `--force` — confirma de forma independiente que los 17 grupos restantes genuinamente no tienen un fix compatible con los rangos declarados hoy en `package.json`.

## 5. Plan de PR (separados, pequeños, reversibles)

1. **PR de Fase 2** — `codex/deps-security-compatible-fixes`: bump puntual de `cross-spawn` y `terser` dentro del lockfile (sin tocar `package.json`). Resuelve 1 crítica + 1 moderada.
2. **Diseño Fase 3.1** — Vitest 3→5 (no implementar todavía).
3. **Diseño Fase 3.2** — Prisma 6→7 (no implementar todavía).
4. **Diseño Fase 3.3** — Next.js 15→16 (no implementar todavía).
5. **Diseño Fase 3.4** — @sentry/nextjs 10→11 (no implementar todavía).
6. **Diseño Fase 3.5** — Zod 3→4 (no implementar todavía).

Ninguna rama de actualización mayor fue creada en esta fase, conforme a la instrucción.
