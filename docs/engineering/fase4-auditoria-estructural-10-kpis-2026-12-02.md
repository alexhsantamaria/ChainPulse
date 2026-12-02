---
title: Fase 4 — auditoría estructural de los 10 KPIs del catálogo
fecha: 2026-12-02
tipo: auditoría estructural de solo lectura — ningún código, dato ni configuración fue modificado
alcance: inventario de rutas, capacidades, cobertura de pruebas automatizadas, permisos y navegación de los 10 KPIs, sobre `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560`
fase: Fase 4 de la ronda integral de cierre técnico autorizada el 2026-12-02
---

# Fase 4 — auditoría estructural de los 10 KPIs

## 0. El catálogo vigente (verificado contra el repositorio, no asumido)

El décimo KPI, no listado explícitamente en la instrucción original, es **OTIF_PROVEEDOR** — confirmado desde la fuente única de verdad del catálogo: `src/infra/kpis/catalogoPipelineKpi.ts`, que satisface `Record<CodigoKpi, ConfiguracionPipelineKpi>` (si faltara o sobrara un código, el `as const satisfies` no compilaría). Los 10 códigos exactos: `OTIF`, `FILL_RATE`, `STOCKOUT`, `COBERTURA`, `LEAD_TIME`, `VARIABILIDAD_LEAD_TIME`, `OTIF_PROVEEDOR`, `TIEMPO_DETECCION`, `TIEMPO_DECISION`, `TIEMPO_RECUPERACION`.

## 1. Matriz estructural (rutas, capacidades, cobertura automatizada)

| KPI | Página (captura) | Detalle | Histórico/análisis | Acciones | Confirmación | Pruebas automatizadas |
|---|---|---|---|---|---|---|
| OTIF | `/dashboard/kpis/otif` (`DeclaracionOtifWizard`) | `observaciones/[id]` | genérico (`ObservacionKpi`) | genérico (`AccionesDecisionKpi`) | `previsualizar`/`confirmar` | **5 archivos** |
| FILL_RATE | `/dashboard/kpis/fill-rate` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **5 archivos** |
| STOCKOUT | `/dashboard/kpis/stockout` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **5 archivos** |
| COBERTURA | `/dashboard/kpis/cobertura` (importación CSV, **sin** wizard de captura manual) | `importaciones/[id]` (propio, no genérico) | propio (`COBERTURA`) | `IMPORTACION_CSV` (propio) | N/A — es importación, no previsualizar/confirmar | 4 archivos |
| LEAD_TIME | `/dashboard/kpis/lead-time` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **2 archivos (el más bajo de los 7 con wizard genérico)** |
| VARIABILIDAD_LEAD_TIME | `/dashboard/kpis/variabilidad-lead-time` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | 5 archivos |
| OTIF_PROVEEDOR | `/dashboard/kpis/otif-proveedor` | `observaciones/[id]` | **`null` por decisión de producto** (Alex, 2026-11-23: sin análisis de tendencia para este catálogo) | **`null` por decisión de producto** | `previsualizar`/`confirmar` (tabla propia, no `ObservacionKpi`) | 3 archivos |
| TIEMPO_DETECCION | `/dashboard/kpis/tiempo-deteccion` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **0 archivos** |
| TIEMPO_DECISION | `/dashboard/kpis/tiempo-decision` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **0 archivos** |
| TIEMPO_RECUPERACION | `/dashboard/kpis/tiempo-recuperacion` | `observaciones/[id]` | genérico | genérico | `previsualizar`/`confirmar` | **0 archivos** |

**Hallazgo 1 (severidad alta para el guion de prueba manual):** los 3 KPIs de incidentes (Tiempo de Detección/Decisión/Recuperación) tienen **cero archivos de prueba automatizada** — ni de página ni de ruta API. Son, además, los 3 KPIs incorporados más recientemente (el propio catálogo documenta "Corte final de incidentes, Alex, 2026-12-02" para Recuperación). Esto hace que la prueba manual de la Fase 4 sea, para estos 3, la única validación funcional existente hoy — no hay un test automatizado que ya cubra lo que el guion de la Sección 3 va a ejercitar.

