---
title: Fase 8 — checklist documental de aceptación, operación, lanzamiento y marketing
fecha: 2026-12-02
tipo: checklist de preparación — exclusivamente documental, ninguna acción de la lista fue ejecutada en esta ronda
---

# Fase 8 — checklist de preparación para el cierre del Incremento 5

Cada ítem indica su estado real hoy (verificado por código/documentos cuando es posible) y qué falta. Ningún ítem marcado "pendiente" se ejecutó en esta ronda — límites de la sesión (sin credenciales, sin Vercel, sin despliegues).

## 1. Aceptación funcional

- **Los 10 KPIs tienen página de captura, ruta de confirmación y permisos verificados por código** (Fase 4). Pendiente: ejecutar el guion de prueba manual de 5 secciones (`fase4-guion-prueba-manual-10-kpis-2026-12-02.md`) contra un Preview real con sesión autenticada — no ejecutado, necesita URL + credenciales que Alex debe aportar o autorizar.
- **Navegación de entrada a los 10 KPIs:** corregida en esta ronda (Fase 5, rama `codex/fix-nav-enlaces-kpis-faltantes`) — pendiente de publicar y fusionar antes de considerar este punto cerrado en producción.
- **Cobertura de pruebas automatizadas:** 7/10 KPIs con suite propia; 3/10 (los de incidentes) sin ninguna — pendiente de decisión de Alex sobre si esto bloquea el cierre de aceptación o se acepta como deuda conocida.

## 2. Operación

- **Runbook de incidentes de producción:** no se auditó en esta ronda si existe un documento de runbook para los 3 KPIs de incidentes recién incorporados (Tiempo de Detección/Decisión/Recuperación) — pendiente de verificar contra `docs/` en una fase posterior.
- **RF24 (aplicación de migraciones a producción):** los scripts existentes ya cargan variables de entorno del proceso, nunca `.env`, consistente con lo que exigirá Prisma 7 (Fase 3) — sin acción pendiente hoy, pero revisitar cuando se implemente `prisma.config.ts` (Fase 6).
- **Monitoreo (Sentry):** scrubbing de PII vía `beforeSendTransaction` en los 3 archivos de configuración de Sentry — funciona hoy, pero **se rompe silenciosamente en Sentry 11** si se sube de versión sin migrar primero a `beforeSendSpan` (hallazgo de severidad alta de Fase 3, `diseno-migracion-sentry11-2026-12-02.md`). Pendiente: no subir Sentry a v11 sin antes escribir la prueba de caracterización de ese comportamiento.
- **Zona horaria por cadena (Stockout):** ruta de permisos propia, separada de las rutas de KPI, verificada por código (Fase 5) pero no empíricamente — pendiente del mismo guion de prueba manual de la Sección 1.

## 3. Lanzamiento

- **Vulnerabilidades de dependencias:** 2 de 19 resueltas sin romper nada (Fase 2, `580117b`); las 17 restantes requieren una migración mayor (Vitest 5, Zod 4, Prisma 7, Next.js 16, Sentry 11 o combinaciones), todas diseñadas pero ninguna implementada (Fase 3). **No hay ninguna vulnerabilidad crítica/alta sin mitigación conocida** según la matriz de Fase 1 — pendiente de que Alex revise esa matriz y decida el orden de ejecución real.
- **Build de producción (Vercel):** no se tocó ni se verificó en esta ronda — ninguna de las 6 ramas requiere cambios de configuración de Vercel. El riesgo conocido de `engineType="client"` (el `.wasm`, ya documentado en un incidente de producción previo) no se reabrió por nada de lo hecho aquí.
- **Checklist técnico mínimo antes de fusionar cualquiera de las 6 ramas:** (a) publicar la rama desde el repositorio autoritativo; (b) abrir el PR; (c) revisión de Alex; (d) CI en verde (las 6 ramas fueron validadas en copia aislada en esta sesión, pero CI real de GitHub Actions no se ejecutó); (e) fusión manual de Alex — ningún paso de estos se hizo en esta ronda, por instrucción explícita ("no abras ni fusiones PR todavía").

## 4. Marketing / comunicación externa (exclusivamente documental — esta sesión no tiene ningún canal de publicación)

- **Política de privacidad / cumplimiento (`politica-privacidad-chainpulse.md`, `consulta-abogado-ley29733.md`, `checklist-inscripcion-anpd.md`):** existen como documentos en el repositorio — no se auditó su contenido en esta ronda (fuera del alcance de una auditoría técnica de código). Si el lanzamiento incluye comunicación externa, estos 3 documentos deberían revisarse por separado antes, no como parte de este checklist técnico.
- **Mensaje de lanzamiento / notas de versión para los 6 KPIs recién incorporados o corregidos:** no existe un borrador en `docs/` identificado en esta ronda — si Alex quiere uno, es un documento nuevo, no una corrección de los ya auditados.
- **Ningún ítem de esta sección 4 se ejecutó ni se verificó en profundidad** — la auditoría de esta ronda fue técnica (código, dependencias, estructura), no de contenido de marketing o legal.

## 5. Resumen — qué bloquea hoy un cierre completo del Incremento 5

1. Publicar y fusionar las 6 ramas de esta ronda (orden sugerido: Fase 2 → Fase 5 (fix de navegación) → Fase 6 (ESLint) → el resto de los documentos, que no tienen dependencia de orden entre sí).
2. Ejecutar el guion de prueba manual de los 10 KPIs contra un Preview real.
3. Decisión de Alex sobre la deuda de accesibilidad (Fase 5) y el orden de las 5 migraciones mayores (Fase 3).
4. Decisión de Alex sobre los residuos y copias aisladas reportados en `fase7-reporte-copias-aisladas-y-residuos-2026-12-02.md`.

Nada de lo anterior requiere trabajo adicional de diseño o auditoría — todo lo que esta ronda podía producir sin credenciales, sin Vercel y sin fusionar ya está entregado.

## 6. Actualización de cierre — 2026-12-03

Los bloqueos técnicos y de publicación descritos arriba fueron resueltos después de esta auditoría histórica:

- Las ramas de la ronda fueron publicadas, revisadas y fusionadas en `main`.
- El repositorio autoritativo Mac y el clon nativo Windows quedaron sincronizados y limpios en `main@942bd311a393067360a3afff9edb40ab5ab156c9`.
- Production quedó `Ready` y `Current` en Vercel para ese commit.
- Se ejecutó una aceptación autenticada del panel, cadenas, incidentes y las páginas de los 10 KPIs, sin `404` ni errores visibles.
- Se confirmó una importación mínima real de Cobertura con 1 fila válida, 0 errores y resultado de 10,0 días.
- La credencial de R2 de Production fue rotada, la anterior retirada y el flujo CSV revalidado.
- El warning SSL de `pg-boss` fue corregido, probado, fusionado y verificado en Production.

Con ello, ChainPulse tiene **Go técnico para piloto controlado de fase 1**. No equivale todavía a Go para campaña pública masiva ni a validación comercial. El plan operativo, los criterios de parada, el piloto de 30 días y el go-to-market inicial están en `paquete-lanzamiento-fase1-2026-12-03.md`.

Continúan como deuda no bloqueante para el piloto: accesibilidad explícita de formularios, las cinco migraciones mayores de dependencias y el ensayo deliberado de recuperación de acceso/MFA con una cuenta piloto.
