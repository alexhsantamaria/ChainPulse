# Auditoría y diseño — dominio de incidentes para los tres KPI de tiempo

**Fecha:** 2026-11-30

**Base auditada:** `main@87e23d54c67ba8c81c6548d7070be137c5a2d948`

**Alcance:** diseño de solo lectura; no se modificó código, Prisma, Neon, migraciones, seeds ni integraciones.

## 1. Veredicto

Los motores de **Tiempo de detección**, **Tiempo de decisión** y **Tiempo de recuperación** ya existen y calculan correctamente un promedio en horas. El bloqueo real no está en el cálculo: falta una entidad de dominio que conserve la identidad del incidente y su línea temporal.

No se debe reutilizar `Conexion.tiempoRecuperacion` ni `ConexionCadena.tiempoRecuperacion`: esos campos son una clasificación cualitativa (`CORTO`/`MEDIO`/`LARGO`) usada en criticidad, no un incidente ocurrido ni una medición temporal.

Tampoco se debe convertir `ObservacionKpi` en el incidente. Esa tabla persiste un resultado agregado `{valor, numerador, denominador}` para una cadena y un período; deliberadamente no conserva filas crudas.

## 2. Estado comprobado

- `calcularTiempoDeteccion`: detección − ocurrencia.
- `calcularTiempoDecision`: decisión − detección.
- `calcularTiempoRecuperacion`: recuperación − interrupción.
- Los tres reutilizan `calcularTiempoEntreEventos()` y excluyen intervalos incompletos o negativos.
- Los tres están registrados en el catálogo, pero sus cuatro capacidades permanecen en `null`.
- Las definiciones KPI existen en el seed y usan horas.
- No existe en Prisma ningún modelo de incidente operativo.
- `ObservacionKpi.periodoInicio/periodoFin` representa el período del agregado, no los hitos del incidente.

## 3. Modelo recomendado

Crear una única entidad tenant-scoped `IncidenteOperativo`, relacionada con `Empresa` y `Cadena`:

| Campo | Tipo propuesto | Regla |
| --- | --- | --- |
| `id` | `String @id` | Identidad interna. |
| `empresaId` | `String` | Obligatorio; aislamiento tenant y RLS. |
| `cadenaId` | `String` | Obligatorio; el incidente pertenece a una cadena. |
| `referencia` | `String` | Identidad visible y estable aportada por el usuario/sistema de origen. |
| `referenciaClave` | `String` | Versión normalizada para deduplicación. |
| `titulo` | `String` | Descripción corta legible. |
| `ocurrioEn` | `DateTime` | Hito obligatorio. |
| `interrumpioEn` | `DateTime?` | Inicio específico de recuperación; no se infiere silenciosamente desde ocurrencia. |
| `detectadoEn` | `DateTime?` | Hito opcional hasta que ocurra. |
| `decididoEn` | `DateTime?` | Hito opcional hasta que ocurra. |
| `recuperadoEn` | `DateTime?` | Hito opcional hasta que ocurra. |
| `createdAt` / `updatedAt` | `DateTime` | Auditoría mínima. |

Restricción de identidad recomendada: `@@unique([cadenaId, referenciaClave])`. Índices adicionales sobre `empresaId`, `cadenaId` y `ocurrioEn`.

El modelo debe añadirse a `TENANT_SCOPED_MODELS`, políticas RLS, reconstrucción de grants y pruebas de aislamiento en la misma migración que crea la tabla.

## 4. Invariantes temporales

Las reglas deben validarse en dominio y reforzarse con `CHECK` en PostgreSQL cuando sean expresables:

1. `interrumpioEn >= ocurrioEn` cuando existe interrupción.
2. `detectadoEn >= ocurrioEn` cuando existe detección.
3. `decididoEn >= detectadoEn` cuando existe decisión.
4. `recuperadoEn >= interrumpioEn` cuando existe recuperación.
5. Una decisión sin detección es inválida.
6. Una recuperación sin interrupción es inválida.
7. No se exige que `interrumpioEn === ocurrioEn`: son conceptos distintos y el motor actual también los distingue.
8. Los hitos faltantes representan un incidente todavía abierto; nunca se rellenan con la hora actual ni con cero.

El estado del incidente debe derivarse de sus hitos (`REPORTADO`, `DETECTADO`, `DECIDIDO`, `RECUPERADO`) en lugar de almacenarse como una segunda fuente de verdad, salvo que producto necesite estados de cierre administrativo distintos de la línea temporal.

