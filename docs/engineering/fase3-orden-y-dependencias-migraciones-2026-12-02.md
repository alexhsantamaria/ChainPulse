---
title: Fase 3 — orden recomendado y dependencias entre las 5 migraciones mayores
fecha: 2026-12-02
tipo: documento consolidado — ningún código, dependencia ni configuración fue modificado
alcance: síntesis de los 5 documentos de diseño de migración mayor (Vitest 5, Zod 4, Prisma 7, Next.js 16, @sentry/nextjs 11) más la revalidación de los 2 spikes previos (2026-11-27) contra el SHA actual de main
---

# Fase 3 — síntesis: orden recomendado y dependencias entre migraciones mayores

Este documento no repite el detalle de cada migración — ver los 5 documentos individuales en `docs/engineering/`:

- `spike-migracion-vitest5-2026-11-27.md` (existente, revalidado en este documento — ver Sección 1)
- `spike-migracion-zod4-2026-11-27.md` (existente, revalidado en este documento — ver Sección 1)
- `diseno-migracion-prisma7-2026-12-02.md` (nuevo)
- `diseno-migracion-nextjs16-2026-12-02.md` (nuevo)
- `diseno-migracion-sentry11-2026-12-02.md` (nuevo)

Ninguna de las 5 migraciones se implementa en esta ronda. Este documento cierra los 2 puntos que el usuario pidió explícitamente para "cada" diseño y que los 2 spikes previos (escritos antes de que existiera el pedido formal de esta ronda) no traían en una sección propia: **estrategia de rollback** y **dependencias entre migraciones**/orden recomendado. Los 3 documentos nuevos ya incluyen ambas secciones nativamente.

## 1. Revalidación de los 2 spikes previos contra el SHA actual

Los spikes de Vitest 5 y Zod 4 se escribieron el 2026-11-27 sobre `main @ b250086ddbf7015cafa5c4fef9f8038b5ce72f6d`. `main` avanzó desde entonces (nuevos pipelines de KPI: Tiempo de Detección, Tiempo de Decisión, Tiempo de Recuperación, Stockout zona horaria, Variabilidad de lead time) hasta el SHA actual de esta ronda, `5f4cf1c0bb3647e523914a4357626372d3b31560`. Se repitieron los mismos greps que cada spike documenta, sobre el SHA actual:

### Vitest 5 — spike de 2026-11-27, revalidado

| Métrica del spike original | Valor original (`b250086d`) | Valor revalidado (`5f4cf1c`) |
|---|---|---|
| Archivos con `vi.mock`/`vi.hoisted` | 74 | 98 |
| Archivos con `vi.fn`/`vi.spyOn` | 90 | 111 |
| Archivos con `vi.fn`/`vi.spyOn` **sin** `clearAllMocks`/`resetAllMocks`/`restoreAllMocks` propio (el riesgo real de la Sección 3 del spike) | 25 | **27** (lista exacta recalculada: ver más abajo) |
| `vitest/coverage` entrypoint | 0 usos (sin confirmar en el spike original) | 0 usos — **confirmado, cierra esa incógnita** |
| `expect.extend(` (matchers custom) | 0 usos (sin confirmar) | 0 usos — **confirmado, cierra esa incógnita** |
| `toThrow('')`/`toThrow("")` | sin confirmar | 0 usos en código real (el único hit es el propio spike citando el patrón) — **confirmado, cierra esa incógnita** |
| `test.sequential`/`describe.sequential` | 0 usos | 0 usos en código real (mismo caso: el único hit es el propio spike mencionándolos) — confirmado sin cambios |

**Veredicto: el spike sigue siendo válido en su totalidad.** El crecimiento de 74→98 y 90→111 es proporcional al crecimiento general del repo (nuevos pipelines de KPI desde el 27 de noviembre) y no cambia ningún punto cualitativo de la Sección 4 del spike (todas las filas "No aplica" siguen sin aplicar). El único número que cambia de forma que importa es el de archivos en riesgo real (25→27); la lista exacta y actualizada:

