# Auditoría y actualización de deuda técnica — ChainPulse (verificada contra `main` real)

**Fecha del informe:** 2026-12-11
**SHA auditado (origin/main, HEAD del árbol de trabajo aislado usado para toda la verificación dinámica):** `4b26d97aa0b52854db5a504368ba98d60b7670ce` (commit de merge, 2026-12-07, "Merge pull request #71 from alexhsantamaria/codex/incremento6-10-aceptacion-investigador")
**Método:** árbol de trabajo (`git worktree`) nuevo y aislado, creado en modo `--detach` directamente sobre `origin/main` después de `git fetch origin main`, sin tocar ningún checkout, rama, stash ni carpeta de cuarentena existente. Todas las validaciones dinámicas (`npm install`, `tsc`, `lint`, `test`, `build`, `npm audit`) corrieron exclusivamente dentro de ese árbol aislado. Las lecturas de archivos del repositorio (`git show`, `grep`, `cat`, `find`) se hicieron tanto en el árbol aislado como, de solo lectura, en el checkout principal (para confirmar `git status`, stash y la carpeta de cuarentena sin moverlos).

**Documentos del 2026-12-09 que este informe reemplaza en sus cifras** (quedan como antecedente histórico, no como fuente de verdad):
- `chainpulse/deuda-tecnica-chainpulse-2026-12-09.md`
- `chainpulse/auditoria-diseno-general-proyecto-2026-12-09.md`

**Hallazgo metodológico previo, importante para leer el resto de este informe:** el repositorio real ya contiene, en `docs/engineering/` y `docs/ADR/` (no solo en el Project "Bigdevelopment"), una ronda completa de auditoría y diseño de dependencias fechada **2026-12-02/03** ("Fase 1 a Fase 8"), posterior a los planes de deuda técnica del 24/27-11 y anterior a los dos documentos del 09-12. Esa ronda del repositorio **no estaba reflejada en los documentos del Project que yo había audítado el 09-12** (no aparecían en la lista de fuentes que usé entonces). Este informe la incorpora como fuente primaria porque vive dentro del propio repositorio y es más reciente y más rigurosa (usó `git archive` + `npm ci --ignore-scripts` + `npm audit fix --dry-run` real) que mis propias cifras del 09-12. Donde mis hallazgos de hoy (ejecutados de forma independiente, sin leer antes esa ronda) coinciden con ella, lo marco como corroboración cruzada; donde corrijo una clasificación mía anterior a partir de ella, lo digo explícitamente.

---

## 0. Resumen ejecutivo (para no leer las 5 secciones si solo hace falta la foto completa)

