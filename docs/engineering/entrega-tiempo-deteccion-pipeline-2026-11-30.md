# Entrega — pipeline de Tiempo de detección

**Fecha:** 2026-11-30

**Rama:** `codex/kpi-tiempo-deteccion-pipeline`

**Base:** `0b06fe2adf797b7d0ed9b6ab91bfe4e4a767061e`

## Alcance

Se activa `TIEMPO_DETECCION` sobre el dominio compartido de incidentes operativos ya fusionado. El indicador se calcula siempre a partir de datos registrados en `IncidenteOperativo`; no admite un valor manual que pueda contradecir la línea temporal del incidente.

- Universo: incidentes cuya `ocurrioEn` cae dentro del período calendario seleccionado, con ambos extremos incluidos.
- Fórmula: promedio en horas de `detectadoEn - ocurrioEn`.
- Incidentes sin `detectadoEn`, o con una secuencia inválida, no se convierten en cero: el motor los excluye y los informa en la cobertura.
- Persistencia: `ObservacionKpi`, fuente `incidentes`, con `valor`, `numerador`, `denominador`, cobertura y versión de reglas provenientes del motor existente.
- Idempotencia: la clave existente `cadena + definición + período + fuente` permite reconfirmar sin duplicar la observación.

## Superficie construida

- Declaración y persistencia de Tiempo de detección.
- Tres rutas API: previsualizar, confirmar y listar observaciones.
- Página del KPI con selección de cadena/período, previsualización, confirmación e historial.
- Detalle reutilizando `DetalleObservacionKpi` y sus capacidades de histórico, análisis y acciones.
- Registro mínimo de incidentes con ocurrencia y los cuatro hitos opcionales de la línea temporal.
- Activación de persistencia, detalle, histórico y acciones en `PIPELINES_KPI`.
- Pruebas unitarias del período, cálculo, aislamiento de cadena y persistencia idempotente, además de las regresiones del catálogo.

## Límites deliberados

- No cambia el motor `src/engine/kpis/tiempoDeteccion.ts`.
- No cambia Prisma, el esquema ni la migración de incidentes ya aplicada.
- No ejecuta Neon, seeds, integraciones ni despliegues.
- La edición progresiva de un incidente sigue disponible en la API común `PATCH /api/incidentes/[id]`; este corte ofrece creación con la línea temporal opcional, pero no agrega todavía una pantalla dedicada de edición.

## Validación en esta sesión

- `git diff --check`: limpio para archivos rastreados y nuevos.
- El intento de Vitest no llegó a descubrir pruebas porque el ejecutable disponible en el clon Windows carece de su binario opcional de Rollup para esta arquitectura; no constituye un fallo de las pruebas.
- El intento de TypeScript cruzando clones tampoco es una validación confiable: al resolver el proyecto del Mac desde el `node_modules` del clon Windows no encuentra React, Next, Prisma ni Vitest. La validación definitiva debe ejecutarse después en el clon nativo de Windows, sincronizado por GitHub, con `npm ci`.

No se hizo staging, commit ni push al redactar este cierre.