```
scripts/rf19/__tests__/restablecer-mfa-plataforma-mantenimiento.test.ts
scripts/rf20/__tests__/calibrarExtractor23505RamaTemporal.test.ts
src/app/plataforma/rf20/versiones/[versionId]/__tests__/PreguntasEditor.test.ts
src/infra/__tests__/flujosMutacion.integration.test.ts
src/infra/__tests__/retencion.test.ts
src/infra/auth/__tests__/etiquetaErrorSegura.test.ts
src/infra/auth/__tests__/mfaPlataforma.test.ts
src/infra/auth/__tests__/sessionPlataforma.test.ts
src/infra/jobs/__tests__/pgBoss.test.ts
src/infra/jobs/__tests__/purgaHuellaOrigenJob.test.ts
src/infra/kpis/__tests__/historicoObservacionKpi.test.ts
src/infra/kpis/acciones/__tests__/derivarOrigenActual.test.ts
src/infra/kpis/cobertura/__tests__/confirmarColumnasSospechosasReconocidas.integration.test.ts
src/infra/kpis/cobertura/__tests__/confirmarConcurrencia.integration.test.ts
src/infra/kpis/cobertura/__tests__/confirmarNoDependeDeOtraConfirmacion.integration.test.ts
src/infra/kpis/cobertura/__tests__/importar.test.ts
src/infra/kpis/cobertura/__tests__/resumenCobertura.test.ts
src/infra/kpis/otifProveedor/__tests__/persistir.test.ts
src/infra/prisma/__tests__/esquemaDescartableRamas.test.ts
src/infra/public/__tests__/persistirHallazgos.test.ts
src/infra/queries/__tests__/aceptacionIncremento5.test.ts
src/infra/queries/__tests__/presupuestoComputo.test.ts
src/infra/queries/rendimiento/__tests__/cargaConsultasHelpers.test.ts
src/infra/rateLimit/__tests__/registrarIntento.test.ts
src/infra/rf20/__tests__/consultas.test.ts
src/infra/rf20/__tests__/gobernanzaVersiones.test.ts
src/lib/evaluacionExpres/__tests__/api.test.ts
```

Nota: esta lista crece en cada ronda que agregue pipelines nuevos con mocks sin limpieza explícita — debe recalcularse una vez más, con el mismo método, inmediatamente antes de implementar (no asumir que sigue siendo válida si pasa más tiempo).

### Zod 4 — spike de 2026-11-27, revalidado

| Métrica del spike original | Valor original | Valor revalidado |
|---|---|---|
| Archivos que importan `zod` | 31 | 32 |
| `.Enum`/`.Values` encadenados a `z.enum()` | pendiente de grep final (incógnita abierta) | 0 usos — **confirmado, cierra esa incógnita** |
| `z.number()` con `.int()`/`.safe()` | pendiente de grep final (6 usos de `z.number()`, sin distinguir cuáles) | **3 sitios exactos identificados:** `src/app/api/ciclos/[id]/respuestas/route.ts:14`, `src/app/api/plataforma/rf20/versiones/[versionId]/reordenar/schema.ts:4`, `src/app/api/plataforma/rf20/versiones/[versionId]/preguntas/schema.ts:5` — los 3 usan `.int()`, ninguno usa `.safe()` |
| Los 4 sitios de acceso a objetos de error (`.issues`/`.flatten()`) | 4 sitios listados | **Mismos 4 sitios, sin cambios** (confirmado línea por línea) |

**Veredicto: el spike sigue siendo válido en su totalidad**, y las 2 incógnitas que dejaba abiertas explícitamente (Secciones 3.2 y 3.6 del spike) quedan cerradas por este documento: `.Enum`/`.Values` no se usa en ningún punto (riesgo descartado), y los 3 usos reales de `.int()` en `z.number()` son sobre valores enteros pequeños (calificación de cuestionarios 1-5, campos de orden) sin ningún uso de `.safe()` — coherente con el veredicto de riesgo "bajo-medio" ya dado por el spike original, sin necesidad de revisarlo al alza.

## 2. Rollback — criterio común a las 5 migraciones

Ninguna de las 5 migraciones de esta ronda modifica el esquema de base de datos ni requiere una migración de datos (`prisma/migrations/`) — son cambios de dependencias, configuración y, en el caso de Sentry, una pieza acotada de código de scrubbing. Esto simplifica el rollback de las 5 a un patrón común:

