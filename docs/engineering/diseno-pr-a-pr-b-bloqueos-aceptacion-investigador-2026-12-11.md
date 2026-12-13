---
title: Diseño revisado — PR-A (bootstrap pg-boss Investigación) y PR-B (política R2 research/exports) — bloqueos de la aceptación operativa del Investigador
fecha: 2026-12-11 (revisión 2, tras tu revisión del primer diseño)
tipo: documento de diseño — ningún código, dependencia, configuración ni credencial fue modificado. No se conectó a Neon ni a R2 — la Sección "PR-A, 4.1/4.2" se demostró empíricamente contra un Postgres 16 local y desechable, creado y destruido en esta misma sesión, nunca contra Neon.
alcance: diseño de los dos PRs pequeños que cierran los bloqueos observados en la última aceptación operativa de Incremento 6 (Investigador), sobre `main @ 4b26d97aa0b52854db5a504368ba98d60b7670ce` (mismo SHA auditado en `auditoria-y-deuda-tecnica-actualizada-2026-12-11.md`)
estado: diseño únicamente — no implementar hasta autorización explícita de Alex; ningún PR anterior se reabre ni se reescribe; Incremento 7 no se inicia hasta que estos dos bloqueos cierren y la aceptación de Incremento 6 pase completamente
---

# Diseño revisado — cierre de los dos bloqueos de la aceptación del Investigador

Este documento incorpora las dos correcciones que pediste sobre la primera versión del diseño. No se implementa nada aquí — sigue siendo la base para abrir, en una ronda futura y con tu autorización explícita, dos ramas `codex/*` pequeñas e independientes.

## Qué cambió en esta revisión, y por qué

**PR-A:** tenías razón en desconfiar. La primera versión asumía que una bandera de confirmación seguida de `boss.start()` repararía el estado "`pgboss.version` existe pero vacía". Lo demostré empíricamente (Sección 4.1/4.2 abajo) contra un Postgres 16 local y desechable (nunca Neon), con `pg-boss@12.33.0` real: **esa suposición era falsa, y además peor de lo que parecía** — `boss.start()` con las opciones por defecto no lanza ningún error en ese estado, simplemente no hace nada (ni repara, ni crea desde cero), dejando `pgboss.version` vacía y devolviendo éxito silencioso. El bootstrap reportaría "listo" sin haber arreglado nada, y el fallo real recién aparecería después, en producción/runtime, con `obtenerBoss()`. El diseño corregido adopta tu **camino 2** (reconstrucción explícita del schema, restringida a rama desechable, con verificación fuerte del destino) como la acción real de reparación, y mantiene tu **camino 1** (diagnóstico fail-closed) como comportamiento por defecto — sin la doble confirmación, el script nunca toca nada y solo documenta la recuperación manual.

**PR-B:** corregida la terminología de permisos — ya no se documenta `s3:HeadObject` como acción independiente; la necesidad funcional queda expresada como Put, lectura (que cubre tanto las comprobaciones HEAD del código como el GET firmado) y Delete, sin listado. El script de diagnóstico ahora limpia explícitamente en `finally`, nunca imprime credenciales ni la URL firmada, usa exclusivamente una clave sintética bajo `research/exports/`, y exige autorización explícita en cada corrida (no una vez, cacheada).

---

## PR-A — bootstrap y diagnóstico de pg-boss (colas de Investigación)

### 1. Qué está confirmado hoy, por código (ver también Sección 3.2 de la auditoría v2)

`scripts/bootstrapPgBoss.ts` solo crea 2 colas:

```ts
await boss.createQueue(COLA_PURGA_HUELLA_ORIGEN);                        // policy por defecto ("standard")
await boss.createQueue(COLA_IMPORTACION_CSV, { policy: "exclusive" });   // policy explícita
```

Las dos colas de Investigación (`src/infra/investigacion/construccionDatasetJob.ts:24` y `src/infra/investigacion/exportacionDatasetJob.ts:68`) nunca se crean aquí. Confirmado también con `grep -rn "createQueue" src scripts`: no existe ninguna otra llamada a `createQueue()` en todo el repositorio para `construir-dataset-version` ni `generar-exportacion-investigacion` — no hay ningún estado previo "ya creada con policy incorrecta" que corregir retroactivamente, a diferencia de lo que sí ocurrió históricamente con `COLA_IMPORTACION_CSV` (ver el comentario de cabecera del propio script).

