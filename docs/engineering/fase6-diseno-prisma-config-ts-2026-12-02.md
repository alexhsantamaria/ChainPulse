---
title: Fase 6 — diseño de prisma.config.ts (documento de solo diseño, sin implementación)
fecha: 2026-12-02
tipo: diseño — ningún código fue modificado en este documento
alcance: forma concreta del archivo prisma.config.ts que ChainPulse necesitará, independiente de si la migración a Prisma 7 completa (docs/engineering/diseno-migracion-prisma7-2026-12-02.md) se ejecuta ahora o después
relación con otros documentos: complementa la Sección 3/fila 1 y fila 3 de `diseno-migracion-prisma7-2026-12-02.md` (Fase 3) — ese documento identificó QUÉ debe moverse a `prisma.config.ts`; este documento diseña CÓMO se ve el archivo y en qué orden se construye
---

# Fase 6 — diseño de prisma.config.ts

## 0. Por qué esto es un documento separado

`prisma.config.ts` no es exclusivo de Prisma 7: Prisma lo soporta como mecanismo estable desde la rama 6.x, y de hecho el propio CLI de este repo ya emite la advertencia de obsolescencia sobre `package.json#prisma` en la versión instalada hoy (`^6.5.0` / `6.19.3` efectiva, confirmado en Fase 2). Eso significa que ChainPulse puede adoptar `prisma.config.ts` **ahora, sin subir a Prisma 7**, resolviendo de una vez la única pieza de configuración legado que tiene (`package.json` → `{"prisma": {"seed": "tsx prisma/seed.ts"}}`) y reduciendo el alcance real de la migración mayor cuando llegue su turno. Por eso este diseño se entrega en la Fase 6 (igual que los 5 warnings de ESLint: deuda pequeña, acotada, sin relación con decisiones de producto) y no se mezcla con el documento de migración de Prisma 7 de la Fase 3, que es sobre el salto de versión completo.

## 1. Estado actual verificado (no asumido)

- **`package.json`, bloque `"prisma"` (formato legado):** una sola clave, `{"seed": "tsx prisma/seed.ts"}`. No hay `schema` ni ninguna otra clave en ese bloque.
- **No existe `prisma.config.ts`** en la raíz del repositorio hoy.
- **`prisma/schema.prisma`:** `generator client` usa `provider = "prisma-client-js"` + `engineType = "client"` (ADR-0003, driver adapter sin binario nativo). `datasource db` declara 3 URLs vía variables de entorno: `url = env("DATABASE_URL")` (rol `chainpulse_app`, con RLS activo), `shadowDatabaseUrl = env("SHADOW_DATABASE_URL")` (para `migrate dev`, workaround de que Neon no da `CREATEDB` — ver Fase 2/ADR), `directUrl = env("SEED_DATABASE_URL")` (rol `neondb_owner`, bypasea RLS a propósito, usado por `migrate deploy` y por `prisma/seed.ts`).
- **`prisma/seed.ts`** ya construye su propio `PrismaClient` con `PrismaPg` (driver adapter) y lee `process.env.SEED_DATABASE_URL` directamente — no depende de que Prisma CLI se lo inyecte.
- **Scripts de RF24 (PowerShell, producción)** cargan `DATABASE_URL`/`SEED_DATABASE_URL` como variables de entorno del proceso antes de invocar `prisma migrate deploy`, explícitamente para nunca depender de un archivo `.env` en producción.

## 2. Qué entra en el `prisma.config.ts` propuesto, y qué NO

| Elemento | ¿Entra? | Razón |
|---|---|---|
| `migrations.seed` (reemplaza `package.json#prisma.seed`) | **Sí** | Es la única pieza de config legado real que existe hoy. Migración mecánica, 1:1, sin ambigüedad. |
| `schema` (ruta del archivo de esquema) | **Sí, explícito** | Hoy es implícito (`prisma/schema.prisma`, la ruta default). Declararlo explícito no cambia nada en tiempo de ejecución, pero dentro de `prisma.config.ts` según la documentación de Prisma el valor de `schema` se vuelve la fuente de verdad que el propio archivo de config consulta — mejor dejarlo explícito desde el día 1 que depender de un default implícito que podría cambiar de significado entre versiones. |
| `datasource.url` / `datasource.shadowDatabaseUrl` (reemplaza los campos del bloque `datasource` de `schema.prisma`) | **No en esta adopción temprana** | Estos campos en `schema.prisma` siguen siendo válidos y soportados en la rama 6.x — no hay advertencia de obsolescencia sobre ellos todavía (a diferencia de `package.json#prisma.seed`, que sí la tiene). Moverlos ahora sería adelantar trabajo de la Fase 3/Prisma 7 sin necesidad, y añade el riesgo ya documentado ahí (ambigüedad de `directUrl`, rol de Postgres distinto por URL) a un cambio que hoy es opcional. Se deja para cuando la migración a Prisma 7 se ejecute formalmente. |
| Carga de `.env` (`import "dotenv/config"` o similar) | **No** | Prisma 6.x todavía carga `.env` automáticamente para el CLI; este repo además ya tiene la disciplina inversa en producción (variables de entorno del proceso, nunca archivo `.env`, ver RF24). Agregar carga explícita de `dotenv` ahora sin necesidad introduce una dependencia nueva sin beneficio — se revisita en la migración a Prisma 7, que si elimina la carga automática. |
| `migrate.adapter` / configuración de driver adapter para el CLI de migraciones | **No investigado en este documento — abierto** | `src/infra/prisma/client.ts` ya usa el driver adapter para el *cliente en runtime*, pero no se confirmó en esta ronda si el **CLI** (`prisma migrate dev/deploy`) en la versión instalada hoy (6.19.3) también requiere o acepta un adapter declarado en `prisma.config.ts` para esas operaciones, o si sigue usando el motor de migraciones clásico independientemente del `engineType` del cliente. Queda como pregunta abierta para antes de implementar (Sección 4). |

