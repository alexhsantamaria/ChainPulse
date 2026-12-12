# Adenda de auditoría y deuda técnica posterior al Incremento 6

**Fecha:** 2026-12-12

**Corte verificado:** `main@176c26d53adfd0f5b657dd87cbe0a3ee42b8fa5c`

**Documento que actualiza:** `auditoria-y-deuda-tecnica-actualizada-2026-12-11.md`

## 1. Conclusión ejecutiva

El Incremento 6 queda **técnicamente terminado y aceptado**. La auditoría anterior fue correcta para su fecha de corte, pero quedó desactualizada después de la fusión de los PR #72 y #73 y de la aceptación integral ejecutada en un entorno desechable.

No corresponde seguir clasificando pg-boss, R2 ni la aceptación del INVESTIGADOR como bloqueos abiertos del Incremento 6.

## 2. Evidencia posterior al corte anterior

### 2.1 pg-boss — cerrado

El PR #72 quedó fusionado en `main`:

- merge: `7f74e6f4b06043c915faf6596d6750e431af4f9b`;
- registra las colas de construcción de dataset y generación de exportaciones;
- conserva las políticas `exclusive` requeridas por `singletonKey`;
- agrega diagnóstico fail-closed para el estado inconsistente de `pgboss.version`;
- incorpora reconstrucción destructiva únicamente con confirmación explícita y runbook.

La reparación fue validada en una rama Neon desechable: `pgboss.version` quedó inicializada y las cuatro colas esperadas quedaron disponibles con sus políticas correctas.

### 2.2 R2 — cerrado

El PR #73 quedó fusionado en `main`:

- merge: `9b138acab080bfd0461f80b7d59d7d42b7a0aade`;
- documenta el contrato mínimo de permisos;
- agrega diagnóstico seguro de Put/Head/GET firmado/Delete;
- evita `ListBucket`;
- usa una clave sintética bajo `research/exports/`;
- limpia el objeto de diagnóstico en `finally`;
- nunca imprime credenciales ni la URL firmada.

Con una credencial de desarrollo acotada al bucket correspondiente, el diagnóstico real pasó Put, Head, GET firmado y Delete.

### 2.3 Aceptación integral del INVESTIGADOR — cerrada

En una rama Neon desechable y exclusiva se verificaron:

- login, MFA y guardas por rol;
- listado y detalle de datasets;
- publicación sintética con k=25 organizaciones;
- shape cerrado de API;
- creación 202 e idempotencia 200 de solicitudes;
- ejecución asíncrona hasta `COMPLETADA`;
- descarga mediante URL firmada privada;
- cancelación y repetición 409;
- 401 sin sesión;
- 403/redirect para un administrador sin rol INVESTIGADOR;
- expiración y descarga 404;
- bitácora y agregados de anonimización;
- limpieza final de fixture y objetos temporales.

Resultado de limpieza: fuente sintética 0, dataset `RETIRADO`, solicitudes activas 0 y referencias de objetos de almacenamiento 0. La rama Neon desechable fue eliminada.

## 3. Correcciones a la auditoría anterior

| Afirmación anterior | Estado actualizado |
|---|---|
| pg-boss no registra las dos colas de Investigación | **Resuelto por PR #72** |
| R2 de desarrollo devuelve Unauthorized | **Resuelto y validado por PR #73 + diagnóstico real** |
| Incremento 6 aún requiere aceptación integral | **Aceptación completada y limpieza verificada** |
| Los tres KPI de incidentes no tienen pruebas propias | **Incorrecto**: Detección, Decisión y Recuperación tienen pruebas de `declarar` y `persistir` |
| Falta de GET/listado de `PreguntaSugerida` bloquea el cierre | **No bloquea el Incremento 6 aceptado**; queda como ampliación funcional sujeta a diseño de privacidad y rol consumidor |

## 4. Medición fresca del estado técnico

