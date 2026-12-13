# Verificación independiente — limpieza de worktrees y carpetas huérfanas

**Fecha:** 2026-12-12
**Modo:** solo lectura

## Repositorio autoritativo

- Rama: `main`.
- HEAD: `633fd0f653acfaa153c2a093c8fb685a0ae13db6`.
- `origin/main`: mismo SHA.
- Sin cambios rastreados, staged o unstaged.
- Únicos elementos sin seguimiento: `Claude outputs/` y `_cuarentena-git-chainpulse-2026-11-27/`, ambos conocidos.

## Worktrees registrados

Quedan exactamente dos:

1. repositorio autoritativo del Mac, en `main`;
2. worktree Codex `secret-preview-diagnostic`, en `codex/diagnostico-secret-efectivo-preview`.

## Carpetas huérfanas históricas

Se confirmó la ausencia física de las siete rutas autorizadas para limpieza:

- `ChainPulse-auditoria-v2-main`;
- `ChainPulse-docs-preservar-auditorias-historicas-git`;
- `ChainPulse-pr-a-pgboss-investigacion`;
- `ChainPulse-pr-b-r2-permisos`;
- el subdirectorio anidado histórico `ChainPulse/ChainPulse`;
- `chainpulse-baseline-main-pr1`;
- `ChainPulse-pr-a-tercer-corte-acciones-origen`.

## Rama diagnóstica preservada

- Local y remota apuntan a `91c4c5698e7d668ff517fc3b4b93195f879a907e`.
- Worktree limpio.
- No está fusionada en `main`.
- Conserva un único commit exclusivo: `test(perf): compare preview runtime secret safely`.
- La decisión vigente sigue siendo no fusionarla; su retiro debe ser una operación separada y explícitamente autorizada.

## Stash

El stash histórico continúa intacto:

`stash@{0}: WIP on incremento4-pr1-resultados-kpi-visibles: 4dbf8e9...`

## Integridad

`git fsck --full --no-dangling` terminó sin errores ni salida.

## Conclusión

La limpieza ejecutada por el desarrollador quedó verificada como correcta. No se observó pérdida de trabajo único, modificación del stash, retiro de la rama diagnóstica ni daño al repositorio.