### 2. Hallazgo adicional, no trivial: ambas colas nuevas necesitan `policy: "exclusive"`, no la default

No basta con agregar `createQueue()` a secas (mirroring ingenuo de `COLA_PURGA_HUELLA_ORIGEN`). Razón, verificada contra la versión real instalada:

- `node_modules/pg-boss/package.json` → `"version": "12.33.0"`.
- `node_modules/pg-boss/dist/types.d.ts:587` → *"`exclusive` only allows 1 job to be queued or active."* Esa es exactamente la garantía que ambos jobs nuevos asumen en su propio docstring:
  - `construccionDatasetJob.ts` (`encolarConstruccionDataset`, `singletonKey: payload.datasetVersionId`): *"pg-boss nunca deja dos jobs ACTIVOS con la misma key en la cola al mismo tiempo."*
  - `exportacionDatasetJob.ts` (`encolarGeneracionExportacion`, `singletonKey: payload.solicitudId`): *"pg-boss nunca deja dos jobs ACTIVOS con la misma key en la cola al mismo tiempo."*
- El propio `bootstrapPgBoss.ts` ya documentó, para `COLA_IMPORTACION_CSV`, que la policy `standard` (la que resultaría si se crea una cola sin pasar `policy`) **no tiene ningún índice único parcial de deduplicación** — fue precisamente el bug real que motivó pasar a `exclusive` ahí.

Conclusión: si PR-A agregara las dos colas nuevas sin `{ policy: "exclusive" }`, el código de `construccionDatasetJob.ts`/`exportacionDatasetJob.ts` seguiría afirmando en sus comentarios una garantía de deduplicación que la cola recién creada, en la práctica, no proveería — reproduciría la misma clase de bug ya encontrada y corregida una vez para Cobertura, pero esta vez en Investigación. **Ambas colas nuevas deben crearse con `policy: "exclusive"`.**

`COLA_PURGA_HUELLA_ORIGEN` no necesita este cambio: su único `boss.send()` (`purgaHuellaOrigenJob.ts:18`) usa `singletonSeconds` (debounce temporal), no `singletonKey` — un mecanismo distinto que no depende de la garantía `created+active` de `exclusive`. No se toca.

### 3. Cambio diseñado en `scripts/bootstrapPgBoss.ts`

- Importar `COLA_CONSTRUCCION_DATASET` desde `construccionDatasetJob.ts` y `COLA_GENERACION_EXPORTACION` desde `exportacionDatasetJob.ts` (mismo patrón ya usado para `COLA_IMPORTACION_CSV`).
- Agregar, después de la creación de `COLA_IMPORTACION_CSV`:
  ```ts
  await boss.createQueue(COLA_CONSTRUCCION_DATASET, { policy: "exclusive" });
  await boss.createQueue(COLA_GENERACION_EXPORTACION, { policy: "exclusive" });
  ```
- Por idempotencia y robustez a futuro (no porque haya un estado previo que corregir hoy — ver Sección 1), replicar el mismo patrón defensivo de "corrección retroactiva de policy" que ya existe para `COLA_IMPORTACION_CSV`, para las dos colas nuevas también:
  ```ts
  await client.query(
    `UPDATE "${PGBOSS_SCHEMA}".queue SET policy = 'exclusive', updated_on = now()
     WHERE name = ANY($1) AND policy IS DISTINCT FROM 'exclusive'`,
    [[COLA_IMPORTACION_CSV, COLA_CONSTRUCCION_DATASET, COLA_GENERACION_EXPORTACION]],
  );
  ```
  (Puede consolidarse en un único `UPDATE ... WHERE name = ANY(...)` en vez de tres sentencias separadas — más simple de leer y de probar.)
- **Los `GRANT` existentes no necesitan cambios.** Ya están escritos como `ON ALL TABLES IN SCHEMA "pgboss"` + `ALTER DEFAULT PRIVILEGES ... ON TABLES TO chainpulse_app`, lo que ya cubre cualquier tabla nueva que `pg-boss` cree en ese schema — pero esto se **verifica con una prueba explícita** (Sección 6), nunca se asume solo porque "ya debería cubrirlo".

### 4. Detección y reparación de una rama schema-only con `pgboss.version` vacío

#### 4.1 Qué se demostró, y cómo (Postgres 16 local desechable, nunca Neon)