1. Cada migración se implementa en su propia rama, abierta desde `main` limpio, nunca mezclada con otra de las 5.
2. Si la validación en copia aislada (mismo patrón de Fase 1/2: `git archive` + `npm ci`) falla, la rama se abandona sin fusionar — costo cero de rollback real.
3. Si se fusiona y la regresión aparece recién en Preview/Production, el rollback es el mecanismo nativo de Vercel ("Promote to Production" sobre el deploy anterior) — no hay pasos de base de datos que revertir en ninguna de las 5.
4. La única excepción parcial es @sentry/nextjs 11 (Sección 8 de ese diseño): los eventos ya enviados a Sentry con datos sin scrubbear no son reversibles retroactivamente — por eso ese diseño exige la prueba de caracterización del scrubbing *antes* del bump, no como mitigación posterior.

## 3. Mapa de dependencias entre las 5 migraciones

```
Vitest 5 ──────────────┐
                        ├──(comparten el grupo de advisories glob/minimatch — NO CONFIRMADO, ver abajo)──→ @sentry/nextjs 11
Zod 4 (independiente)  │
                        │
Prisma 7 ───────(outputFileTracingIncludes, next.config.ts)───→ Next.js 16
                                                                      │
@sentry/nextjs 11 ──────(next.config.ts ya parcialmente migrado)────┘
```

- **Zod 4 es completamente independiente** de las otras 4 — puede implementarse en cualquier momento, sin coordinación.
- **Vitest 5 y @sentry/nextjs 11 comparten el grupo de advisories `glob`/`minimatch`** de la matriz de Fase 1, pero el diseño de Sentry 11 (Sección 2) señala que esto **no está confirmado con evidencia directa** — la guía oficial de Sentry no menciona `glob`/`minimatch`. Antes de declarar ese grupo cerrado en el documento de cierre de fase (Fase 7), hay que implementar ambas migraciones en una rama aislada conjunta y correr `npm audit` para confirmarlo empíricamente, no asumirlo del diseño.
- **Prisma 7 y Next.js 16 comparten el workaround `outputFileTracingIncludes`** en `next.config.ts` — si Prisma 7 cambia la ruta de salida del cliente generado, ese workaround debe actualizarse en el mismo cambio o se repite el incidente de producción de 2026-10-08.
- **@sentry/nextjs 11 y Next.js 16 comparten `next.config.ts`** — pero en sentido favorable: la forma de configuración que Sentry v11 exige (`/config` subpath, `webpack.treeshake...` anidado) **ya está implementada** en este repo desde antes de esta ronda.

## 4. Orden recomendado (consolidado de los 5 documentos individuales)

1. **Zod 4** — menor riesgo (bajo-medio), sin dependencias, 2 incógnitas ya cerradas por este documento (Sección 1).
2. **Vitest 5** — riesgo medio concentrado en un punto acotado (27 archivos de revisión manual, lista ya en mano), sin dependencias de implementación (la dependencia con Sentry 11 es solo de verificación del advisory compartido, no de orden de implementación).
3. **Prisma 7** — riesgo medio-alto, independiente de implementación, pero su resultado (ruta de salida del cliente) debe confirmarse antes de congelar el workaround de Next 16.
4. **@sentry/nextjs 11** — implementar la migración de scrubbing (`beforeSendSpan`) con su prueba de caracterización en el mismo PR que el bump; después o junto con Next.js 16 por la configuración compartida.
5. **Next.js 16** — último, por su dependencia con Prisma 7 (`outputFileTracingIncludes`) y la coordinación con Sentry 11; además es el punto donde hay que confirmar o descartar el cierre del advisory de `postcss` embebido, que cambia el valor de seguridad del cierre de fase completo.

Después de implementar Vitest 5 y @sentry/nextjs 11 (los 2 que comparten el grupo `glob`/`minimatch`), correr `npm audit` sobre esa combinación específica antes de dar ese grupo por cerrado en el documento de Fase 7.

## 5. Qué sigue pendiente de autorización independiente

Ninguno de los 5 saltos mayores se implementa en esta ronda, por instrucción expresa. Cuando Alex autorice implementar alguno, cada documento individual ya trae su propia Sección de "estrategia de migración" como plan de PR separable — no hace falta volver a diseñarlos, solo abrir la rama correspondiente y seguir los pasos ya enumerados.