## 5. Relación con los KPI

Los incidentes son datos fuente. Cada confirmación de KPI selecciona incidentes de la cadena cuyo hito inicial cae dentro del período solicitado y construye filas para el motor:

- Detección: `{ incidente: referencia, inicio: ocurrioEn, fin: detectadoEn }`.
- Decisión: `{ incidente: referencia, inicio: detectadoEn, fin: decididoEn }`.
- Recuperación: `{ incidente: referencia, inicio: interrumpioEn, fin: recuperadoEn }`.

El resultado agregado se persiste en `ObservacionKpi`, conservando el patrón vigente de histórico, detalle, análisis y acciones. `numerador` debe guardar la suma de horas evaluadas y `denominador` la cantidad de incidentes evaluados, tal como ya hace `calcularPromedio`; `valor = numerador / denominador`.

No se recomienda una relación muchos-a-muchos entre `ObservacionKpi` e incidentes en el primer corte. Si se requiere trazabilidad exacta de qué incidentes integraron una observación histórica inmutable, debe añadirse explícitamente una tabla de membresía en un corte posterior; recalcular desde incidentes mutables no reproduce necesariamente el agregado histórico.

## 6. Captura y UX recomendadas

Construir primero un registro común de incidentes, no tres formularios independientes de KPI:

- Alta manual y pegado tabular de incidentes.
- Previsualización y validación antes de confirmar.
- Edición progresiva de hitos conforme avanza el incidente.
- Advertencia de referencia duplicada; la identidad estable bloquea duplicados reales dentro de la misma cadena.
- Fechas y horas en ISO con zona explícita en transporte. La UI puede presentar la zona de la cadena, pero la base persiste instantes UTC.
- Los KPI se calculan desde ese registro común y no vuelven a solicitar las mismas fechas.

## 7. Decisiones de producto que deben quedar cerradas antes de migrar

1. **Interrupción:** confirmar que puede diferir de la ocurrencia. Recomendación: sí; mantener ambos campos.
2. **Identidad:** confirmar que `referencia` es obligatoria y única por cadena. Recomendación: sí, para evitar deduplicación heurística.
3. **Edición histórica:** decidir si un incidente puede modificarse después de entrar en un agregado confirmado. Recomendación: permitir corregirlo, pero no alterar observaciones ya persistidas; una nueva confirmación actualiza explícitamente el agregado.
4. **Selección del período:** definir el hito de pertenencia. Recomendación: ocurrencia para detección, detección para decisión e interrupción para recuperación, porque coincide con el inicio matemático de cada intervalo.
5. **Trazabilidad:** decidir si el MVP necesita saber exactamente qué incidentes integraron cada observación. Recomendación: no en el primer corte; documentar que el agregado es la evidencia histórica.

## 8. Secuencia de implementación

1. PR de dominio y persistencia común: modelo, migración, RLS, validaciones, API y pruebas del registro de incidentes.
2. PR Tiempo de detección: adaptador desde incidentes, pipeline, UI e histórico.
3. PR Tiempo de decisión: reutiliza el registro común, con su selección y mensajes propios.
4. PR Tiempo de recuperación: reutiliza el registro común y exige `interrumpioEn`.
5. Auditoría transversal final de catálogo, navegación, análisis y acciones para los diez KPI.

Cada PR de KPI debe mantener su motor existente sin reescribirlo y debe habilitar en el catálogo únicamente capacidades realmente construidas.

## 9. Riesgos principales

- Confundir ocurrencia con interrupción produce un Tiempo de recuperación semánticamente incorrecto.
- Usar solo un nombre libre sin identidad estable vuelve imposible una deduplicación confiable.
- Recalcular observaciones históricas automáticamente después de editar incidentes destruye la auditabilidad.
- Crear tres tablas de incidentes separadas fragmentaría una sola línea temporal y duplicaría captura, permisos y validaciones.
- Omitir RLS/`TENANT_SCOPED_MODELS` en el modelo nuevo sería un defecto de aislamiento crítico.

## 10. Criterio de cierre del diseño

El diseño puede pasar a implementación cuando se confirmen las cinco decisiones de la sección 7. La recomendación completa es adoptar las cinco opciones propuestas; forman un conjunto coherente y minimizan retrabajo.