Origen exacto del error que viste (`"pg-boss database requires migrations"`): no está en `boss.start()` sino en `Contractor.check()` (`node_modules/pg-boss/dist/contractor.js`), que es un método *distinto* de `start()`. Antes de diseñar nada, levanté un clúster Postgres 16 completamente local y desechable en esta sesión (`initdb`/`pg_ctl` sobre un socket Unix en `/tmp`, usuario `postgres` sin privilegios, destruido al terminar — en ningún momento se usó una cadena de conexión de Neon), instalé `pg-boss@12.33.0` (la misma versión exacta que usa el repositorio) y reproduje el escenario completo con un script Node real, no una lectura de código. Hallazgos, en orden:

1. **Instalación fresca** (`new PgBoss({ connectionString, schema: "pgboss" })`, opciones por defecto — exactamente lo que ya hace `bootstrapPgBoss.ts`): `boss.start()` crea todo correctamente; `pgboss.version` queda con 1 fila (`version: 42` en esta versión de `pg-boss`).
2. **Simulación de la rama rota**: `DELETE FROM pgboss.version` (deja las tablas intactas, solo vacía la fila de versión — exactamente la descripción que diste: "la rama copió las tablas de pgboss, pero `pgboss.version` quedó sin filas").
3. **Punto crítico, el que corrige el diseño anterior:** una **nueva** instancia de `PgBoss` con las mismas opciones por defecto de `bootstrapPgBoss.ts` y `boss.start()` otra vez → **termina sin lanzar ningún error, pero `pgboss.version` sigue con 0 filas después.** Causa, leída en el propio código de `Contractor.start()`:
   ```js
   async start() {
     const installed = await this.isInstalled();       // true: la TABLA version existe (no mira si tiene filas)
     if (installed) {
       const version = await this.schemaVersion();      // SELECT * FROM version -- 0 filas -> devuelve null
       if (version !== null && schemaVersion > version) { // version ES null -> esta condición es FALSA
         await this.migrate(version);                    // nunca se llama
       }
     } else {
       await this.create();                              // tampoco se llama, porque installed=true
     }
   }
   ```
   `start()` solo sabe manejar "no instalado en absoluto" (crea desde cero) o "instalado con una versión numérica menor a la esperada" (migra). El caso "instalado pero con la fila de versión vacía" no encaja en ninguna de las dos ramas — **cae al limbo y no hace nada, sin avisar.**
4. Inmediatamente después, `boss.createQueue(...)` sobre esa misma instancia **también se ejecuta sin error** y crea la cola igual — reforzando la falsa sensación de éxito.
5. El error `"pg-boss database requires migrations"` solo aparece cuando algo llama a `Contractor.check()` — que es exactamente lo que termina ocurriendo, más adelante, en el camino de runtime (`obtenerBoss()`, con `createSchema:false, migrate:false`): confirmado, con las mismas opciones exactas que usa `src/infra/jobs/pgBoss.ts`, el `start()` de esa instancia **sí lanza** ese error inmediatamente contra el estado roto.

**Conclusión empírica, reemplaza la suposición del diseño anterior:** una bandera de confirmación que simplemente deje pasar a un `boss.start()` normal **no repara nada** — el bootstrap terminaría "exitosamente" sin haber arreglado el problema real, y el fallo aparecería después, en producción, de forma más confusa que si el bootstrap hubiera fallado de entrada. Por eso el diseño adopta tu **camino 2** como mecanismo de reparación real, no el camino ingenuo original.

#### 4.2 Qué SÍ repara el estado, demostrado empíricamente

Con el mismo estado roto reproducido (tablas completas, `pgboss.version` vacía, las 4 colas ya creadas — el peor caso, como habría quedado un bootstrap previo corriendo "a ciegas"): `DROP SCHEMA "pgboss" CASCADE` seguido de una instancia nueva con **las mismas opciones por defecto** (`new PgBoss({ connectionString, schema: "pgboss" }).start()`) **sí repara completamente** — `pgboss.version` queda con 1 fila correcta, y una instancia de *runtime* (`createSchema:false, migrate:false`, igual que `obtenerBoss()`) arrancada después **ya no lanza** `"pg-boss database requires migrations"`. Volver a crear las 4 colas después de la reconstrucción las deja con sus políticas correctas (confirmado: las 3 que usan `singletonKey` — `procesar-importacion-csv`, `construir-dataset-version`, `generar-exportacion-investigacion` — con `policy='exclusive'`).