## 2. Navegación — hallazgo estructural real (no asumido, verificado línea por línea)

`src/app/dashboard/page.tsx` es el único hub de navegación del dashboard (no existe `layout.tsx` con menú persistente, ni ningún otro archivo que enlace a rutas de KPIs). Sus enlaces reales a KPIs, los 4 verificados por número de línea:

```
96:   href="/dashboard/kpis/cobertura"
107:  href="/dashboard/kpis/otif"
118:  href="/dashboard/kpis/fill-rate"
129:  href="/dashboard/kpis/otif-proveedor"
```

**Hallazgo 2 (severidad media-alta, candidato directo a la Fase 5):** de los 10 KPIs del catálogo, **6 no tienen ningún enlace de entrada en todo el dashboard** — Stockout, Lead time, Variabilidad de lead time, Tiempo de Detección, Tiempo de Decisión y Tiempo de Recuperación solo son alcanzables escribiendo la URL exacta a mano. No es un enlace roto (los 404 no ocurren: las páginas existen y funcionan si se accede por URL directa, confirmado por su presencia en el árbol de archivos y sus propias pruebas de página donde existen) — es una **ausencia de punto de entrada**, mismo riesgo práctico para un usuario real. Además, los 4 enlaces que sí existen están los 4 condicionados a `sesion.rol === "ADMINISTRADOR"` — un usuario `RESPONSABLE` no tiene ningún KPI visible desde el panel principal, ni siquiera los 4 que si tiene un ADMINISTRADOR.

Esto se documenta aquí como hallazgo estructural; la corrección (agregar los 6 enlaces faltantes siguiendo el patrón exacto ya usado por los 4 existentes) se propone como PR pequeño en la Fase 5, no en esta fase de auditoría.

## 3. Permisos — patrón uniforme confirmado (con una excepción deliberada)

Verificado código por código (no solo por comentario) en los 10 KPIs:

- **Lectura de observaciones ya confirmadas** (`GET observaciones`): `requireSession()` — cualquier rol autenticado — en los **9 KPIs que usan el patrón genérico**. Confirmado explícitamente en comentarios de OTIF, Fill Rate, OTIF Proveedor, Stockout, Lead time, y confirmado por lectura directa del código (sin comentario explicativo, pero mismo patrón) en Variabilidad, Tiempo de Detección/Decisión/Recuperación.
- **Declaración/escritura** (`previsualizar`/`confirmar`, y la ruta compartida `acciones`): `requireAdmin()` en los 9 — confirmado explícitamente para Tiempo de Recuperación por lectura directa del código (sin comentario), y por comentario explícito en el resto.
- **Excepción deliberada: COBERTURA.** Es el único KPI donde ni siquiera la lectura (`GET importaciones`) está abierta a `RESPONSABLE` — usa `requireAdmin()` también para leer, por ser el único KPI basado en importación CSV con lógica de reconciliación más sensible (confirmado por el comentario in situ: "Solo ADMINISTRADOR (`requireAdmin()`, no `requireSession()`)").
- **Zona horaria de la cadena** (relevante para Stockout): `src/app/api/cadenas/[id]/zona-horaria/route.ts` es una ruta dedicada, separada de las rutas de KPIs — su propio control de permisos debe verificarse en el guion de prueba manual (Sección 4.2 del guion), no se asumió aquí.

## 4. Estados vacío / SIN_DATOS / CERO_REAL — dónde vive la lógica

