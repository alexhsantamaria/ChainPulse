---
tipo: entrega
area: Incremento 6 (Investigacion) -- cierre de bloqueos de aceptacion operativa
fecha: 2026-12-11
estado: PR-A y PR-B implementados, validados y en staging -- SIN COMMIT, a la espera de autorizacion de Alex
---

# Entrega: PR-A y PR-B implementados, validados y staged (sin commit)

Resumen para Alex de la implementacion autorizada en el mensaje "Diseño
revisado y aprobado para implementación de PR-A y PR-B, con estas
condiciones obligatorias...". Las dos ramas existen, el codigo esta
escrito, probado y en `git add` (staged) -- **ningun commit, push ni PR
se abrio**. Tampoco se conecto a Neon ni a R2 reales, no se cambio
ninguna credencial, y no se inicio nada de Incremento 7.

## Resumen de cumplimiento de las condiciones obligatorias

**PR-A:**
1. ✅ La reparacion destructiva (`DROP SCHEMA "pgboss" CASCADE`) vive
   exclusivamente en `scripts/reconstruirPgBoss.ts`, separado de
   `scripts/bootstrapPgBoss.ts`. El bootstrap cotidiano SOLO diagnostica
   y falla cerrado (nunca llama a `boss.start()` ni a ninguna logica de
   reconstruccion cuando detecta `"pgboss".version` vacia).
2. ✅ El script de reconstruccion exige `RECONSTRUIR_PGBOSS_INTENCION=1`
   Y `RECONSTRUIR_PGBOSS_EN=<hostname-exacto>` -- comparacion de **cadena
   exacta** contra el host real extraido de `SEED_DATABASE_URL` (nunca
   substring, nunca case-insensitive -- verificado empiricamente, ver
   abajo).
3. ✅ Antes del `DROP`, solo se muestra el hostname confirmado y el
   conteo agregado de jobs/colas existentes -- nunca credenciales ni
   payloads. Se advierte explicitamente que todo se pierde.
4. ✅ Verificacion obligatoria posterior: fila valida en
   `pgboss.version`, las 4 colas, `policy='exclusive'` en las 3 que usan
   `singletonKey`, grants de `chainpulse_app`, y arranque correcto en
   modo runtime (`createSchema:false, migrate:false`). Si algo no cuadra,
   el script termina con `exit(1)` listando exactamente que fallo --
   nunca reporta exito sin haber verificado.
5. ✅ `scripts/reconstruirPgBoss.ts` no esta referenciado desde ningun
   workflow de CI, hook de git, pipeline de despliegue, ni es llamado
   desde la aplicacion -- es exclusivamente manual (`npx tsx
   scripts/reconstruirPgBoss.ts`).

**PR-B:**
- ✅ Contrato corregido: necesidad funcional = Put + lectura (cubre HEAD
  y el GET que firma `urlDescargaExportacion.ts`) + Delete, **sin**
  `ListBucket`. Se dejo explicito que `s3:HeadObject` como accion de IAM
  independiente no se afirma -- solo se verifico contra el codigo real
  (ningun `ListObjectsV2Command` existe en el repo), no contra el
  dashboard real de Cloudflare (queda como decision pendiente,
  documentada).
- ✅ El diagnostico limpia siempre en `finally` (incluso si Put/Head/Get
  fallan a mitad de camino), nunca imprime credenciales, contenido del
  objeto ni URL firmada, usa exclusivamente una clave sintetica bajo
  `research/exports/diagnosticopermisos/`, y exige autorizacion
  (`DIAGNOSTICAR_PERMISOS_R2=1`) en cada ejecucion -- nunca se cachea.

---

## PR-A -- `codex/pgboss-colas-investigacion-y-diagnostico`