Esto es destructivo: `DROP SCHEMA ... CASCADE` borra cualquier cola/job que existiera en esa copia de `pgboss` — **aceptable únicamente porque esto se restringe a una rama desechable sin jobs reales que conservar, nunca a producción.**

#### 4.3 Diseño: diagnóstico fail-closed por defecto (tu camino 1), con reconstrucción explícita disponible solo bajo doble confirmación (tu camino 2)

**(a) Diagnóstico, siempre, antes de tocar nada:** una consulta de solo lectura (`SELECT to_regclass('"pgboss".version')`, y si existe, `SELECT count(*) FROM "pgboss".version`) clasifica el estado en tres casos:
  1. La tabla no existe → primera vez, sigue con el flujo normal de hoy (crea desde cero).
  2. La tabla existe con ≥1 fila → ya bootstrapeado, sigue normalmente.
  3. La tabla existe con **0 filas** → **estado inconsistente**. El script **nunca continúa por defecto** — imprime el diagnóstico (qué se encontró, por qué es consistente con una rama Neon a medio inicializar, y qué dos variables exigiría para repararlo) y termina con `process.exit(1)`, sin tocar nada. Este es el comportamiento por defecto, siempre, en cualquier conexión — la reparación automática nunca es la ruta por defecto, solo una opción explícita descrita abajo.

**(b) Reconstrucción explícita, solo con doble confirmación y verificación fuerte del destino:** el camino de reparación real (Sección 4.2) solo se ejecuta si se cumplen **ambas** condiciones a la vez:
  1. `PGBOSS_BOOTSTRAP_RECONSTRUIR_RAMA_DESECHABLE=1` — declara la intención.
  2. `PGBOSS_BOOTSTRAP_HOST_ESPERADO=<fragmento-exacto-del-host>` — el script extrae el host de `SEED_DATABASE_URL` y **exige que el valor de esta variable aparezca literalmente como substring de ese host**; si no coincide, aborta con un mensaje que muestra el host real (nunca la URL completa con credenciales) y el fragmento esperado, sin tocar nada. Esto es la "verificación fuerte del destino": no basta con poner `=1` en una variable genérica una sola vez y olvidarla — cada corrida exige escribir (o pegar) algo que identifica la rama exacta a la que se está apuntando, lo que hace mucho más difícil ejecutar esto por inercia contra la base equivocada.
  - Con ambas condiciones cumplidas, y solo entonces: imprime una advertencia inequívoca (incluyendo el host al que se va a conectar), ejecuta `DROP SCHEMA "pgboss" CASCADE`, una instancia fresca con `boss.start()` (opciones por defecto), recrea las 4 colas con sus políticas (`COLA_PURGA_HUELLA_ORIGEN` sin opciones, las otras 3 con `{ policy: "exclusive" }`), y **vuelve a ejecutar los `GRANT`/`ALTER DEFAULT PRIVILEGES`** de la Sección 3 — necesario porque `DROP SCHEMA CASCADE` también borra los permisos ya otorgados a `chainpulse_app`, no solo las tablas.
  - **Prohibición absoluta para producción:** este camino no tiene ninguna bandera de "forzar en producción" — no existe una tercera variable que lo habilite ahí. La única defensa estructural es que requiere `SEED_DATABASE_URL` (ya reservado a `neondb_owner`, nunca usado por la app en runtime) más las dos confirmaciones explícitas de arriba; aun así, el runbook (Sección 5) es explícito en que un `pgboss.version` vacío en producción es una señal de alarma que se investiga a mano, nunca con esta bandera.

**(c) Verificación final obligatoria, dentro del mismo script, después de la reconstrucción** — no se reporta éxito sin verificar, con consultas de solo lectura:
  1. `pgboss.version` tiene exactamente 1 fila.
  2. Las 4 colas existen: `purgar-huellas-origen`, `procesar-importacion-csv`, `construir-dataset-version`, `generar-exportacion-investigacion`.
  3. Las 3 colas que usan `singletonKey` (`procesar-importacion-csv`, `construir-dataset-version`, `generar-exportacion-investigacion`) tienen `policy='exclusive'`.
  - Si cualquiera de las tres no se cumple, el script termina con `process.exit(1)` reportando exactamente cuál verificación falló — nunca reporta "listo" solo porque ninguna llamada lanzó una excepción (el error de diseño original, Sección 4.1).

