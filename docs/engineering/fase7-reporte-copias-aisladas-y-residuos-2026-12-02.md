---
title: Fase 7 — reporte de las copias aisladas de Fase 2 y residuos locales conocidos
fecha: 2026-12-02
tipo: reporte informativo — no se borró ni movió nada de lo reportado aquí, salvo lo ya reportado/aprobado explícitamente en rondas anteriores (cuarentena de locks git)
---

# Reporte de copias aisladas (Fase 2) y residuos locales conocidos

## 1. Las 2 copias aisladas de Fase 2

| | `_fix-deps-compatibles-5f4cf1c-2026-12-02` | `_fix-deps-compatibles-5f4cf1c-2026-12-02-v2` |
|---|---|---|
| Ruta absoluta | `/Users/alx/Documents/BigDevelopment/Proyectos/_fix-deps-compatibles-5f4cf1c-2026-12-02` | `/Users/alx/Documents/BigDevelopment/Proyectos/_fix-deps-compatibles-5f4cf1c-2026-12-02-v2` |
| Archivos (sin `node_modules`) | 807 | 1437 |
| Archivos totales (con `node_modules`) | 48553 | 49132 |
| Tamaño total | 1.1 GB | 1.7 GB |
| Tamaño sin `node_modules` | 8.4 MB | 599 MB |
| Symlinks | 47 (los mismos 47 de siempre dentro de `node_modules`, binarios de paquetes — no son archivos de contenido) | 47 |
| Archivos especiales (no regular/dir/symlink) | 0 | 0 |
| ¿Tiene `.git` propio? | No — es una copia plana (`git archive HEAD \| tar -x`, que por diseño excluye `.git`), confirmado por la ausencia del directorio | No |
| Commit de origen exacto | `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560` — confirmado dos veces: (1) es el commit que el propio nombre de la carpeta declara; (2) verificado por diff byte a byte contra `git show 5f4cf1c:<archivo>` en 3 archivos clave (`package.json`, `prisma/schema.prisma`, `eslint.config.mjs`) — los 6 diffs (2 copias × 3 archivos) resultaron idénticos | Mismo commit, misma verificación |
| ¿Trabajo único (no replicable desde otra fuente)? | **No.** `package.json` es byte-idéntico entre ambas copias y contra `main@5f4cf1c` — ninguna de las dos contiene un cambio de dependencias que no esté ya, de forma explícita y documentada, en los commits `580117b` (Fase 2) o en los diseños de Fase 3. La única diferencia entre v1 y v2 es un `package-lock.json` con 16 líneas distintas (ruido de metadata de `npm install`/resolución de integridad entre dos corridas separadas, no una dependencia distinta). | Mismo resultado: ningún contenido que no exista ya en el repositorio autoritativo o en los documentos ya entregados |

**Nota sobre la verificación de "git log"/"git status" ejecutada sobre estas rutas en esta sesión:** al correr `git log`/`git status` *dentro* de estas carpetas, el comando no falla (no reporta "not a git repository") — pero no es evidencia de que la copia tenga su propio `.git`: ambas carpetas viven dentro de `BigDevelopment/Proyectos/`, y `BigDevelopment` en sí es un repositorio git (commit actual `fa89638`, confirmado). Git camina hacia arriba y usa ese `.git` ajeno, por lo que lo que esos comandos reportan (archivos modificados como `README.md`, `requirements.docx`, varios `.patch`/`.md` bajo "Claude outputs/") es el estado del árbol de trabajo de `BigDevelopment` en general — **el mismo estado está presente ahora mismo en el árbol vivo**, fuera de estas copias, confirmado comparando el mismo `git status` corrido directamente en `$HOME/mnt/BigDevelopment`. No es contenido exclusivo de las copias aisladas.

**Conclusión:** ninguna de las dos copias contiene trabajo único. Ambas son descartables sin pérdida de información, sujeto a que Alex decida él mismo cuándo borrarlas — esta sesión no pide permiso general de borrado sobre BigDevelopment, conforme a la instrucción explícita.

## 2. Residuos de locks git en cuarentena (acumulados durante toda la ronda)

Todos viven bajo `_cuarentena-git-chainpulse-2026-11-27/locks/`, dentro del propio repositorio de ChainPulse (no en BigDevelopment). Cada uno fue verificado antes de moverse: archivo regular, 0 bytes, hash SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (el hash canónico de un archivo vacío), sin ningún proceso `git` vivo en el momento de la verificación.

| Subcarpeta | Archivo(s) | Origen |
|---|---|---|
| `ronda-cierre-fase1-2026-12-02/` | `maintenance.lock` | Previo a esta sesión (heredado) |
| `post-deps-compatibles-580117b/` | `HEAD.lock`, `index.lock`, `maintenance.lock` | Commit de Fase 2 |
| `main-checkout-fase4-2026-12-02/` | `ORIG_HEAD.lock` | Checkout de `main` antes de Fase 4 |
| `fase3-docs-commit-2026-12-02/` | `HEAD.lock`, `index.lock` | Commit de Fase 3 |
| `fase4-docs-commit-2026-12-02/` | `HEAD.lock` | Commit de Fase 4 |
| `2026-12-02-fase5-commit-61d074d/` | `HEAD.lock`, `maintenance.lock` | Commit del fix de navegación (Fase 5) |
| `2026-12-02-fase5-commit-e27ce51/` | `HEAD.lock`, `maintenance.lock` | Commit de la matriz UX (Fase 5) |
| `2026-12-02-fase6-commit-f4d4609/` | `HEAD.lock`, `maintenance.lock` | Commit del fix de ESLint (Fase 6) |
| `2026-12-02-fase6-commit-8679486/` | `HEAD.lock`, `maintenance.lock` | Commit del diseño de `prisma.config.ts` (Fase 6) |

Nada de esto se borró — solo se movió dentro del propio árbol de trabajo (operación de `mv`, sin requerir permiso de borrado). Sigue pendiente de que Alex decida su destino final, igual que el resto del contenido de la cuarentena histórica del 2026-11-27 (que esta ronda tampoco tocó).

## 3. El documento suelto de Fase 1, reconfirmado

`docs/engineering/fase1-auditoria-dependencias-2026-12-02.md` (en el árbol de trabajo, sin commitear en ninguna rama de esta ronda posterior a Fase 2) pertenece exactamente al commit `580117b` de la rama `codex/deps-security-compatible-fixes` — su hash SHA-256 fue verificado como idéntico al blob de ese commit en una ronda anterior de esta misma sesión, y se ha reportado como residuo local conocido en cada chequeo de staging desde entonces (Fases 3 a 6), sin excepción. Sigue sin tocarse.