Base: `origin/main` @ `4b26d97` (el mismo commit de la auditoria del
2026-12-11, PR #71 ya mergeado).

### Inventario de archivos

| Archivo | Cambio |
|---|---|
| `src/infra/jobs/pgBossBootstrapComun.ts` | **Nuevo** -- logica compartida y testeable: clasificacion de estado, diagnostico de solo lectura, creacion de las 4 colas con policy correcta, correccion retroactiva de policy, grants, verificacion de autorizacion de reconstruccion (host exacto), verificacion final obligatoria post-reconstruccion. |
| `scripts/bootstrapPgBoss.ts` | **Modificado** -- ahora diagnostica antes de `boss.start()`; si `"pgboss".version` esta vacia, falla cerrado y remite al runbook/al script de reconstruccion, sin ninguna logica destructiva. |
| `scripts/reconstruirPgBoss.ts` | **Nuevo** -- script destructivo separado, doble confirmacion (intencion + hostname exacto), muestra solo hostname+conteos antes del `DROP`, reconstruye y verifica obligatoriamente. |
| `src/infra/jobs/pgBoss.ts` | **Modificado** -- `obtenerBoss()` traduce el error "pg-boss database requires migrations" en un mensaje accionable que senala el runbook, preservando la causa original via `cause`; cualquier otro error de `start()` se propaga sin tocar. |
| `src/infra/jobs/__tests__/pgBoss.test.ts` | **Modificado** -- 2 pruebas nuevas (traduccion del error, y que un error distinto no se traduce). |
| `src/infra/jobs/__tests__/pgBossBootstrapComun.test.ts` | **Nuevo** -- 20 pruebas (clasificacion, diagnostico, creacion de colas, correccion de policy, grants, host exacto, verificacion final con acumulacion de fallos). |
| `docs/engineering/runbook-pgboss-rama-neon-desechable.md` | **Nuevo** -- runbook operativo paso a paso. |
| `package.json` | **Modificado** -- nuevo script `"jobs:reconstruct": "tsx scripts/reconstruirPgBoss.ts"`. |

### Pruebas (vitest)

- Archivos nuevos/modificados: **27/27** pasaron (`pgBoss.test.ts` 7/7 --
  2 casos nuevos sobre 5 preexistentes --, `pgBossBootstrapComun.test.ts`
  20/20, todos nuevos).
- Suite completa del repo: **2871/2872** -- la UNICA diferencia frente a
  la baseline de la auditoria (2850 tests) son los tests nuevos de este
  PR. Los 2 fallos son EXACTAMENTE los ya documentados en la auditoria
  del 2026-12-11 (ambiental, no relacionados con este cambio):
  - `src/infra/rf20/__tests__/gobernanzaVersiones.test.ts` -- stub de
    Prisma no inicializado (binaries.prisma.sh bloqueado en este
    sandbox).
  - Un test con timeout de 5000ms en la suite de `evaluations` (flaky,
    ya documentado).

### Typecheck

`npx tsc --noEmit`: **42 errores** -- identicos a la baseline de la
auditoria (todos preexistentes, en cascada del stub de Prisma o sin
relacion con PR-A). **Cero errores nuevos** en ningun archivo de PR-A.

### ESLint

`npx eslint .` (repo completo): **limpio, sin hallazgos**. Los 6 archivos
de PR-A revisados individualmente: tambien limpios.

### `git diff --check`

Sin hallazgos (sin espacios en blanco al final de linea, sin marcadores
de conflicto) -- verificado tanto en el working tree como en el diff ya
staged (`--cached`).

### Validacion empirica contra Postgres local desechable

Se repitio la demostracion empirica (Postgres 16 local desechable,
`pg-boss@12.33.0` real, nunca Neon) pero esta vez ejecutando el **codigo
real de PR-A tal cual quedo escrito** (copiado literalmente desde la
rama, con solo las 4 constantes de nombre de cola y el cargador de
`.env` reemplazados por stubs triviales para evitar la cascada de Prisma
en este sandbox -- nunca se modifico ningun archivo de la rama para
esto):

1. **Bootstrap sano desde cero**: `scripts/bootstrapPgBoss.ts` crea las 4
   colas (3 con `policy='exclusive'`), otorga los grants a
   `chainpulse_app` -- confirmado por consulta directa a Postgres.
2. **Estado roto simulado** (`DELETE FROM pgboss.version`):
   `scripts/bootstrapPgBoss.ts` detecta `"version_vacia"` y **falla
   cerrado sin tocar nada** -- confirmado que `pgboss.version` seguia
   vacia despues del intento.
3. **Reconstruccion sin autorizacion**: `scripts/reconstruirPgBoss.ts`
   aborta mostrando el host real y el motivo exacto, sin tocar el
   schema.
4. **Reconstruccion con un SUBSTRING del hostname real** (en vez del
   hostname completo): rechazada explicitamente -- confirma que la
   verificacion es de cadena **exacta**, nunca parcial.
5. **Reconstruccion con la autorizacion exacta y correcta**: ejecuto el
   `DROP SCHEMA ... CASCADE`, recreo las 4 colas, otorgo los grants, y su
   propia verificacion final reporto exito.
6. **Verificacion independiente** (consulta directa a Postgres + una
   instancia de `pg-boss` separada en modo runtime
   `createSchema:false, migrate:false`, sin reutilizar el codigo bajo
   prueba): confirmado -- `pgboss.version` con 1 fila, las 4 colas
   presentes, las 3 con `singletonKey` en `policy='exclusive'`, y el
   arranque en modo runtime **no lanzo** "requires migrations".
7. **Idempotencia**: correr `scripts/bootstrapPgBoss.ts` de nuevo sobre
   el estado ya sano no rompe nada.

El laboratorio (Postgres local, proyecto scratch, stubs) se destruyo por
completo al terminar.

### Estado

`git status` en la rama: 4 archivos nuevos + 4 modificados, todos en
`git add` (staged). **Sin commit.**

---

## PR-B -- `codex/r2-permisos-exportaciones-investigacion`

Base: `origin/main` @ `4b26d97` (mismo commit, worktree independiente, no
apilado sobre PR-A).

### Inventario de archivos

| Archivo | Cambio |
|---|---|
| `src/infra/investigacion/diagnosticoPermisosR2.ts` | **Nuevo** -- genera la clave sintetica (reutilizando `construirClaveExportacion()`), ejecuta Put/Head/Get/Delete reales contra R2, limpia siempre en `finally`, nunca imprime secretos/contenido/URL firmada, exige autorizacion por ejecucion. |
| `scripts/diagnosticarPermisosR2.ts` | **Nuevo** -- wrapper delgado de CLI. |
| `docs/engineering/contrato-permisos-r2-exportaciones-investigacion.md` | **Nuevo** -- contrato minimo de permisos (Put + lectura + Delete, sin ListBucket, terminologia corregida) y checklist para que configures/reemplaces la credencial de R2 fuera del repo. |
| `src/infra/investigacion/__tests__/diagnosticoPermisosR2.test.ts` | **Nuevo** -- 10 pruebas. |
| `package.json` | **Modificado** -- nuevo script `"r2:diagnosticar-permisos": "tsx scripts/diagnosticarPermisosR2.ts"`. |

### Pruebas (vitest)

- Archivo nuevo: **10/10** pasaron (clave sintetica valida y unica,
  autorizacion exigida exactamente con `"1"`, las 4 operaciones OK,
  Put fallido nunca genera un falso negativo en Head/Get, limpieza en
  `finally` incluso si Get o el propio Delete fallan, ningun mensaje
  incluye el contenido del objeto sintetico).
- Suite completa del repo: **2859/2860** -- mismos 2 fallos ambientales
  ya documentados (identicos a los de PR-A), ninguno nuevo.

### Typecheck

`npx tsc --noEmit`: **42 errores**, identicos a la baseline. Cero
errores nuevos en los archivos de PR-B.

### ESLint

`npx eslint .` (repo completo): **limpio**. Los 3 archivos de PR-B
revisados individualmente: tambien limpios.

### `git diff --check`

Sin hallazgos, en working tree y en `--cached`.

### Validacion

Como PR-B no se conecta a Neon ni requiere Postgres (es R2), la
validacion fue con mocks reales del propio proyecto
(`ClienteAlmacenamientoExportacionMemoria`, ya existente en
`almacenamientoExportacion.ts`) y una fabrica de `S3Client` falsa para el
`GetObject` crudo -- nunca se conecto a ningun bucket R2 real, nunca se
uso ninguna credencial real. Esto es exactamente lo que autorizaste
("no conectes a Neon ni R2 reales").

### Estado

`git status` en la rama: 4 archivos nuevos + 1 modificado, todos en
`git add` (staged). **Sin commit.**

---

## Confirmaciones finales

- Ningun commit, push ni PR se abrio en ninguna de las dos ramas.
- Ninguna conexion a Neon real ni a R2 real en ningun momento.
- Ninguna credencial se creo, rotó ni modificó.
- Incremento 7 no se inicio.
- Las dos ramas son independientes entre si (ambas parten limpias de
  `origin/main`), tal como pediste.
- El laboratorio local de Postgres desechable usado para la validacion
  empirica de PR-A se destruyo por completo al terminar; no quedo
  ningun proceso ni archivo residual.

## Pendiente de tu parte

1. Revisar el codigo de ambas ramas (estan en tus worktrees locales:
   `ChainPulse-pr-a-pgboss-investigacion` y
   `ChainPulse-pr-b-r2-permisos`, dentro de
   `Proyectos/ChainPulse/`).
2. Autorizar el commit y el push de PR-A, si estas conforme.
3. Autorizar el commit y el push de PR-B, si estas conforme.
4. Despues de ambos PRs mergeados: la operacion manual pendiente es que
   configures/reemplaces la credencial de R2 de desarrollo siguiendo el
   checklist de
   `docs/engineering/contrato-permisos-r2-exportaciones-investigacion.md`,
   y que corras `DIAGNOSTICAR_PERMISOS_R2=1 npx tsx
   scripts/diagnosticarPermisosR2.ts` para confirmarla.
5. Solo despues de eso: repetir la aceptacion completa del Investigador
   en una rama Neon desechable nueva, con datos sinteticos.

No se implemento nada mas alla de lo descrito arriba. Quedo a la espera
de tu autorizacion antes de cualquier commit.