**(d) Traducción del error en el runtime (`obtenerBoss()`), de solo lectura, sin cambiar comportamiento:** al capturar un error de `boss.start()` cuyo mensaje sea exactamente `"pg-boss database requires migrations"`, relanzar un error envuelto con una pista accionable (*"si esta es una rama Neon temporal, ver el runbook de reconstrucción de pg-boss"*), con el error original como `cause`. Sigue fallando igual de alto y de claro — solo hace el mensaje legible para quien lo vea en logs.

### 5. Procedimiento seguro documentado para una rama desechable

Se agrega una sección nueva (o un archivo corto dedicado, p. ej. `docs/engineering/runbook-pgboss-rama-neon-desechable.md`) con los pasos exactos:
1. Confirmar que la rama de Neon es temporal/desechable (nunca `main`/producción) — mismo criterio ya establecido para otras operaciones de rama temporal del proyecto.
2. Apuntar `SEED_DATABASE_URL` a esa rama.
3. Correr `npm run jobs:bootstrap` normalmente. Si reporta el estado "schema existe, version vacía", **no insistir a ciegas** — leer el diagnóstico, confirmar visualmente que el host mostrado es el de la rama desechable esperada, y recién entonces correr de nuevo con ambas variables: `PGBOSS_BOOTSTRAP_RECONSTRUIR_RAMA_DESECHABLE=1` y `PGBOSS_BOOTSTRAP_HOST_ESPERADO=<fragmento del host de esa rama>`.
4. El propio script verifica al final (Sección 4.3c) que `pgboss.version` tiene 1 fila, que las 4 colas existen, y que las 3 que usan `singletonKey` tienen `policy='exclusive'` — si el script termina sin error, esa verificación ya se hizo; igualmente se puede repetir a mano antes de seguir con el resto del guion de aceptación.
5. Nunca usar las dos variables de reconstrucción contra producción. Un `pgboss.version` vacío inesperado en producción es una señal de alarma que se investiga manualmente (por qué una base que debería estar madura quedó en ese estado), nunca algo que se "arregla" con este atajo.

### 6. Pruebas a diseñar (todas con mocks o contra Postgres local desechable — ninguna se conecta a Neon real, mismo criterio que `pgBoss.test.ts` existente)

- **Bootstrap crea las 4 colas con la policy correcta:** con un `PgBoss` falso (mismo patrón `PgBossFalso extends EventEmitter` de `pgBoss.test.ts`) y un cliente `pg.Client` falso, verificar que `createQueue` se llama exactamente para `COLA_PURGA_HUELLA_ORIGEN` (sin opciones), `COLA_IMPORTACION_CSV`, `COLA_CONSTRUCCION_DATASET` y `COLA_GENERACION_EXPORTACION` (las 3 últimas con `{ policy: "exclusive" }`).
- **Idempotencia del flujo normal:** correr la función principal dos veces seguidas contra los mismos mocks no debe lanzar ni duplicar llamadas de forma inconsistente; el `UPDATE` de corrección de policy debe ejecutarse ambas veces sin error (es un `UPDATE` condicional, no un `INSERT`).
- **Grants:** verificar, con el cliente `pg` falso, que las sentencias `GRANT USAGE`, `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES`, `GRANT USAGE, SELECT ON ALL SEQUENCES` y `ALTER DEFAULT PRIVILEGES` se ejecutan exactamente una vez, con el nombre de schema y rol correctos.
- **Detección de estado inconsistente, 3 casos** (schema no existe / version con filas / version vacía) simulados con el cliente `pg` falso devolviendo distintos resultados de `SELECT`: confirmar que el caso 3 termina el proceso con código de salida distinto de 0 y el mensaje de diagnóstico, **sin llamar nunca a `boss.start()` ni a `DROP SCHEMA`**, salvo que ambas variables de confirmación estén presentes.
- **Verificación fuerte del destino:** con `PGBOSS_BOOTSTRAP_RECONSTRUIR_RAMA_DESECHABLE=1` pero un `PGBOSS_BOOTSTRAP_HOST_ESPERADO` que NO coincide con el host simulado de `SEED_DATABASE_URL`, confirmar que el script aborta sin ejecutar `DROP SCHEMA`; con un fragmento que sí coincide, confirmar que continúa.
- **Reconstrucción de punta a punta, contra Postgres local desechable (no mocks, no Neon):** un `beforeAll`/`afterAll` que levanta y destruye su propio Postgres temporal (o usa el mismo patrón de `confirmarAtomicidad.integration.test.ts`, que ya corre como prueba de integración "Windows-only" del proyecto contra Postgres real, nunca Neon en CI) — reproduce el estado roto (como en la Sección 4.1) y confirma, con `pg-boss` real, que tras la reconstrucción las tres verificaciones de la Sección 4.3c pasan. Esta es la prueba que reemplaza la demostración manual hecha para este documento por una prueba repetible del propio repositorio.
- **Verificación final que falla si algo no cuadra:** simular (con mocks) que la reconstrucción deja, por ejemplo, solo 3 de las 4 colas creadas, y confirmar que el script termina con error en vez de reportar éxito — para blindar contra el mismo tipo de "éxito silencioso falso" que motivó esta revisión.
- **Traducción del error en `obtenerBoss()`:** con el `PgBoss` falso rechazando `start()` con exactamente `new Error("pg-boss database requires migrations")`, verificar que `obtenerBoss()` relanza un error con el mensaje accionable y `cause` apuntando al error original; con cualquier otro error de `start()`, verificar que se propaga sin envolver (no cambiar el comportamiento ya cubierto por la prueba existente `"un fallo real de start() sigue propagandose tal cual"`).