- **npm audit bajó de 27 (24-27/11) a 19 (02/12) a 17 hoy (11/12)** — la baja de 19→17 corresponde exactamente a la Fase 2 de la ronda del 02/12 (`cross-spawn` + `terser`, 1 crítica + 1 moderada) ya fusionada a `main`. Las 17 restantes requieren, sin excepción, uno de 5 saltos mayores ya diseñados (Vitest 5, Prisma 7, Next.js 16, Sentry 11, Zod 4) pero **ninguno implementado**.
- **Los 10 KPIs tienen pipeline completo (persistencia + API + UI) hoy en `main`.** Esto corrige la cifra "4/10" de mis propios documentos del 09-12, que ya estaba desactualizada en esa fecha (la Fase 4 del 02/12 ya lo había confirmado, y yo no la había leído).
- **PR10 (Incremento 6, aceptación investigador) está fusionado en `main`.** El estado "comiteado pero no publicado" del 09-12 quedó resuelto.
- **Confirmado, independientemente y por código: el bootstrap de pg-boss (`scripts/bootstrapPgBoss.ts`) NO crea las dos colas de Investigación** (`construir-dataset-version`, `generar-exportacion-investigacion`) — coincide exactamente con el hallazgo que reportaste de la última aceptación.
- **Confirmado, independientemente y por código: `PreguntaSugerida` sigue sin endpoint GET/listado**, solo `POST`.
- **`next build` no terminó dos veces seguidas (170s y 160s) dentro del tiempo disponible por llamada de este puente al equipo** — se quedó en fase de compilación sin generar `BUILD_ID`. No hay evidencia de que sea un fallo real de build; es una limitación del entorno de esta sesión, no del código. Recomiendo que confirmes el build en tu máquina o en CI.
- **ADR-0002 sigue sin nota de reemplazo** por `MVP-DEFINITIVO.md` §§15-17 (confirmado contra el archivo real del repositorio, `docs/ADR/0002-alcance-escalonado-end-to-end.md`, no solo contra la copia del Project).
- **La matriz de 209 casillas sigue sin v11** (última versión: v10, 2026-10-21, 7 semanas desactualizada y ahora 8 semanas al día de hoy).
- **El gate legal (Tarea #58 — razón social/RUC/domicilio legal, ANPD/Ley 29733) sigue bloqueado, sin ningún avance documentado** desde 2026-09-16 (87 días). No encontré ninguna actualización posterior a la del 24-11 en ningún documento del Project ni del repositorio. No afirmo ningún avance que no esté documentado.
- **No afirmo que R2 o la descarga firmada hayan pasado** la última aceptación — tal como indicaste, R2 dev rechazó `PutObject` con `Unauthorized`, y la limpieza terminó correctamente sin objeto creado.

---

## 1. Verificación inicial

### 1.1 Raíz, rama, HEAD y estado del checkout principal

Comando: `git -C ChainPulse status --porcelain --branch` (sobre el checkout principal del Mac, **sin modificarlo**)

```
## codex/incremento6-08-descarga-firmada
?? _cuarentena-git-chainpulse-2026-11-27/
```

- **Exit code: 0.**
- El checkout principal **no está en `main`**, está en la rama `codex/incremento6-08-descarga-firmada` (HEAD `582dd467ff0b90fd1d47f57781a3b2d8704fbd15`, 2026-12-06).
- Único cambio sin confirmar: la carpeta `_cuarentena-git-chainpulse-2026-11-27/`, **sin seguimiento (`??`)**, **no tocada** en esta sesión (ni movida, ni eliminada, ni abierta su contenido salvo para listarlo). Nota: su contenido real (subcarpetas fechadas 2026-12-04/05 con respaldos de commits bloqueados, dos `.tar.gz`) **no coincide con la cuarentena de locks/`tmp_obj_*` del 27-11** que describían los planes de deuda técnica anteriores — son carpetas de respaldo ad hoc de operaciones de commit pasadas. Queda exactamente como estaba; esta discrepancia de nombre/contenido se reporta como hallazgo documental en la Sección 6, no se resuelve aquí.

Comando: `git -C ChainPulse stash list`

```
stash@{0}: WIP on incremento4-pr1-resultados-kpi-visibles: 4dbf8e9 Merge pull request #27 ...
```

- **Exit code: 0.** Stash intacto, no tocado.

### 1.2 `main` actualizado desde `origin/main`

Comando: `git -C ChainPulse fetch origin main`

- **Exit code: 0.** `origin/main` avanzó `0baaf0b..4b26d97`.

Comando: `git -C ChainPulse log -1 --format="%H %ci %s" origin/main`

```
4b26d97aa0b52854db5a504368ba98d60b7670ce 2026-12-07 14:14:43 -0500 Merge pull request #71 from alexhsantamaria/codex/incremento6-10-aceptacion-investigador
```

### 1.3 Copia aislada

Comando: `git -C ChainPulse worktree add --detach ChainPulse-auditoria-v2-main origin/main`

- **Exit code: 0** (con 2 advertencias benignas `unable to unlink .../maintenance.lock` y `.../HEAD.lock` — ver Sección 2.4).
- Resultado: nuevo árbol de trabajo en modo *detached HEAD* sobre `4b26d97a...`, ubicado en `ChainPulse/ChainPulse-auditoria-v2-main` (anidado dentro de la carpeta `ChainPulse` por cómo resolvió `-C` la ruta relativa — inocuo, no se movió para no escribir de más).
- **Ningún checkout existente, rama, stash ni la carpeta de cuarentena fueron tocados** para crear ni usar esta copia.
- **No se hizo staging, commit, push, ni se abrió PR en ningún momento de esta auditoría.**
- **No se conectó a Neon, R2 ni Vercel** — los hallazgos de la Sección 3 sobre R2/pg-boss/Neon son de código y configuración estática, o son los hechos que tú reportaste de la última aceptación (incorporados como dados, no reproducidos).
- **No se ejecutaron migraciones, seeds ni datos reales** en ningún momento.

Confirmación final de HEAD al cierre de la auditoría (`git rev-parse HEAD` + `git status --porcelain --branch` en el árbol aislado):

```
4b26d97aa0b52854db5a504368ba98d60b7670ce
## HEAD (no branch)
```

Limpio, sin cambios — el árbol aislado nunca recibió una escritura de código, solo instalación de dependencias y, al final, el propio archivo de este informe (ver Sección 7).

---

## 2. Deuda técnica reauditada

### 2.1 `npm audit` completo (incluye devDependencies), 2026-12-11

Comando: `npm audit --json` (dentro del árbol aislado, después de `npm install --no-audit --no-fund`)

**Resultado: 17 vulnerabilidades — 9 moderadas, 6 altas, 2 críticas.** (Exit code de `npm audit`: distinto de cero — esto es el comportamiento normal de la herramienta cuando existen vulnerabilidades, no un fallo de comando.)

Evolución documentada, de más antigua a más reciente:

| Fecha | Vulnerabilidades | Fuente |
|---|---|---|
| 2026-11-24 | 16 (6 mod, 8 alta, 2 crít.) — **medición con `--omit=dev`, subestimada** | `plan-deuda-tecnica-2026-11-24.md` |
| 2026-11-27 | 27 (14 mod, 9 alta, 4 crít.) — medición corregida, con dev incluido | `plan-deuda-tecnica-2026-11-27*.md` |
| 2026-12-02 | 19 (10 mod, 6 alta, 3 crít.) | `docs/engineering/fase1-auditoria-dependencias-2026-12-02.md` (repositorio) |
| 2026-12-11 (hoy) | **17 (9 mod, 6 alta, 2 crít.)** | esta auditoría |

La baja de 19→17 corresponde **exactamente** a los dos paquetes que la Fase 2 del 02-12 resolvió sin cambio mayor (`cross-spawn` 7.0.6→7.1.2, crítica; `terser` 5.51.2→5.51.4, moderada) — confirmado porque ninguno de los dos aparece ya en el listado de hoy, y porque esa rama (`codex/deps-security-compatible-fixes`, commit `580117b`) está documentada como fusionada a `main` en la actualización de cierre del 2026-12-03 (`fase8-checklist-aceptacion-operacion-lanzamiento-2026-12-02.md`, Sección 6).

**Detalle de los 17 restantes, por paquete** (todos corroborados contra `npm audit --json` de hoy):

| Paquete | Severidad | dev/runtime | Camino de corrección |
|---|---|---|---|
| `next` | moderada | **runtime** | Mayor: `next@15.5.29 → 16.5.1` |
| `postcss` (empaquetado dentro de `next`) | alta | runtime (vía next) | Se resuelve solo subiendo `next` |
| `zod` | alta | **runtime** | Mayor: `zod@3.25.76 → 4.6.7` |
| `@sentry/nextjs` | moderada | **runtime** | Mayor: `@sentry/nextjs@10.x → 11.x` |
| `@sentry/bundler-plugins` | moderada | build (dev) | Se resuelve con Sentry 11 |
| `@sentry/webpack-plugin` | moderada | build (dev) | Se resuelve con Sentry 11 |
| `vitest` | **crítica** | dev | Mayor, salta la 4.x: `vitest@3.x → 5.1.2` |
| `tinypool` | **crítica** | dev | Se resuelve con Vitest 5 |
| `@vitest/coverage-v8` | moderada | dev | Se resuelve con Vitest 5 |
| `@vitest/mocker` | moderada | dev | Se resuelve con Vitest 5 |
| `test-exclude` | moderada | dev | Se resuelve con Vitest 5 |
| `glob` | moderada | dev/build (dos cadenas: Vitest y Sentry) | Se resuelve solo si se migran **ambas** familias |
| `minimatch` | moderada | dev/build (mismas dos cadenas) | Igual que `glob` |
| `prisma` | alta | dev (CLI) | Mayor: `prisma@6.x → 7.x` |
| `@prisma/config` | alta | dev | Fijado por `prisma`; se resuelve con Prisma 7 |
| `deepmerge-ts` | alta | dev | Fijado por `@prisma/config`; se resuelve con Prisma 7 |
| `effect` | alta | dev | Fijado por `@prisma/config`; se resuelve con Prisma 7 |

**Corrección sobre mi propio borrador previo de esta misma sesión:** antes de leer `docs/engineering/fase1-auditoria-dependencias-2026-12-02.md`, había clasificado tentativamente `deepmerge-ts` y `effect` como corregibles de forma independiente y no disruptiva. Es **incorrecto**: ambos quedan fijados a versiones exactas por `@prisma/config`, que a su vez los fija `prisma@6.19.3` — no tienen rango propio en `package.json` y no se mueven sin subir Prisma a la rama 7.x. La ronda del 02-12 lo verificó con `npm audit fix --dry-run` real (sin `--force`) sobre una copia `git archive` limpia, y mi propio `npm audit --json` de hoy es consistente con esa conclusión (ninguno de los dos aparece con `fixAvailable` independiente). **No quedan vulnerabilidades corregibles hoy sin un salto mayor** — las 2 únicas que lo eran (`cross-spawn`, `terser`) ya se corrigieron.

**Clasificación pedida (a/b/c/d):**

**(a) Correcciones no disruptivas disponibles ahora:** ninguna. Las dos únicas que existían (`cross-spawn`, `terser`) ya están en `main`.

**(b) Actualizaciones mayores (ruptura), agrupadas en 5 familias, ya diseñadas en `docs/engineering/` pero no implementadas:**
1. **Vitest 3→5** (salta la 4.x) — resuelve 5 grupos (`vitest`, `tinypool`, `@vitest/coverage-v8`, `@vitest/mocker`, `test-exclude`) + contribuye a `glob`/`minimatch`. Diseño: `spike-migracion-vitest5-2026-11-27.md`.
2. **Prisma 6→7** — resuelve 4 grupos (`prisma`, `@prisma/config`, `deepmerge-ts`, `effect`). Diseño: `diseno-migracion-prisma7-2026-12-02.md`.
3. **Next.js 15→16** — resuelve 2 grupos (`next`, `postcss` empaquetado). Diseño: `diseno-migracion-nextjs16-2026-12-02.md`.
4. **@sentry/nextjs 10→11** — resuelve 3 grupos (`@sentry/nextjs`, `@sentry/bundler-plugins`, `@sentry/webpack-plugin`) + contribuye a `glob`/`minimatch`. Diseño: `diseno-migracion-sentry11-2026-12-02.md`. **Alerta funcional documentada en ese diseño:** el *scrubbing* de PII vía `beforeSendTransaction` se rompe silenciosamente en Sentry 11 si no se migra antes a `beforeSendSpan` — severidad alta, no solo una actualización mecánica.
5. **Zod 3→4** — resuelve 1 grupo (`zod`), independiente de las otras cuatro. Diseño: `spike-migracion-zod4-2026-11-27.md`.

`glob`/`minimatch` solo quedan completamente limpios si se migran **ambas** familias (Vitest 5 y Sentry 11) — una sola de las dos deja residuo.

**(c) Vulnerabilidades solo de tooling (sin exposición en runtime de producción):** toda la cadena de Vitest (`vitest`, `tinypool`, `@vitest/coverage-v8`, `@vitest/mocker`, `test-exclude`), `@sentry/bundler-plugins` y `@sentry/webpack-plugin` (solo build), `prisma` CLI + `@prisma/config` + `deepmerge-ts` + `effect` (herramienta de desarrollo — `@prisma/client`, el paquete que sí corre en producción, no aparece en ningún aviso), y la porción de `glob`/`minimatch` que vive exclusivamente en esas cadenas.

**(d) Vulnerabilidades con exposición real en runtime:** `next` (el framework servido en producción), `zod` (validación en rutas de API en tiempo de ejecución), `@sentry/nextjs` (SDK de errores que corre en producción). `postcss` se clasifica como expuesto solo indirectamente (va empaquetado dentro de `next`, nunca se ejecuta por sí solo en producción, pero viaja en el mismo bundle).

### 2.2 Versiones actuales confirmadas (contra `origin/main:package.json`)

| Paquete | Versión instalada | Rango declarado |
|---|---|---|
| Next.js | `15.5.29` | pin exacto, sin `^` |
| Prisma (`prisma` + `@prisma/client`) | `6.19.3` (CLI) / `^6.5.0` | `^6.5.0` |
| Sentry (`@sentry/nextjs`) | `10.78.0` | `^10.75.0` |
| Zod | `3.25.76` | `^3.24.0` |
| Vitest | `3.2.7` | `^3.0.0` |
| Vite | `7.3.8` | — |
| Node.js (CI/entorno) | `22.x` | — |

El salto de Next.js a `15.5.29` (la versión ya parcheada contra el advisory anterior) **ya está ejecutado y fusionado** — pero un advisory más nuevo cubre casi todo el rango `9.3.4-canary.0 – 16.3.0-preview.10`, por lo que vuelve a aparecer como vulnerable y exige un salto mayor nuevo a la rama 16.x. No es un retroceso: es un advisory distinto y posterior al que motivó el parche anterior.

### 2.3 Baseline de typecheck (Prisma Client generado solo en la copia aislada)

Comando: `npm install --no-audit --no-fund` → éxito de la instalación; el *postinstall* (`prisma generate`) **falla** al intentar descargar el binario del motor:

```
Error: Failed to fetch sha256 checksum at https://binaries.prisma.sh/.../schema-engine.sha256 - 403 host is not on the allow list
```

Reintento con `PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1 npx prisma generate`: **mismo resultado** (403 en el binario real), pero `node_modules/.prisma/client/index.d.ts` sí se escribe. Verificado con `grep -c "DatasetVersion\|EstadoDatasetVersion\|FinalidadConsentimiento" node_modules/.prisma/client/index.d.ts` → **0 coincidencias** (el archivo real tiene 110 líneas y 8 exports frente a los 63 modelos de `schema.prisma`) — es un **cliente Prisma degradado/stub**, no uno funcional. Esta es la misma limitación de red de este entorno ya documentada en `claude/lecciones-aprendidas.md` del propio proyecto (bloqueo de `binaries.prisma.sh` en esta sandbox), no un problema del código del repositorio.

Comando: `rm -f tsconfig.tsbuildinfo && npx tsc --noEmit`

- **Exit code: 2. 42 errores** (`TS7006` implícito-any ×16, `TS2305` miembro no exportado ×12, `TS2694` namespace sin miembro ×7, `TS2339` propiedad inexistente ×4, `TS2571` objeto `unknown` ×2, `TS2345` tipo de argumento ×1).
- Los 18 archivos con error revisados **rastrean, sin excepción, a valores tipados por Prisma** (parámetros `tx` de transacción, campos de modelo, imports de enum) que el stub degradado no puede resolver: páginas de dashboard de KPIs, pruebas de integración de `fillRate`/`otif`, `persistir.ts` de `tiempoDecision`/`tiempoRecuperacion`, `gobernanzaVersiones.ts`, la ruta pública de resultado de evaluación.
- **Conclusión, con la salvedad explícita que corresponde:** esta cifra es consistente con los baselines "ambientales" ya documentados en sesiones anteriores (~42-44 errores), y no con una regresión real. No pude re-verificar cada una de las 42 líneas una por una contra un cliente Prisma real (imposible en este entorno, por el bloqueo de red), así que esto es una inferencia bien fundada, no una certeza absoluta — queda como riesgo residual documentado, no como hecho cerrado.

### 2.4 Locks, `tmp_obj_*`, worktrees, fsck, cuarentenas (solo lectura; nada movido, eliminado ni restaurado)

- `find .git/objects -maxdepth 1 -name "tmp_obj_*" | wc -l` → **0** (eran 379 en los planes de 27-11; su desaparición no se investigó más a fondo porque hacerlo implicaría tocar objetos git, fuera del alcance de "solo lectura").
- `find .git/worktrees -iname "*.lock"` → **vacío**. El lock histórico de `ChainPulse-pr4-bypass-preview` referido en documentos anteriores ya no está.
- Único lock presente hoy: `.git/objects/maintenance.lock` (0 bytes, fecha de hoy) — **efecto colateral de los propios `git fetch`/`git worktree add` de esta sesión**, no pudo autolimpiarse por la restricción de borrado del puente al dispositivo (`Operation not permitted` al hacer `unlink`). **No se movió ni se eliminó**, conforme a la instrucción.
- `git fsck --full --unreachable --dangling`: **exit code 0.** 700 líneas `unreachable` (árboles/blobs/commits sueltos, coherente con ramas de trabajo pasadas, no corrupción), 0 líneas `dangling`. Grep dirigido a `error|missing|corrupt|broken` sobre la salida: **sin coincidencias**. **No hay corrupción detectada.**
- Worktrees existentes (listados, ninguno tocado salvo el nuevo aislado): `ChainPulse` (principal, rama de Incremento 6), `ChainPulse-pr4-bypass-preview` (podable, `gitdir` apunta a ubicación inexistente), `chainpulse-baseline-main-pr1` (bloqueado, SHA antiguo `9d4ba0c`), `ChainPulse-fix-hallazgos-siembra`, `ChainPulse-fix-next-security-15.5.29`, `ChainPulse-incremento6-07-exportacion`, `ChainPulse-incremento6-09-ui-investigador`, `ChainPulse-incremento6-10-aceptacion-investigador`, `ChainPulse-pr-a-tercer-corte-acciones-origen` (bloqueado), un worktree con ruta Windows podable, y el nuevo `ChainPulse-auditoria-v2-main` (este informe).
- `_cuarentena-git-chainpulse-2026-11-27/` — ver Sección 1.1 y Sección 6: existe, no se tocó, su contenido no coincide con lo que su nombre sugiere.

### 2.5 `.gitattributes` / CRLF / configuración Git

`git show origin/main:.gitattributes`: idéntico a lo que se había propuesto en el documento del 09-12 — `* text=auto eol=lf`, `*.bat`/`*.cmd` → `crlf`, declaraciones binarias para `.docx/.png/.jpg/.jpeg/.ico/.pdf`. **Ya está fusionado y vigente en `main`.**

Los 6 archivos señalados como reintroducidos con CRLF en el documento del 09-12 (`src/infra/kpis/estadoVisualizacion.ts` y 5 más), verificados vía `git show origin/main:<archivo> | file -`: todos reportan como texto plano, sin mención de terminadores CRLF. **El problema está resuelto en `origin/main`.**

`core.autocrlf`/`core.eol` locales en el Mac: sin definir (vacíos) — ya no es relevante, porque `.gitattributes` normaliza a nivel de repositorio independientemente de la configuración local de cada máquina.

### 2.6 Lint, tests y build

**Lint** (`npm run lint`, que ejecuta `eslint .`): **exit 0, limpio**, sin advertencias ni errores.

**Tests** (`timeout 170 npm run test -- --reporter=dot`, en primer plano — ver nota metodológica abajo): completó en 140,25s.

```
2 failed test files | 255 passed (257 total)
1 failed test | 2849 passed (2850 total)
```

Exit code: distinto de cero (Vitest sale con código 1 cuando hay al menos una prueba fallida — comportamiento esperado de la herramienta, no un fallo de ejecución del comando en sí).

Las 2 fallas, ambas ya documentadas como no atribuibles a código:
1. `src/infra/rf20/__tests__/gobernanzaVersiones.test.ts` — suite completa falla con `@prisma/client did not initialize yet` — mismo fallo ambiental del cliente stub (Sección 2.3), ya documentado como "no es una regresión" en `entrega-pr7-exportacion-r2-2026-12-06.md`.
2. `src/app/api/public/evaluations/[id]/complete/__tests__/route.test.ts` — una prueba con `Test timed out in 5000ms` (contención de CPU en este entorno bajo ejecución completa de la suite), ya documentada como intermitente en sesiones anteriores.

*Nota metodológica:* un primer intento en segundo plano (`nohup ... & disown`) **no sobrevivió** a la llamada que lo originó en este puente al dispositivo del usuario — el proceso quedó matado sin resultado utilizable. Se resolvió ejecutando en primer plano con un reporter silencioso (`--reporter=dot`) y un `timeout` interno, dentro del presupuesto de una sola llamada.

**Build** (`npm run build`, es decir `next build`): **no concluyente, dos intentos, ambos agotados por tiempo (170s y 160s) sin completar.** El segundo intento, con salida redirigida a archivo, muestra que el proceso ni siquiera superó la fase de detección de *workspace root* / advertencia de lockfiles múltiples antes de ser cortado — se quedó en `buildStage: "compile"` sin generar `BUILD_ID` ni manifiestos. No hay ninguna señal de error de código (ni de Prisma, ni de tipos, ni de ninguna ruta) en la salida capturada — es, con alta probabilidad, una limitación de tiempo/IO de este puente remoto al Mac (cada llamada tiene un límite de ~170-180s) frente a un build completo de ~140 rutas, no un fallo real del proyecto. **Recomiendo verificar el build en tu máquina directamente o en CI de GitHub Actions**, donde no existe esa restricción de tiempo por llamada.

---

## 3. Estado funcional

### 3.1 Los 10 KPIs

**Corrección de una cifra propia del 09-12:** aquel documento afirmaba "4/10 KPIs con pipeline completo" (OTIF, Fill Rate, Cobertura, OTIF Proveedor), con los 6 restantes (Stockout, Lead time, Variabilidad de lead time, Tiempo de detección/decisión/recuperación) como "solo motor". **Esa cifra ya estaba desactualizada el propio 09-12** — la Fase 4 de la ronda del repositorio (`fase4-auditoria-estructural-10-kpis-2026-12-02.md`, 2026-12-02) ya había confirmado estructuralmente los 10/10, y mi verificación de hoy lo corrobora de forma independiente:

- Los 10 KPIs tienen carpeta propia en `src/infra/kpis/<kpi>/` (confirmado: `otif`, `otifProveedor`, `fillRate`, `stockout`, `cobertura`, `leadTime`, `variabilidadLeadTime`, `tiempoDeteccion`, `tiempoDecision`, `tiempoRecuperacion`, más `historico/`/`acciones/` compartidos).
- Los 10 tienen página de dashboard en `src/app/dashboard/kpis/<kpi-kebab>/`.
- Los 10 tienen ruta de API en `src/app/api/kpis/<kpi-kebab>/`.
- Los 6 que antes se consideraban "solo motor" tienen `persistir.ts` + `declarar.ts` reales y sustanciales (no stubs): Stockout (315+373 líneas), Lead time (120+335), Variabilidad de lead time (100+256), Tiempo de detección (77+74), Tiempo de decisión (89+59), Tiempo de recuperación (95+66), cada uno con 1-2 archivos `__tests__`.
- **Capacidad deliberadamente nula, documentada:** solo `ObservacionKpi` (genérico/compartido), `ObservacionOtifProveedor` y `ObservacionCobertura` existen como modelos Prisma dedicados (`grep -E "^model Observacion" prisma/schema.prisma`); los 6 KPIs "nuevos" persisten a través de la tabla genérica `ObservacionKpi` — **es el patrón de diseño ya establecido del proyecto, no una omisión.**
- **Deuda no bloqueante, ya documentada por la Fase 4/8 del repositorio, que sigue pendiente hoy:** solo 7/10 KPIs tienen suite de pruebas automatizada propia; los 3 de incidentes (Tiempo de Detección/Decisión/Recuperación) no tienen ninguna. Pendiente de decisión tuya sobre si esto bloquea un cierre formal o se acepta como deuda conocida.
- **Pendiente de ejecución real, nunca hecho:** el guion de prueba manual de 5 secciones contra un Preview real autenticado (`fase4-guion-prueba-manual-10-kpis-2026-12-02.md`) — necesita URL y sesión que esta auditoría no tiene ni debe generar.

### 3.2 Incremento 6 / PR10 y Investigación

- **PR10 (aceptación investigador) confirmado fusionado en `origin/main`** — commit de merge `4b26d97a...`, PR #71.
- **`PreguntaSugerida` — confirmado, solo `POST`, sin GET/listado.** `grep -n "^export async function\|^export function" src/app/api/question-suggestions/route.ts` → únicamente `export async function POST(request: Request)`, línea 35. Búsqueda adicional (`listarPreguntasSugeridas`, `findMany` sobre el modelo) en todo `src`: **sin coincidencias.** El vacío documentado en PR9 sigue exactamente igual hoy.
- **pg-boss / bootstrap — confirmado, coincide con tu hallazgo observado.** `scripts/bootstrapPgBoss.ts` solo llama `boss.createQueue(COLA_PURGA_HUELLA_ORIGEN)` y `boss.createQueue(COLA_IMPORTACION_CSV, { policy: "exclusive" })`. **No crea** `COLA_CONSTRUCCION_DATASET` (`"construir-dataset-version"`, definida en `src/infra/investigacion/construccionDatasetJob.ts:24`) ni `COLA_GENERACION_EXPORTACION` (`"generar-exportacion-investigacion"`, definida en `src/infra/investigacion/exportacionDatasetJob.ts:68`). El propio encabezado del script documenta que este mismo patrón de fallo ya ocurrió antes con `COLA_IMPORTACION_CSV` ("nunca la había creado"). Esto confirma de forma independiente, por código, el hallazgo que reportaste de la última aceptación.
- **Rama Neon schema-only con `pgboss.version` vacío:** no encontré ningún tratamiento automatizado de este caso en el código ni en la documentación del repositorio (`grep -rniE "pgboss\.version|schema-only"` sobre código y docs: sin coincidencias). No hay ningún runbook ni lógica defensiva que detecte un esquema `pgboss` recién creado/vacío y lo inicialice — la recreación manual que tuviste que hacer en la aceptación es, hasta donde pude verificar, el único camino existente hoy. Esto es un hallazgo nuevo de robustez, no documentado antes en ninguno de los planes que revisé.
- **Configuración R2 esperada para `research/exports/*`:** `src/infra/storage/r2.ts` y `src/infra/investigacion/almacenamientoExportacion.ts` exigen, vía `leerVariableObligatoria()` (lanza excepción si falta), las variables `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, más `R2_ENCRYPTION_KEY_ACTIVA`/`_ID`/`R2_ENCRYPTION_KEYS_ANTERIORES`. El prefijo de clave esperado es `research/exports/` (constante `PREFIJO_EXPORTACIONES_INVESTIGACION`). **No verifiqué ni intenté verificar esto contra R2 real** — no afirmo que R2 ni la descarga firmada hayan pasado, tal como indicaste. Nota de contexto relevante (del `fase8-checklist-aceptacion-operacion-lanzamiento-2026-12-02.md`, Sección 6): la credencial de R2 de **Production** fue rotada y el flujo CSV revalidado el 2026-12-03 — el rechazo `Unauthorized` que reportaste es específicamente del bucket de **desarrollo**, no de producción, lo cual acota el problema pero no lo resuelve.
- **Migraciones Prisma de Incremento 6 presentes:** `20261030120000_rf20_bitacora_version_cuestionario`, `20261204150000_incremento6_pr1_schema_investigacion`. Los 5 modelos esperados existen en `prisma/schema.prisma`: `PreguntaSugerida` (línea 2252), `DatasetVersion` (2289), `DatasetContribution` (2326), `BitacoraAccesoInvestigador` (2360), `SolicitudExportacionInvestigador` (2543).
- **Hallazgos que diste como dados de la última aceptación, incorporados sin reproducir:** login, MFA, dataset k≥20, consulta e idempotencia pasaron; pg-boss necesitó recreación manual en la rama schema-only; el bootstrap no incluía las dos colas de Investigación (confirmado además por código, arriba); R2 dev rechazó `PutObject` con `Unauthorized`; la limpieza terminó correctamente (fuente sintética 0, dataset RETIRADO, solicitud CANCELADA sin objeto, rama Neon eliminada). No afirmo que R2 ni la descarga firmada hayan pasado.
- **Hallazgo no relacionado, de contexto:** `docs/engineering/DEUDA_TECNICA_JOBS_PGBOSS_HUERFANOS.md` documenta dos jobs de pg-boss huérfanos en la cola `procesar-importacion-csv` (de una rama temporal de Neon de octubre), conservados deliberadamente como evidencia por decisión tuya del 13/14-10 — **no están relacionados con el bootstrap de las colas de Investigación**, es un hallazgo histórico distinto que sigue vigente sin cambios.

---

## 4. Documentación transversal

- **Matriz de 209 casillas:** confirmado, **sigue sin v11.** Última versión existente: `matriz-individual-209-casillas-2026-10-21-v10.md` (95,95/200 = 47,975%, verificada contra código el 21 de octubre). Han pasado 7 semanas desde esa verificación hasta el 09-12, y 8 semanas hasta hoy — sin que nadie haya generado una v11 pese al cierre de Incremento 5 y la práctica totalidad de Incremento 6.
- **ADR-0002:** confirmado **contra el archivo real del repositorio** (`docs/ADR/0002-alcance-escalonado-end-to-end.md`, no solo la copia del Project) — **sigue sin ninguna nota que indique que fue reemplazado o complementado por `MVP-DEFINITIVO.md` §§15-17.** Búsqueda dirigida (`grep -rniE "reemplaz|supersed|MVP-DEFINITIVO|obsolet"` sobre toda la carpeta `docs/ADR/`): ninguna coincidencia relaciona ADR-0002 con `MVP-DEFINITIVO.md`. Las dos hojas de ruta por incrementos (la de 5 incrementos de ADR-0002 y la de 6 incrementos reales de `MVP-DEFINITIVO.md`) siguen coexistiendo sin reconciliación documental explícita.
- **Accesibilidad:** confirmado pendiente, sin cambios desde el 02-12. `fase5-matriz-ux-navegacion-permisos-2026-12-02.md` documentó 0 atributos `aria-*`/`htmlFor` explícitos en 9-10 wizards de captura de KPI; `fase7`/`fase8` lo dejaron explícitamente fuera de alcance de "PR pequeño" por su naturaleza transversal; el cierre del 03-12 lo vuelve a listar como "deuda no bloqueante para el piloto". No encontré ningún documento posterior que indique que se haya tocado.
- **Rendimiento real contra Neon:** no se intentó ni se puede intentar en esta auditoría (prohibido conectar a Neon). No encontré documentación de una medición de rendimiento real posterior a las ya conocidas. Sigue siendo un pendiente, sin avance que reportar.
- **Gate legal ANPD / Ley 29733 (Tarea #58):** confirmado, **sin ningún avance documentado** desde 2026-09-16 (87 días a la fecha de este informe). El checklist de inscripción (`checklist-inscripcion-anpd.md`) sigue con el primer ítem sin marcar ("Razón social, RUC, domicilio legal y representante legal confirmados"). No encontré ninguna actualización posterior a la reconfirmación del 24-11 en ningún documento del Project ni del repositorio. **No invento ningún avance legal no documentado.**
- **Habilitación de Incremento 7:** sigue bloqueada en su totalidad por el mismo gate legal — no hay diseño técnico iniciado más allá de lo ya documentado en `MVP-DEFINITIVO.md` §6.6. Nada de lo verificado hoy cambia esto.

---

## 5. Vigencia de las afirmaciones de los documentos del 09-12

**Siguen vigentes, sin cambios:**
- Matriz de 209 casillas sin v11.
- ADR-0002 sin nota de reemplazo.
- Gate legal (Tarea #58) bloqueado sin avance.
- Incremento 7 sin habilitar, 0% de diseño técnico más allá de `MVP-DEFINITIVO.md` §6.6.
- `PreguntaSugerida` sin GET/listado.
- Deuda de accesibilidad en wizards de KPI.
- Rendimiento real contra Neon sin medir.

**Resueltas desde el 09-12 (o antes, pero no reflejadas en esos documentos):**
- PR10/Incremento 6 "comiteado pero no publicado" → **fusionado en `main`** (PR #71).
- Next.js "actualización planeada" → **ya ejecutada y fusionada** (`15.5.29`), aunque un advisory nuevo y posterior vuelve a requerir un salto mayor.
- CRLF en los 6 archivos señalados → **resuelto en `main`**, vía `.gitattributes` ya fusionado.
- 379 archivos `tmp_obj_*` → **ya no existen** (causa de la limpieza no determinada, no investigada por quedar fuera de "solo lectura").
- Lock huérfano de `ChainPulse-pr4-bypass-preview` → **ya no está presente.**
- "4/10 KPIs con pipeline completo" → **obsoleta desde antes del propio 09-12**: los 10/10 tienen pipeline completo (persistencia + API + UI), confirmado hoy y ya confirmado estructuralmente el 02-12 por una auditoría del repositorio que mis documentos del 09-12 no habían incorporado.
- `npm audit` de 27 (27-11) → **bajó a 17** (19 el 02-12, 17 hoy, tras fusionar la corrección no disruptiva de `cross-spawn`/`terser`).

**Quedaron obsoletas por ser imprecisas incluso en su momento (no por cambios posteriores):**
- La propia cifra "4/10 KPIs" de mi auditoría del 09-12, que ya estaba desactualizada el día en que la escribí — una auditoría del repositorio del 02-12 (una semana antes) ya había confirmado los 10/10, y yo no había leído esa auditoría al redactar el documento del 09-12.
- Mi clasificación preliminar de esta misma sesión (antes de leer la Fase 1 del 02-12) de `deepmerge-ts`/`effect` como corregibles de forma independiente — corregida en la Sección 2.1: ambos dependen del salto mayor de Prisma.

---

## 6. Nuevos hallazgos (no estaban en ningún documento anterior que haya leído)

1. **El repositorio contiene una ronda completa de auditoría de dependencias y diseño de migraciones (2026-12-02/03, "Fase 1 a Fase 8") que no estaba reflejada en los documentos del Project "Bigdevelopment" que yo había usado como fuente el 09-12.** Vive en `docs/engineering/` y `docs/ADR/` del propio repositorio. Incluye diseños completos y de solo lectura para las 5 migraciones mayores pendientes (Vitest 5, Prisma 7, Next.js 16, Sentry 11, Zod 4), una auditoría estructural de los 10 KPIs, una matriz de UX/navegación/permisos, y un cierre que documenta un **"Go técnico para piloto controlado de fase 1"** alcanzado el 2026-12-03 sobre `main@942bd311a3...` (confirmado como ancestro directo del HEAD auditado hoy). Esto no contradice nada de lo que reportaste — lo complementa con una fuente primaria más rica que no había tenido en cuenta.
2. **Sin tratamiento de código ni de runbook para una rama Neon schema-only con `pgboss.version` vacío.** No es un hallazgo "nuevo" en el sentido de que tú ya lo viviste en la aceptación, pero sí es nuevo que **no exista ningún mecanismo (código o documento) que lo anticipe o lo automatice** — la recreación manual que hiciste parece ser, hoy, el único camino.
3. **`next build` no completa dentro del presupuesto de tiempo de una llamada de este puente remoto (170-180s), dos veces seguidas**, quedándose en fase de compilación sin señal de error de código. No es un hallazgo sobre el código del proyecto, sino sobre los límites de esta herramienta de auditoría — lo reporto para que no se use como evidencia de que el build "falla", cuando en realidad es "no concluyente en este entorno".
4. **Discrepancia entre el nombre/expectativa y el contenido real de `_cuarentena-git-chainpulse-2026-11-27/`:** el nombre y la fecha sugieren que es la cuarentena de locks/`tmp_obj_*` del 27-11 descrita en los planes de deuda técnica de esa fecha, pero su contenido real son subcarpetas de respaldo de operaciones de commit del 04/05-12 (con dos `.tar.gz`). O bien el nombre quedó desalineado con un contenido que se fue acumulando después, o existe una confusión entre dos cosas distintas con nombres parecidos. No se abrió ni se tocó ningún archivo dentro — solo se listó la carpeta de primer nivel.

---

## 7. Riesgos y prioridad

**P0 — bloqueante de producto, no de ingeniería:**
- Gate legal ANPD/Ley 29733 (Tarea #58), 87 días sin avance. Bloquea Incremento 6 completo (uso real) e Incremento 7 por completo. Esto es una decisión/insumo tuyo, no una tarea de código.

**P1 — bloquea la operación correcta de Incremento 6 tal como está hoy en `main`:**
- Bootstrap de pg-boss sin las 2 colas de Investigación — cualquier intento real de construir un dataset o generar una exportación fallará en runtime con "Queue ... does not exist" hasta que se corrija.
- `PreguntaSugerida` sin GET/listado — la función de sugerencias de preguntas queda con un flujo de escritura sin forma de lectura/listado, incompleta como feature usable.
- Vitest/Tinypool: 2 vulnerabilidades **críticas** de severidad, aunque de alcance tooling-only (no runtime de producción) — igual son críticas y conviene no dejarlas indefinidamente.

**P2 — deuda real pero no bloqueante para el piloto actual:**
- Las 4 migraciones mayores restantes de dependencias (Next 16, Prisma 7, Sentry 11, Zod 4) — runtime real afectado (`next`, `zod`, `@sentry/nextjs`), ya diseñadas, ninguna implementada.
- Matriz v11 pendiente (afecta solo visibilidad/reporting, no funcionalidad).
- ADR-0002 sin nota de reemplazo (afecta solo claridad documental, no funcionalidad).
- Accesibilidad básica en 9-10 wizards de KPI.
- Rama Neon schema-only sin tratamiento automatizado/documentado.
- `.git/objects/maintenance.lock` residual de esta sesión (0 bytes, sin efecto funcional, pendiente de limpieza cuando se autorice borrar en el puente al dispositivo).

**P3 — bajo impacto, informativo:**
- Discrepancia de contenido de `_cuarentena-git-chainpulse-2026-11-27/` (Sección 6, punto 4) — aclarar o renombrar, sin urgencia.
- `next build` no concluyente en este entorno de auditoría — verificar en máquina local o CI, no es una acción de código.
- 3/10 KPIs de incidentes sin suite de pruebas automatizada propia.

---

## 8. Plan de PRs pequeños, independientes y ordenados (diseño únicamente — nada de esto se implementa en esta ronda)

| # | PR propuesto | Resuelve | Archivos que tocaría (inventario) | Esfuerzo estimado |
|---|---|---|---|---|
| **PR-A** | `fix(jobs): registrar colas de Investigación en bootstrapPgBoss` | P1 — bootstrap de pg-boss incompleto | `scripts/bootstrapPgBoss.ts` (agregar 2 llamadas `boss.createQueue(...)` para `COLA_CONSTRUCCION_DATASET` y `COLA_GENERACION_EXPORTACION`, importando las constantes desde `construccionDatasetJob.ts`/`exportacionDatasetJob.ts`); posiblemente un test o verificación manual documentada (sin ejecutar contra Neon real sin autorización) | Pequeño — 0,5-1 día, incluido verificar contra una rama de Neon de prueba con tu autorización explícita |
| **PR-B** | `feat(investigacion): endpoint GET/listado de PreguntaSugerida` | P1 — gap de Incremento 6/PR9 | `src/app/api/question-suggestions/route.ts` (nuevo handler `GET`), probablemente un nuevo archivo de acceso a datos en `src/infra/investigacion/` (p. ej. `listarPreguntasSugeridas.ts`), tests nuevos en `__tests__/` junto a la ruta, y el punto de consumo en UI si corresponde (a confirmar alcance exacto contigo: ¿solo API, o también el consumo en `src/app/plataforma/investigador/`?) | Pequeño-mediano — 1-2 días, depende de si se pide también el consumo en UI |
| **PR-C** | `docs: nota de reemplazo en ADR-0002 + generar matriz v11` | P2 — documentación transversal | `docs/ADR/0002-alcance-escalonado-end-to-end.md` (agregar nota de encabezado) + nueva versión del archivo de matriz (en el Project "Bigdevelopment", no en el repositorio de código, según el patrón ya establecido) | Pequeño — 0,5 día para la nota de ADR; 1-2 días para recalcular la matriz completa contra el estado real de Incremento 5/6 |
| **PR-D** | `chore(deps): Zod 3→4` | P2 — 1 vulnerabilidad alta, runtime | Según `spike-migracion-zod4-2026-11-27.md`: `package.json`, `package-lock.json`, y todos los esquemas Zod del repositorio que usan sintaxis con cambio de ruptura (el spike ya tiene el inventario exacto de archivos — no reproducido aquí para no duplicar un documento ya existente y vigente) | Mediano — el propio spike ya estimó el alcance; recomiendo abrir esta rama primero por ser la única de las 4 migraciones mayores sin dependencias cruzadas con las otras |
| **PR-E** | `chore(deps): Vitest 3→5` | P1/P2 — 2 vulnerabilidades críticas + 3 moderadas (tooling) | `package.json`, `package-lock.json`, `vitest.config.ts`, `vitest.integration.config.ts`, y los archivos de mock afectados por los cambios de ruptura ya inventariados en `spike-migracion-vitest5-2026-11-27.md` | Mediano — el spike ya tiene el inventario; contribuye además a limpiar parte de `glob`/`minimatch` |
| **PR-F** | `chore(deps): Next.js 15→16` | P2 — 2 vulnerabilidades (1 alta, 1 moderada), runtime | `package.json`, `package-lock.json`, `next.config.ts`, y los puntos de código señalados en `diseno-migracion-nextjs16-2026-12-02.md` (revisar React 19.2 canary como posible dependencia) | Mediano-grande — requiere la verificación empírica de build/runtime que esta auditoría no pudo completar (Sección 2.6) |
| **PR-G** | `chore(deps): Sentry 10→11` | P2 — 3 vulnerabilidades (todas moderadas), runtime | `package.json`, `package-lock.json`, los 3 archivos de configuración de Sentry que usan `beforeSendTransaction` — **deben migrarse a `beforeSendSpan` antes o junto con el bump**, según el hallazgo de severidad alta del propio diseño (riesgo de romper el scrubbing de PII en silencio) | Mediano — con una prueba de caracterización del scrubbing como requisito explícito antes de fusionar, tal como recomienda el propio diseño |
| **PR-H** | `chore(deps): Prisma 6→7` | P2 — 4 vulnerabilidades (altas), dev tooling | `package.json`, `package-lock.json`, `prisma/schema.prisma` (si aplica), posible `prisma.config.ts` nuevo (ya diseñado en `fase6-diseno-prisma-config-ts-2026-12-02.md`), y verificación de las 2 preguntas empíricas de ese diseño que requieren credenciales reales de base de datos | Mediano-grande — depende de la disponibilidad de credenciales reales para las 2 preguntas empíricas pendientes |
| **PR-I** | `fix(a11y): atributos aria-*/htmlFor en wizards de captura de KPI` | P2 — accesibilidad | Los 9-10 wizards de captura señalados en `fase5-matriz-ux-navegacion-permisos-2026-12-02.md` (inventario exacto de archivos ya en ese documento) | Mediano — transversal a los 10 KPIs, por eso se dejó fuera de "PR pequeño" en la ronda del 02-12; puede partirse en sub-PRs por KPI si se prefiere |

**Orden sugerido:** PR-A y PR-B primero (ambos P1, bloquean funcionalidad real de Incremento 6, sin dependencias entre sí ni con las demás). PR-C en paralelo (puramente documental). Luego PR-D (Zod, sin dependencias cruzadas) antes que PR-E/PR-F/PR-G/PR-H, que sí interactúan entre sí vía `glob`/`minimatch`. PR-I puede ir en cualquier momento, es independiente de todo lo demás.

---

## 9. Bloqueantes que requieren tu decisión o credenciales

1. **Insumo legal de la Tarea #58** (razón social, RUC, domicilio legal, representante legal) — bloquea P0, es puramente tuyo, no de ingeniería.
2. **Credenciales reales de R2 de desarrollo** — el rechazo `Unauthorized` de `PutObject` necesita que confirmes o corrijas el alcance/permiso del token de R2 de dev (la de producción ya fue rotada y revalidada el 03-12, según el repositorio).
3. **Credenciales reales de base de datos** para las 2 preguntas empíricas del diseño de `prisma.config.ts` (Fase 6 del 02-12) — necesarias antes de poder cerrar del todo el diseño de PR-H.
4. **Decisión sobre el orden de ejecución de las 5 migraciones mayores** (PR-D a PR-H) — todas están diseñadas, ninguna autorizada para implementar.
5. **Decisión sobre si la falta de pruebas automatizadas en 3/10 KPIs de incidentes bloquea un cierre formal** o se acepta como deuda conocida.
6. **Decisión sobre qué hacer con `_cuarentena-git-chainpulse-2026-11-27/`** dado que su contenido no coincide con lo que su nombre sugiere (Sección 6, punto 4) — ninguna acción tomada, a la espera de tu instrucción.
7. **Verificación del build de producción** (`next build`) en un entorno sin la restricción de tiempo de este puente remoto, dado que no pude obtener un resultado concluyente.

---

## Cierre

Esta auditoría se detiene aquí, tal como se indicó. No se implementó ninguna corrección, no se hizo staging, commit, push, ni se abrió ningún PR. El único archivo nuevo producido por esta sesión es este mismo informe, escrito directamente en `docs/engineering/` del árbol de trabajo aislado (`ChainPulse-auditoria-v2-main`), sin tocar el checkout principal, el stash, ninguna rama existente ni la carpeta de cuarentena.
