# Entrega — pipeline de Tiempo de decisión

**Fecha:** 2026-12-02

**Rama:** `codex/kpi-tiempo-decision-pipeline`

**Base:** `main@54c588a4b5448bf40699d7283955c02cc6078f7f`

## Alcance

- Activa `TIEMPO_DECISION` sobre el registro común de `IncidenteOperativo`.
- Selecciona incidentes por `detectadoEn` dentro del período calendario inclusivo.
- Calcula `decididoEn - detectadoEn` mediante el motor existente `calcularTiempoDecision()`.
- Excluye incidentes todavía sin decisión; nunca los convierte en cero.
- Persiste el agregado idempotentemente en `ObservacionKpi` con fuente `incidentes`.
- Agrega previsualización, confirmación, listado, historial, detalle y acciones genéricas.
- Reutiliza la pantalla común de registro de incidentes; no duplica la captura.

## Fuera de alcance

- No modifica Prisma, esquema, migraciones, seeds ni dependencias.
- No modifica el motor existente.
- No activa `TIEMPO_RECUPERACION`, que conserva sus cuatro capacidades en `null`.
- No ejecuta Neon, integraciones, carga de datos ni despliegues.

## Validación pendiente

El repositorio autoritativo del Mac no contiene actualmente los binarios locales de TypeScript, Vitest o ESLint. Antes del staging se debe validar en el clon nativo de Windows: Prisma generate/validate, typecheck, lint, pruebas focalizadas, suite completa, build, audit, integridad del lockfile y árbol limpio.