La medición inicial se ejecutó el 2026-12-11 sobre el clon nativo de Windows. El 2026-12-12 se repitió en el PR #75, con Prisma Client generado localmente y sin conexión a una base de datos.

### npm audit

Resultado posterior al PR #75: **12 vulnerabilidades** (antes: 17).

- 0 low
- 6 moderate
- 6 high
- 0 critical

Paquetes/grupos reportados:

- `@prisma/config`
- `@sentry/bundler-plugins`
- `@sentry/nextjs`
- `@sentry/webpack-plugin`
- `deepmerge-ts`
- `effect`
- `glob`
- `minimatch`
- `next`
- `postcss`
- `prisma`
- `zod`

Vitest, `@vitest/coverage-v8`, `@vitest/mocker`, `test-exclude` y `tinypool` dejaron de aparecer en el reporte. No se ejecutó `npm audit fix`.

### Typecheck y lint

- `npx --no-install tsc --noEmit --incremental false`: **exit 0**.
- `npm run lint`: **exit 0**, sin errores ni advertencias.
- Suite unitaria con Vitest 5.1.2: **259/259 archivos y 2885/2885 pruebas**.
- Cobertura V8: **75,49% statements, 74,48% branches, 75,10% functions y 77,49% lines**.

El script `npm run typecheck` intentó escribir `tsconfig.tsbuildinfo` y Windows respondió `EPERM`; al desactivar el caché incremental, el typecheck real pasó. No fue un error de TypeScript.

### Build

`next build` terminó correctamente en el PR #75: compilación optimizada, typecheck interno, 88 páginas estáticas, optimización y trazas. Vercel también reportó `success`. Permanecen dos advertencias preexistentes de `jose` por `CompressionStream`/`DecompressionStream` en Edge Runtime; no bloquearon el build.

## 5. Deuda restante, reordenada

### P0 — gate externo al código

1. Gate legal de Tarea #58: razón social, RUC, domicilio legal, representante legal y validación ANPD/Ley 29733.
2. Incremento 7 no debe pasar a uso real hasta cerrar ese gate.

### P1 — seguridad y calidad técnica

1. **Vitest 3 → 5: cerrado por PR #75**; eliminó las dos vulnerabilidades críticas de tooling.
2. Mantener `next build` completo en CI antes y después de cada migración mayor.
3. Mantener cada familia de actualización en un PR independiente, sin `npm audit fix --force`.

### P2 — migraciones mayores independientes

Orden sugerido:

1. Zod 4.
2. Sentry 11, con prueba de caracterización del scrubbing de PII antes de sustituir `beforeSendTransaction`.
3. Next.js 16.
4. Prisma 7 y `prisma.config.ts`, resolviendo antes las preguntas empíricas ya documentadas.

### P2 — deuda funcional/documental

- Diseñar un listado curado de `PreguntaSugerida` únicamente cuando estén definidos actor, propósito y minimización de texto libre.
- Agregar nota de reemplazo/complemento a ADR-0002.
- Recalcular la matriz de 209 casillas como v11.
- Atender accesibilidad transversal de los wizards KPI.
- Mantener la carpeta de cuarentena y el stash histórico fuera de cualquier PR de producto.

## 6. Siguiente secuencia de trabajo

1. Fusionar esta adenda documental ya actualizada con el resultado del PR #75.
2. Continuar con Zod, Sentry, Next y Prisma en ramas separadas.
3. Exigir en cada PR: lockfile reproducible, typecheck, lint, suites focalizadas y completa, build concluyente y comparación de `npm audit`.
4. Tratar el gate legal en paralelo; no mezclarlo con migraciones técnicas.
5. Iniciar Incremento 7 solo después de una decisión explícita sobre el gate legal.

## 7. Alcance de esta adenda

Este documento no cambia código, dependencias, esquema Prisma, migraciones, Neon, R2, Vercel, secretos ni datos reales. Solo corrige el estado de la auditoría con evidencia posterior y fija el orden de remediación.
