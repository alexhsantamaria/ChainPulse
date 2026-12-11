---
tipo: runbook
area: infra/jobs
titulo: "pg-boss: 'version' vacia en una rama Neon schema-only"
fecha: 2026-12-11
relacionado:
  - docs/engineering/diseno-pr-a-pr-b-bloqueos-aceptacion-investigador-2026-12-11.md
  - scripts/bootstrapPgBoss.ts
  - scripts/reconstruirPgBoss.ts
  - src/infra/jobs/pgBossBootstrapComun.ts
---

# Runbook: `"pgboss".version` vacia en una rama Neon schema-only

## Cuando se usa este runbook

`npm run jobs:bootstrap` (o la primera llamada real a `obtenerBoss()` en
runtime) falla con uno de estos dos mensajes:

- `npm run jobs:bootstrap` imprime: `FALLO CERRADO: "pgboss".version existe
  pero esta vacia.`
- En runtime, `obtenerBoss()` lanza un error que menciona
  `runbook-pgboss-rama-neon-desechable.md` (el mensaje traducido de
  `"pg-boss database requires migrations"` -- ver
  `src/infra/jobs/pgBoss.ts`, `traducirErrorStartPgBoss`).

Esto pasa casi siempre porque la rama de Neon se creo "schema-only" (copia
la estructura de las tablas pero no sus filas) a partir de una rama que ya
tenia pg-boss instalado: la tabla `"pgboss".version` existe (viene en el
schema copiado) pero quedo con 0 filas (los datos no se copiaron).

## Por que `npm run jobs:bootstrap` no repara esto solo

Confirmado empiricamente (Postgres 16 local desechable + `pg-boss@12.33.0`
real, 2026-12-11 -- ver el diseno revisado, Seccion 4.1/4.2): un
`boss.start()` normal, corrido contra una base en este estado exacto,
**termina sin lanzar ningun error y sin reparar nada**. `Contractor.start()`
(node_modules/pg-boss/dist/contractor.js) solo sabe manejar dos casos: "no
esta instalado en absoluto" (crea todo) o "esta instalado con una version
numerica menor a la esperada" (migra). "La tabla existe pero esta vacia"
(`schemaVersion()` devuelve `null`) no encaja en ninguno de los dos casos:
no entra al `if` de instalado (porque la comprobacion de version falla), y
tampoco se trata como "no instalado". Es un hueco silencioso del propio
pg-boss.

El error visible ("pg-boss database requires migrations") no lo lanza
`start()` -- lo lanza `Contractor.check()`, un metodo DISTINTO que solo se
ejecuta en el camino de runtime (`obtenerBoss()`, con
`createSchema:false, migrate:false`). Por eso el sintoma tipico es: el
bootstrap "parece" terminar bien (si todavia no se habia agregado el
diagnostico fail-closed) y el error real recien aparece mas tarde, en la
primera llamada real desde la aplicacion.

Por esta razon, `scripts/bootstrapPgBoss.ts` **nunca** intenta reparar este
caso -- lo diagnostica y falla cerrado, remitiendo aca.

## Reparacion -- SOLO en una rama Neon desechable

La unica reparacion confirmada es destructiva: `DROP SCHEMA "pgboss"
CASCADE` seguido de un `boss.start()` con opciones por defecto (recrea todo
desde cero). Esto **borra todos los jobs y colas existentes** en el schema
`pgboss` -- aceptable unicamente en una rama de desarrollo/Neon desechable
sin trafico real, nunca en produccion.

Esta reparacion vive, a proposito, en un script separado de
`bootstrapPgBoss.ts`:

```bash
# 1. Confirmar el hostname real -- SEED_DATABASE_URL en .env.
#    (no copiar el host de este runbook: usar el de tu .env real).

# 2. Correr el script de reconstruccion, confirmando intencion Y el
#    hostname EXACTO (no un fragmento) como variables de entorno:
RECONSTRUIR_PGBOSS_INTENCION=1 RECONSTRUIR_PGBOSS_EN=<el-hostname-exacto-de-tu-SEED_DATABASE_URL> \
  npx tsx scripts/reconstruirPgBoss.ts
```

Si `RECONSTRUIR_PGBOSS_EN` no coincide EXACTAMENTE (ni como substring, ni
con mayusculas/minusculas distintas) con el host real extraido de
`SEED_DATABASE_URL`, el script aborta sin tocar nada y muestra el host real
para que se pueda copiar correctamente.

Antes del `DROP`, el script muestra unicamente: el hostname confirmado y el
conteo agregado de jobs/colas existentes (nunca credenciales, nunca
payloads de jobs) -- para que se pueda juzgar el impacto antes de que sea
irreversible.

Despues de reconstruir, el script verifica OBLIGATORIAMENTE (y falla con
`exit(1)` listando exactamente que no se cumplio si algo no cuadra):

1. `"pgboss".version` tiene exactamente 1 fila valida.
2. Las 4 colas esperadas existen (`purgar-huellas-origen`,
   `procesar-importacion-csv`, `construir-dataset-version`,
   `generar-exportacion-investigacion`).
3. Las 3 colas que usan `singletonKey` (todas menos la de purga) tienen
   `policy='exclusive'`.
4. `chainpulse_app` tiene sus grants de datos sobre el schema.
5. Una instancia de runtime (`createSchema:false, migrate:false`, igual que
   `obtenerBoss()`) arranca sin lanzar ningun error.

Si la verificacion pasa, ya se puede volver a correr la aplicacion contra
esa rama con normalidad -- no hace falta correr tambien
`npm run jobs:bootstrap` despues (el script de reconstruccion ya deja las 4
colas creadas y los grants otorgados).

## Lo que este script NUNCA hace

- No corre desde CI, ni desde ningun git hook, ni desde ningun pipeline de
  despliegue, ni es invocado automaticamente por la aplicacion -- es
  exclusivamente manual, bajo intervencion humana.
- No existe ninguna variable de entorno ni bandera que permita saltarse la
  verificacion del hostname, ni que habilite esta reconstruccion contra un
  entorno de produccion.
- No imprime la cadena de conexion completa ni ninguna credencial -- solo
  el hostname (lo que el operador ya tiene que conocer para confirmarlo) y
  conteos agregados.

## Si la verificacion final falla

El schema puede haber quedado en un estado parcial. No se reporta exito y
el proceso termina con `exit(1)` listando exactamente que verificacion no
paso. En ese caso, no se debe usar esa rama de Neon para nada real -- hay
que decidir manualmente si reintentar el script (es idempotente en el
sentido de que vuelve a hacer `DROP SCHEMA` desde cero) o descartar la rama
y crear una nueva.