## 3. Forma concreta propuesta (ilustrativa, no para copiar/pegar sin la validación de la Sección 4)

```ts
// prisma.config.ts — ChainPulse
// Reemplaza el bloque "prisma" (legado) de package.json, que Prisma
// marca obsoleto desde esta misma versión (6.19.3) y elimina en 7.
// Ver docs/engineering/fase6-diseno-prisma-config-ts-2026-12-02.md.
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
```

Deliberadamente mínimo: solo mueve lo que hoy vive en `package.json#prisma`, sin tocar `datasource` ni ninguna otra superficie. Esa es la diferencia de alcance frente al `prisma.config.ts` final que describe la Fase 3 para el salto completo a Prisma 7 (que sí necesitará las 3 URLs y, según lo que confirme la Sección 4 de este documento, posiblemente el adapter de migraciones).

## 4. Preguntas abiertas antes de implementar (ninguna respondida en esta ronda)

1. **¿El CLI de `prisma migrate` en 6.19.3 necesita un adapter declarado en `prisma.config.ts` para funcionar con `engineType = "client"`, o sigue usando su propio motor de migraciones (escrito en Rust, no en el `engineType` del cliente generado)?** No se encontró la respuesta en la documentación ya revisada para la Fase 3 — el `engineType` del generador afecta al *cliente* generado, no necesariamente al *CLI* de migraciones, pero esto no está confirmado contra el comportamiento real de la versión instalada. Hace falta correr `prisma migrate status` (comando de solo lectura, sin escribir nada) contra una base real con `prisma.config.ts` presente para confirmarlo empíricamente — **no se ejecutó en esta ronda** por estar fuera del alcance autorizado (sin consultas con credenciales).
2. **¿`prisma db seed` (usado por `npm run prisma:seed`) respeta `migrations.seed` de `prisma.config.ts` de la misma forma que respetaba `package.json#prisma.seed`, o hay alguna diferencia de comportamiento (por ejemplo, en qué directorio de trabajo corre `tsx`)?** Se asume que sí por ser el reemplazo 1:1 documentado por Prisma, pero no se verificó ejecutando el comando.
3. **¿Agregar `prisma.config.ts` en la raíz interactúa con algún paso de build de Vercel (Next.js) que hoy no espera ese archivo?** No se encontró ninguna mención a `prisma.config.ts` en `next.config.ts`, `vercel.json` (no existe) ni en los scripts de RF24 — razonablemente bajo riesgo, pero no confirmado en un Preview real.

## 5. Orden recomendado si se implementa esta adopción temprana (separada de la Fase 3)

1. Crear `prisma.config.ts` con exactamente el contenido mínimo de la Sección 3.
2. Eliminar el bloque `"prisma": {"seed": ...}` de `package.json`.
3. Responder la pregunta 1 de la Sección 4 corriendo `prisma migrate status` (solo lectura) en un entorno con credenciales reales — **requiere autorización explícita**, no se hizo aquí.
4. Responder la pregunta 2 corriendo `npm run prisma:seed` contra una base de prueba ya aislada (no `SEED_DATABASE_URL` de producción) — **requiere autorización explícita**, no se hizo aquí.
5. Si ambas respuestas son las esperadas (comportamiento idéntico), PR pequeño con los 2 cambios de archivo (crear `prisma.config.ts`, borrar el bloque de `package.json`) — candidato razonable a "PR pequeño e inequívoco" una vez validado, porque no toca ninguna decisión de producto; hoy se queda en diseño porque los pasos 3 y 4 necesitan datos/credenciales reales que esta ronda no está autorizada a usar.
6. Si alguna respuesta difiere de lo esperado, documentar el hallazgo y decidir si se pospone todo a la migración completa de Prisma 7 (Fase 3).