### 7. Checklist de verificación manual (para cuando autorices una ejecución real, contra una rama Neon desechable, nunca contra producción)

- [ ] Rama de Neon confirmada como temporal, nunca `main`.
- [ ] `npm run jobs:bootstrap` corrido una vez sin las variables de reconstrucción — si el estado es "version vacía", debe terminar sin tocar nada y mostrar el diagnóstico.
- [ ] Host mostrado en el diagnóstico confirmado visualmente como el de la rama correcta, antes de pasar `PGBOSS_BOOTSTRAP_HOST_ESPERADO`.
- [ ] Corrido de nuevo con ambas variables (`PGBOSS_BOOTSTRAP_RECONSTRUIR_RAMA_DESECHABLE=1` y `PGBOSS_BOOTSTRAP_HOST_ESPERADO=<fragmento correcto>`) — debe completar y su propia verificación final (Sección 4.3c) debe pasar sin intervención adicional.
- [ ] `encolarConstruccionDataset`/`encolarGeneracionExportacion` probados contra esa rama (con datos sintéticos, nunca reales) para confirmar que ya no fallan con "Queue ... does not exist".
- [ ] Rama de Neon eliminada al cierre, igual que en la aceptación anterior.

---

## PR-B — documentación y validador de permisos R2 para `research/exports/*`

### 1. Auditoría del contrato de configuración (sin leer ni imprimir secretos)

Confirmado por código, no por inspección de valores reales:

- `src/infra/storage/r2.ts` y `src/infra/investigacion/almacenamientoExportacion.ts` leen, ambos, exactamente `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` vía la misma función `leerVariableObligatoria()` (duplicada en los dos archivos, lanza si falta cualquiera).
- `src/infra/investigacion/urlDescargaExportacion.ts` (PR8, firma de URL de descarga) usa las mismas 4 variables, con su propio cliente `S3Client` independiente.
- Endpoint construido siempre como `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, `region: "auto"` — patrón estándar de R2, sin nada atípico.
- Prefijo canónico único: `research/exports/` (constante `PREFIJO_EXPORTACIONES_INVESTIGACION`), con una clave válida restringida por regex a `research/exports/[A-Za-z0-9]+/[A-Za-z0-9]+\.(csv|json)` — cualquier otra clave se rechaza en código antes de tocar la red (`esClaveExportacionValida()`), independientemente de lo que el token de R2 permita o no.

### 2. Operaciones realmente usadas por el código (confirmadas una por una, no asumidas)

| Operación | Dónde se usa | Para qué |
|---|---|---|
| `PutObjectCommand` | `ClienteAlmacenamientoExportacionR2.subir()` (`almacenamientoExportacion.ts`) | Subir el archivo de exportación ya generado y anonimizado |
| `HeadObjectCommand` | `ClienteAlmacenamientoExportacionR2.existe()` (mismo archivo) **y** `ClienteAlmacenamientoR2.existeObjeto()` (`r2.ts`, Incremento 4) | Verificación de existencia sin descargar contenido (idempotencia) |
| `DeleteObjectCommand` | `ClienteAlmacenamientoExportacionR2.eliminar()` (`almacenamientoExportacion.ts`) | Limpieza de una solicitud cancelada/expirada (exactamente lo que pasó en tu aceptación: `objetoStorageKey=null` tras limpieza) |
| `GetObjectCommand` | `urlDescargaExportacion.ts`, dentro de `getSignedUrl()` | **No se llama directamente desde el servidor** — pero `getSignedUrl()` firma el comando con la credencial actual, y R2 valida esa firma contra los permisos reales de la credencial en el momento en que el navegador ejecuta el GET. Si la credencial no tiene permiso de lectura, la URL firmada se genera sin error aparente pero **la descarga real fallará** cuando el navegador la use. |
| *(ninguna)* `ListObjectsCommand`/`ListObjectsV2Command` | — | **No existe ninguna llamada de listado en todo el repositorio** (`grep -rn "ListObjects" src`: sin coincidencias). |

**Corrección de terminología (tu revisión):** `HeadObjectCommand` es una llamada del SDK de S3, no necesariamente una acción de permiso con nombre independiente. En el modelo estándar de S3, `HeadObject` normalmente se autoriza bajo la misma acción que `GetObject` (un HEAD es, en esencia, un GET sin cuerpo de respuesta). Cloudflare R2 expone sus propios niveles de permiso en el dashboard (históricamente agrupados como "Object Read", "Object Read & Write", etc., no necesariamente como una lista de acciones `s3:*` una por una) — **no documento aquí `s3:HeadObject` como una acción independiente**, porque no verifiqué en esta sesión si el dashboard real de Cloudflare R2 la expone así; si al configurar la credencial el dashboard sí ofrece un permiso separado y explícito para `HeadObject`, debe concederse junto con el resto, pero no lo doy por nombre aquí sin esa confirmación.

**Necesidad funcional** (en vez de nombres de acción que no puedo verificar sin el dashboard real): el token necesita poder **escribir** objetos (Put), **leer** objetos — lo que cubre tanto las comprobaciones de existencia (`HeadObject`, usadas hoy por `existe()`/`existeObjeto()` para idempotencia) como la descarga real detrás de la URL firmada (`GetObject`) — y **eliminar** objetos (Delete). **Sin ningún permiso de listado.**

**Conclusión sobre listado:** **no se concede.** Ninguna necesidad demostrada en el código — se deja fuera de la política mínima.

### 3. Necesidad mínima documentada para `research/exports/*`

Put, lectura (cubre HEAD de existencia y GET firmado de descarga), Delete. Sin listado. Los nombres exactos de acción/permiso a marcar dependen de cómo el dashboard de Cloudflare R2 los exponga en el momento real de crear o reemplazar el token — este documento describe la necesidad funcional verificada por código, no asume la forma exacta del formulario.

Alcance de recurso: idealmente acotado al prefijo `research/exports/*` dentro del bucket de R2 usado por el proyecto, no al bucket completo. **Nota honesta, no verificada en este documento:** no confirmé en esta sesión si el nivel de scoping de tokens de API de Cloudflare R2 disponible hoy permite restringir por prefijo de objeto además de por bucket — esto puede haber cambiado y depende de lo que el dashboard de R2 ofrezca en el momento real de crear la credencial. Si R2 solo permite acotar a nivel de bucket completo, las opciones son: (a) aceptar el alcance de bucket completo para el token de Investigación (el código ya restringe las claves válidas a ese prefijo de todas formas, como defensa en profundidad de software), o (b) usar un bucket dedicado exclusivamente a `research/exports/*` si el volumen/sensibilidad lo justifica — **decisión tuya, no de este documento.**

No se modifica Cloudflare, no se crea ni se rota ninguna credencial desde este repositorio ni desde esta sesión.

### 4. Checklist para que configures o reemplaces la credencial de R2 dev (fuera del repositorio)

- [ ] Entrar al dashboard de Cloudflare R2 → el bucket de desarrollo usado por ChainPulse.
- [ ] Crear (o revisar) un token de API con permisos de objeto: escritura y lectura/eliminación (lo que el dashboard de R2 agrupe como "Object Read & Write" o equivalente — confirmar ahí mismo si `HeadObject` se incluye en ese mismo nivel o aparece como permiso separado) — sin permiso de listado.
- [ ] Si el dashboard ofrece acotar por prefijo, acotarlo a `research/exports/*`; si no, decidir entre bucket completo o bucket dedicado (ver Sección 3).
- [ ] Confirmar que el token nuevo corresponde al **bucket de desarrollo**, no al de producción (la credencial de producción ya fue rotada y revalidada el 2026-12-03, según `fase8-checklist-aceptacion-operacion-lanzamiento-2026-12-02.md` — este bloqueo es específicamente del entorno dev).
- [ ] Actualizar `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/`R2_BUCKET_NAME` en el `.env` del entorno de desarrollo correspondiente (nunca commiteado).
- [ ] Avisar cuándo esté listo para correr la prueba diagnóstica de la Sección 5, o para repetir la aceptación completa.

### 5. Prueba diagnóstica segura (diseño; no se ejecuta en esta ronda)

Script nuevo propuesto: `scripts/diagnosticarPermisosR2.ts`.

- **Nunca corre automáticamente** (no se agrega a ningún `npm run` de CI, ni a ningún test suite normal) — se invoca a mano, y exige una variable de entorno explícita, p. ej. `R2_DIAGNOSTICO_PERMISOS_AUTORIZADO=1`, además de las 4 variables de R2 ya existentes. **Esta autorización se exige en cada corrida** — la variable no se persiste ni se asume de una corrida anterior; sin ella presente en ese momento, el script termina sin tocar la red.
- Usa **exclusivamente** una clave sintética, generada en el momento, válida según `esClaveExportacionValida()` (p. ej. `research/exports/diagnostico/${randomUUID().replace(/-/g, "")}.json`) — nunca una clave real de un dataset o solicitud existente — con un contenido mínimo no sensible (p. ej. `{"diagnostico":true}`).
- Estructura del script: un bloque `try` con los pasos de prueba y un bloque `finally` que ejecuta el `DeleteObject` de limpieza **siempre**, incluso si algún paso anterior lanzó — nunca una limpieza "mejor esfuerzo" al final del flujo normal, sino una garantía estructural del lenguaje (`finally` se ejecuta aunque el `try` lance).
- Pasos dentro del `try`, cada uno reportado por separado como OK/FALLA sin interrumpir en el primero que falle (así un reemplazo de credencial a medio configurar muestra exactamente qué permiso falta):
  1. `PutObject` de la clave sintética.
  2. `HeadObject` sobre esa misma clave (confirma que existe).
  3. Generar una URL firmada de descarga (reutilizando `FirmadorUrlDescargaExportacionR2`) y hacer un `fetch()` real contra esa URL para confirmar que la lectura firmada efectivamente funciona de punta a punta (no solo que se generó sin error).
- **Nunca imprime credenciales, la URL firmada completa, ni el contenido de la respuesta** — solo el resultado booleano de cada paso y, si falló, el nombre de la excepción y el código HTTP (mismo criterio que ya usa `existeObjeto()`/`existe()` para distinguir `404` de otros errores, sin exponer detalles sensibles).
- Se corre manualmente, **con tu autorización explícita en cada ejecución** — nunca como parte de un pipeline automático, y nunca con datos reales.

---

## Orden propuesto (ya acordado contigo, reconfirmado aquí)

1. **PR-A** — bootstrap y diagnóstico de pg-boss (Sección "PR-A" completa de este documento).
2. **PR-B** — documentación/validador de permisos R2 (Sección "PR-B" completa de este documento).
3. **Operación manual tuya** — configurar la credencial de R2 dev con alcance mínimo (checklist de la Sección 4 de PR-B).
4. **Repetición de la aceptación** — nueva rama Neon desechable, datos exclusivamente sintéticos, descarga y limpieza integral, esta vez verificando también el diagnóstico de PR-A y, opcionalmente, el script de PR-B antes de repetir el guion completo.

Ningún PR anterior se reabre ni se reescribe. No se inicia Incremento 7 hasta que estos dos bloqueos estén cerrados y la aceptación de Incremento 6 pase completamente. Nada de lo diseñado en este documento se implementó en esta ronda — queda a la espera de tu autorización explícita para abrir las ramas `codex/*` correspondientes.
