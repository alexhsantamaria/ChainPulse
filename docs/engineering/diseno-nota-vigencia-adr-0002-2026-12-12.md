# Diseño — nota de vigencia parcial para ADR-0002

**Fecha:** 2026-12-12
**Estado:** propuesta documental; no implementada

## Diagnóstico

ADR-0002 sigue siendo una decisión arquitectónica válida, pero ya no debe usarse como hoja de ruta operativa actual.

Permanecen vigentes:

- monolito modular Next.js, sin adoptar el monorepo propuesto por la visión end-to-end;
- separación `domain/` / `engine/` / `infra/` / `app/`;
- motor puro, determinístico y versionado;
- vocabulario de dominio `Eslabón`/`Conexión` con adaptadores internos;
- principios de copy: declarado/inferido/verificado, evidencia y limitaciones;
- desarrollo escalonado y criterios de salida por incremento;
- controles de seguridad introducidos cuando aparece la capacidad que protegen.

Quedaron superados como fuente operativa:

- la tabla original de Incrementos 1–5;
- las afirmaciones prospectivas de que ciertos incrementos “llegarán después”;
- el estado de implementación del mapa, evaluación exprés, CSV, KPIs, investigación y exportaciones;
- la formulación original del gate legal, hoy acotado por la auditoría vigente al Incremento 7 con datos/usuarios reales;
- cualquier uso del ADR como inventario de pendientes actuales.

Las fuentes vigentes para planificación y estado son:

1. `MVP-DEFINITIVO.md`, para el alcance funcional consolidado;
2. `PLAN-DE-TRABAJO.md`, para la secuencia técnica y criterios detallados;
3. `docs/engineering/auditoria-general-deuda-tecnica-post-pr78-2026-12-12.md`, para el estado real, deuda y prioridades posteriores a los PR #75–#78;
4. las ADR posteriores, para decisiones especializadas de autenticación, jobs, evaluación exprés y R2.

## Cambio recomendado

Crear un PR exclusivamente documental que agregue una nota breve al comienzo de ADR-0002, sin reescribir ni borrar su contenido histórico:

```markdown
> **Nota de vigencia (2026-12-12).** Este ADR continúa vigente para sus
> decisiones arquitectónicas y principios de diseño (monolito modular,
> motor puro/determinístico, vocabulario y desarrollo escalonado). Su tabla
> de incrementos y sus afirmaciones sobre trabajo futuro son históricas y
> ya no constituyen la hoja de ruta operativa. Para alcance y estado actual,
> consultar `MVP-DEFINITIVO.md`, `PLAN-DE-TRABAJO.md` y
> `docs/engineering/auditoria-general-deuda-tecnica-post-pr78-2026-12-12.md`.
> Esta nota no revoca las decisiones originales ni modifica retrospectivamente
> el contexto registrado en el ADR.
```

También se recomienda cambiar únicamente el encabezado de estado de:

```text
Estado: Aceptado
```

a:

```text
Estado: Aceptado — vigencia parcial; hoja de ruta histórica reemplazada
```

## Alcance exacto del PR

- Modificar solo `docs/ADR/0002-alcance-escalonado-end-to-end.md`.
- No actualizar en el mismo PR README, requisitos, plan, código o enlaces históricos.
- No borrar ni reordenar el contenido original.
- No reinterpretar las decisiones de septiembre con conocimiento posterior.
- No declarar que el proyecto está desplegado o en producción sin evidencia operativa contemporánea.

## Validación

- `git diff --cached --name-status`: exactamente un archivo modificado.
- `git diff --cached --check`: limpio.
- comprobar que todas las rutas enlazadas existen en `origin/main`;
- no se necesitan ESLint, typecheck, tests ni build por tratarse de una nota documental.

## Rama propuesta

`codex/docs-adr-0002-nota-vigencia`

## Título propuesto

`docs(adr): aclarar vigencia parcial y reemplazo de la hoja de ruta de ADR-0002`
