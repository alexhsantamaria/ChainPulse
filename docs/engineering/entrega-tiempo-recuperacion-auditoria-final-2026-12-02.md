# Entrega: pipeline Tiempo de recuperación + auditoría transversal final de los diez KPI

**Fecha:** 2026-12-02
**Base:** `2d3bd8074d788a48c52c876f817160738e12b99b` (merge de PR #51, `main` ≡ `origin/main` en el momento de crear la rama)
**Rama:** `codex/kpi-tiempo-recuperacion-pipeline`
**Autor del corte:** Claude (Cowork), para Alex Santamaria, vía puente de dispositivo al repositorio autoritativo del Mac.

## 1. Alcance de este corte

Pipeline funcional completo de **Tiempo de recuperación** (tercer y último KPI del grupo "tiempo entre dos hitos de un incidente operativo", junto a Tiempo de detección y Tiempo de decisión, ya mergeados) más la auditoría transversal final de los diez códigos canónicos del catálogo de KPI.

### 1.1 Semántica de Tiempo de recuperación

- Fuente: registro común `IncidenteOperativo` (el mismo que usan Detección y Decisión; no se duplica la captura, se reutiliza `/dashboard/incidentes`).
- Hito inicial del período: `interrumpioEn` (selección inclusiva: `interrumpioEn >= inicio` y `interrumpioEn < finExclusivo`).
- Cálculo: `recuperadoEn − interrumpioEn`, vía el motor ya existente `calcularTiempoRecuperacion()` (`src/engine/kpis/tiempoRecuperacion.ts`) — **no se modificó** el motor.
- Un incidente sin `recuperadoEn` se excluye y se reporta como incompleto; nunca se convierte a cero. Un valor real de 0 horas (recuperación inmediata) es válido y se conserva tal cual.
- Persistencia idempotente en `ObservacionKpi`, `fuente: "incidentes"`, clave única `cadenaId_definicionKpiId_periodoInicio_periodoFin_fuente`, usando siempre el resultado calculado en el servidor (nunca un valor preagregado del cliente).
- Todas las consultas/escrituras con alcance de tenant usan `tenantClient(empresaId)`.
- Mismas compuertas de autenticación que Detección y Decisión (`requireAdminOrRedirect` en la página, `requireAdmin`/`requireSession` en las rutas API).

### 1.2 Inventario literal del corte (15 archivos)

**Nuevos (10):**
- `src/infra/kpis/tiempoRecuperacion/declarar.ts`
- `src/infra/kpis/tiempoRecuperacion/persistir.ts`
- `src/infra/kpis/tiempoRecuperacion/__tests__/declarar.test.ts`
- `src/infra/kpis/tiempoRecuperacion/__tests__/persistir.test.ts`
- `src/app/api/kpis/tiempo-recuperacion/observaciones/route.ts`
- `src/app/api/kpis/tiempo-recuperacion/observaciones/previsualizar/route.ts`
- `src/app/api/kpis/tiempo-recuperacion/observaciones/confirmar/route.ts`
- `src/app/dashboard/kpis/tiempo-recuperacion/page.tsx`
- `src/app/dashboard/kpis/tiempo-recuperacion/DeclaracionTiempoRecuperacionWizard.tsx`
- `src/app/dashboard/kpis/tiempo-recuperacion/observaciones/[id]/page.tsx`

**Modificados (5):**
- `src/infra/kpis/catalogoPipelineKpi.ts` — se activan las 4 compuertas de `TIEMPO_RECUPERACION` (antes `null`): `persistencia`, `detalle`, `historico`, `acciones`, las cuatro en `"OBSERVACION_KPI"`.
- `src/app/dashboard/kpis/_compartido/DetalleObservacionKpi.tsx` — se ensancha `CodigoHabilitado` y `RUTA_HISTORIAL` con `TIEMPO_RECUPERACION`; se agrega la tabla `MENSAJE_CERO_REAL_POR_CODIGO` (corrección transversal de CERO_REAL, ver sección 3).
- `src/infra/kpis/__tests__/catalogoPipelineKpi.test.ts` — prueba positiva de activación de Tiempo de recuperación; prueba exhaustiva nueva "ningún código queda sin ninguna capacidad habilitada"; se retira la prueba obsoleta que afirmaba que Tiempo de recuperación seguía con las 4 compuertas en `null`.
- `src/infra/kpis/__tests__/estadoVisualizacion.test.ts` — pruebas positivas de habilitación (detalle/histórico/acciones) para Tiempo de recuperación; se retiran/renombran las pruebas que asumían algún KPI aún pendiente.
- (El quinto modificado es el propio `DetalleObservacionKpi.tsx`, ya contado arriba; en total son 5 archivos `M`, 10 archivos nuevos.)

No se tocó el motor (`tiempoEntreEventos.ts` / `tiempoRecuperacion.ts`), `prisma/schema.prisma`, migraciones, seeds, `package.json`, `package-lock.json`, ni configuración de producción.

## 2. Auditoría transversal final de los diez KPI

| # | Punto de auditoría | Resultado |
|---|---|---|
| 1 | Catálogo exhaustivo sobre los 10 códigos | OK — prueba `cubre exhaustivamente los 10 codigos canonicos, sin entradas extra` (ya existía, sigue en verde). |
| 2 | Cada capacidad anunciada tiene implementación real | OK — las 8 entradas `OBSERVACION_KPI` (OTIF, Fill Rate, Lead time, Stockout, Variabilidad, Detección, Decisión, Recuperación) usan el mismo adaptador genérico con código real; Cobertura y OTIF Proveedor usan sus adaptadores dedicados, también reales. |
| 3 | Persistencia/detalle/histórico/acciones iguales a adaptadores existentes | OK — Recuperación reutiliza exactamente el patrón de Detección/Decisión (mismo componente compartido, misma ruta de historial, mismo wizard). |
| 4 | Ningún enlace de KPI habilitado termina en 404 | OK — `/dashboard/kpis/tiempo-recuperacion` y `/dashboard/kpis/tiempo-recuperacion/observaciones/[id]` existen en este mismo corte (a diferencia de Lead time en el incremento 5, que sí dejó un enlace pendiente documentado en su momento). |
| 5 | Los wrappers de detalle aceptan exactamente los códigos genéricos habilitados | OK — `CodigoHabilitado` lista exactamente 8 códigos: OTIF, FILL_RATE, LEAD_TIME, STOCKOUT, VARIABILIDAD_LEAD_TIME, TIEMPO_DETECCION, TIEMPO_DECISION, TIEMPO_RECUPERACION. |
| 6 | Cobertura y OTIF Proveedor conservan sus adaptadores dedicados | OK — no se tocaron sus entradas en `catalogoPipelineKpi.ts`; nunca se fuerza su contrato al genérico. |
| 7 | OTIF Proveedor conserva `historico: null` y `acciones: null` | OK — confirmado sin cambios; no apareció evidencia técnica bloqueante que justificara tocarlo. |
| 8 | Hito inicial correcto en los tres KPI de incidente | OK — Detección: `ocurrioEn`; Decisión: `detectadoEn`; Recuperación: `interrumpioEn` (este corte). |
| 9 | Los tres excluyen el hito final faltante, nunca lo convierten a cero | OK — los tres delegan en `calcularTiempoEntreEventos`, que excluye filas con `fin === null`; probado explícitamente en `declarar.test.ts` de los tres pipelines. |
| 10 | Los diez KPI clasificados correctamente por unidad y dirección | OK — verificado en `catalogoPipelineKpi.ts`: los tres KPI de incidente usan `unidad: "HORAS"` y `direccion: "MENOR_ES_MEJOR"` (menos tiempo es mejor), consistente entre Detección/Decisión/Recuperación. |
| 11 | Ningún comentario o prueba sigue hablando de KPI "pendientes" tras habilitar Recuperación | OK — se retiraron o renombraron las pruebas que asumían compuertas en `null`; las menciones restantes de "pendiente(s)" en el repo son narrativa histórica correcta (ej. "primer/segundo/tercer KPI activado de los seis pendientes", referida al cohorte original del incremento 5), nunca una afirmación presente de incompletitud. |

## 3. Corrección transversal del mensaje CERO_REAL

Se agregó la tabla `MENSAJE_CERO_REAL_POR_CODIGO` en `DetalleObservacionKpi.tsx`, con mensajes específicos para los tres KPI de tiempo de incidente (más el ya existente de Variabilidad, sin cambios):

- `TIEMPO_DETECCION`: "Detección inmediata: los incidentes evaluados fueron detectados en el mismo instante de su ocurrencia."
- `TIEMPO_DECISION`: "Decisión inmediata: los incidentes evaluados fueron decididos en el mismo instante de su detección."
- `TIEMPO_RECUPERACION`: "Recuperación inmediata: los incidentes evaluados fueron recuperados en el mismo instante de su interrupción."

El mensaje genérico original de CERO_REAL se conserva sin cambios para OTIF, Fill Rate, Lead time y Stockout (los únicos 4 códigos que, además de Variabilidad y los tres de incidente, pasan por este componente compartido; Cobertura y OTIF Proveedor nunca llegan a él). No se tocó ningún otro texto ni se rediseñó la UX.

Pruebas de regresión agregadas en `DetalleObservacionKpi.test.ts` (las 5 exigidas): mensaje específico de TIEMPO_DETECCION con valor 0, de TIEMPO_DECISION con valor 0, de TIEMPO_RECUPERACION con valor 0, OTIF con valor 0 conservando el mensaje genérico original (prueba preexistente, sin cambios), y Variabilidad con valor 0 conservando su tratamiento específico (prueba preexistente, sin cambios).

## 4. Validación aislada

Se construyó una copia aislada vía `git archive 2d3bd807... | tar -x`, se superpusieron únicamente los 15 archivos literales del corte, y se verificó identidad SHA-256 origen↔copia para cada uno (15/15 coincidencias exactas) antes de instalar dependencias.

- `npm ci --no-audit --no-fund --ignore-scripts`: **OK**, exit 0, 792 paquetes (sin `.env` real).
- Pruebas focalizadas (declarar/persistir de Recuperación, catálogo, estado de visualización, detalle compartido, dominio y servicio de incidentes, rutas API de incidentes): **131/131 OK**, 9 archivos.
- Suite completa: **2302 pruebas, 2247 OK, 55 fallidas en 12 archivos** en la primera corrida.
  - Se detectó y corrigió un defecto de TypeScript atribuible a este corte: la nueva prueba exhaustiva en `catalogoPipelineKpi.test.ts` indexaba `PIPELINES_KPI[codigo]` con una clave genérica (no literal), lo que colapsa a tipo `never` en TS dado que `PIPELINES_KPI` es `as const satisfies Record<...>` (tipos heterogéneos por clave). Corregido con un cast explícito a `ConfiguracionPipelineKpi`, aplicado en working tree y copia aislada, con verificación SHA-256 posterior y re-test (13/13 OK).
  - Una falla (`evaluations/[id]/complete`, timeout a 5000ms) resultó ser un artefacto de contención por paralelismo de la corrida completa, sin ninguna relación con este corte: se re-ejecutó en aislamiento y pasó en 1.6s. No atribuible al corte.
  - Las 11 falla restantes (en 11 archivos: `scripts/perf/*`, `scripts/rf20/*`, `src/infra/rf20/*`, `src/infra/rf24/*`, `src/infra/pruebaRevocacion/*`, y la ruta de confirmación de importaciones de Cobertura) son exactamente la causa ambiental, ya documentada en los tres cortes anteriores (Variabilidad, Tiempo de detección, Tiempo de decisión): `binaries.prisma.sh` está bloqueado (403), por lo que `prisma generate` no puede ejecutarse y el stub de `@prisma/client` carece de `PrismaClient`, `Prisma`, `EstadoDato`, etc. — confirmado en el mensaje de error literal (`Cannot find module '.prisma/client/default'`) en cada caso.
- Typecheck `tsc --noEmit --incremental false`: mismos errores ambientales de siempre (TS2305 por el stub de `@prisma/client`, TS7006 en los `.map()` de las páginas de KPI) en los `persistir.ts`/`page.tsx` de **todos** los KPI, incluido el nuevo `tiempoRecuperacion` (mismo patrón exacto, nada nuevo). El único error no ambiental (la prueba del catálogo) se corrigió y se reconfirmó limpio.
- ESLint focalizado sobre los archivos del corte: **sin hallazgos** (exit 0).
- `git diff --check`: **exit 0**, sin errores de espacio en blanco.
- Intento de build (`next build`): **no concluyente en este entorno** — el puente de dispositivo no sostiene un proceso en segundo plano entre llamadas (se verificó: el build se interrumpe al cerrarse la llamada de shell, sin dejar proceso huérfano), y de todas formas `next build` ejecuta type-check en build time, que fallaría por la misma causa ambiental ya documentada (stub de `@prisma/client`). No se intentó generar el cliente de Prisma real (requeriría red/credenciales fuera de alcance). Mismo resultado inconcluso que en los tres cortes anteriores.

## 5. Confirmaciones de alcance

- No se modificó `prisma/schema.prisma`, ninguna migración, ningún seed, `package.json` ni `package-lock.json`.
- No se modificó ningún motor de cálculo (`src/engine/kpis/*`).
- No se ejecutó Neon, `prisma migrate`, `prisma db push`, ninguna semilla real, ninguna integración real, ninguna carga de datos real, ningún deploy manual.
- No se tocó el stash preexistente, otros worktrees, cuarentenas existentes (solo se agregó contenido nuevo dentro de la cuarentena ya establecida), ramas no relacionadas, ni copias de Project fuera del repositorio.

## 6. Deuda técnica remanente tras este corte

- El bloqueo de `binaries.prisma.sh` sigue siendo la causa raíz ambiental de todas las fallas de prueba/typecheck no atribuibles a ningún corte; persiste igual que en los tres cortes anteriores y no se puede resolver desde este entorno.
- La página de historial dedicada para Lead time sigue pendiente de construir (limitación heredada del incremento 5, sin relación con este corte).
- Ningún otro KPI funcional queda sin activar: los diez códigos canónicos tienen ya su conjunto completo de capacidades (8 genéricas + 2 dedicadas).

## 7. Commit y push

Ver el reporte consolidado de la conversación para el SHA de commit, el resultado del intento de push y, si Cowork lo bloqueó, el comando exacto de PowerShell a ejecutar manualmente.