- El componente compartido `src/app/dashboard/kpis/_compartido/DetalleObservacionKpi.tsx` (con su propia prueba, `DetalleObservacionKpi.test.ts`) es el punto único de renderizado de detalle para los 9 KPIs que lo usan (todos salvo OTIF Proveedor y Cobertura, que tienen su propio detalle dedicado) — cualquier mensaje de estado vacío/SIN_DATOS que se vea mal para un KPI específico muy probablemente es un problema de los datos/motivo que ese KPI le pasa al componente, no del componente en sí (riesgo de "estado vacío genérico aplicado al KPI equivocado", uno de los ejemplos explícitos de Alex para la Fase 5) — a verificar KPI por KPI en el guion manual, no se puede descartar por inspección estática.
- El motor de cálculo (`calcularPromedio`, usado por `leadTime.ts`, `variabilidadLeadTime.ts`, `tiempoEntreEventos.ts` — y por extensión los 3 KPIs de incidentes) trata de forma **idéntica** "sin dato" (`fin === null`) y "orden temporal inválido" (`fin < inicio`, duración negativa): ambos casos devuelven `null` para esa fila y quedan excluidos del promedio con el mismo `motivoExclusion`. Esto significa que, desde el resultado agregado, **no se puede distinguir** si una fila fue excluida por falta de timestamp o por fecha invertida — ambos casos producen el mismo efecto observable. Relevante para el guion manual: verificar si el mensaje que ve el usuario distingue ambos casos en algún punto (p. ej. en la previsualización, antes de agregar) o si de verdad son indistinguibles de punta a punta — no se puede confirmar por lectura estática del motor, hace falta la prueba manual.

## 5. "Duplicados heurísticos" (Lead time / Variabilidad) — ubicación real del mecanismo

No es una regla del motor de cálculo (`leadTime.ts`/`variabilidadLeadTime.ts`/`compartido.ts` no contienen ninguna lógica de deduplicación). Es una **advertencia de UI, no bloqueante**, implementada en los propios wizards de captura (`DeclaracionLeadTimeWizard.tsx`, `DeclaracionVariabilidadLeadTimeWizard.tsx`): al pegar/cargar filas, el wizard calcula `filasConAdvertencia` y muestra "N fila(s) con posible duplicado dentro de esta carga -- revisalas abajo antes de confirmar" — confirmado por comentario explícito en el wizard de Lead time: "los duplicados nunca [bloquean]... advertencia de posible duplicado (si la hay) nunca bloquea [la confirmación]". El guion manual (Sección 4.3) debe confirmar esto empíricamente: pegar filas duplicadas a propósito y verificar que el mensaje aparece y que confirmar sigue funcionando.

## 6. Incidentes (Tiempo de Detección/Decisión/Recuperación) — modelo de datos real

Los 3 comparten una única tabla, `IncidenteOperativo` (`@@map("incidentes_operativos")`), con 5 campos de fecha: `ocurrioEn` (obligatorio), `interrumpioEn`, `detectadoEn`, `decididoEn`, `recuperadoEn` (los 4 últimos nullable). Cada KPI wrapper (`tiempoDeteccion.ts`/`tiempoDecision.ts`/`tiempoRecuperacion.ts`, 10-11 líneas cada uno) documenta en su propio comentario qué par de esos campos compara — no se leyó cada wrapper línea por línea en esta auditoría (son triviales, delegan todo a `calcularTiempoEntreEventos`), pero el campo compartido confirma que los 3 KPIs son estructuralmente idénticos salvo el par de timestamps. La restricción `@@unique([cadenaId, referenciaClave])` es la base de la idempotencia que el guion manual debe verificar empíricamente (Sección 4.1): reconfirmar el mismo incidente (misma `referenciaClave`) debe actualizar la fila existente, nunca crear una segunda.

## 7. Qué esta auditoría NO cubrió (y por qué)

No se navegó ningún Preview real de Vercel en esta auditoría — esta sesión no tiene una URL de Preview ni credenciales de sesión cargadas. El guion de la Sección 3/4 del documento de prueba manual (`fase4-guion-prueba-manual-10-kpis-2026-12-02.md`) está escrito para que Alex (o un agente con acceso al navegador y una sesión real) lo ejecute paso a paso — si Alex quiere que yo mismo lo ejecute contra un Preview, hace falta que comparta la URL y, según el flujo de login, que yo use el conector de contraseñas o que él inicie sesión y me deje continuar (nunca voy a escribir una contraseña real a mano, por las reglas de esta sesión).
