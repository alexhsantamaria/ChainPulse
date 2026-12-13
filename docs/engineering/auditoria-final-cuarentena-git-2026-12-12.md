# Auditoría final de la cuarentena Git

**Fecha:** 2026-12-12
**Modo:** solo lectura; no se eliminó ni movió ningún archivo
**Ruta:** `_cuarentena-git-chainpulse-2026-11-27/`

## Resultado ejecutivo

La cuarentena contiene **53 archivos**, **21 directorios** y **256.411 bytes**. No se encontró trabajo único que necesite conservarse fuera de Git.

Clasificación:

- **47 archivos vacíos**: todos tienen 0 bytes y el SHA-256 canónico del archivo vacío (`e3b0c442...b855`). Son locks huérfanos históricos y copias con sufijos numéricos.
- **3 copias documentales**: las tres tienen 20.918 bytes y el mismo SHA-256 (`03bcf0be...ae1d`). Coinciden exactamente con `docs/engineering/paquete-lanzamiento-fase1-2026-12-03.md`, presente en `origin/main` y en el historial Git.
- **1 marcador `locked`**: 13 bytes, contenido literal `initializing\n`. Corresponde a un worktree histórico ya auditado; no contiene código ni datos de usuario.
- **2 archivos `.tar.gz`** de validación local: contienen copias de migraciones y, en uno, archivos Prisma auxiliares. Ninguno contiene trabajo único.

## Verificación de los archivos comprimidos

### `migraciones-validacion-pr1-2026-12-04.tar.gz`

- 50 archivos.
- 44 coinciden byte a byte con `origin/main`.
- Los 6 restantes son semánticamente idénticos a `origin/main`; la única diferencia es la terminación de línea.
- No contiene archivos ausentes en `origin/main`.

### `prisma-pr5b-audit.tar.gz`

- 56 archivos.
- 49 coinciden byte a byte con `origin/main`.
- Las mismas 6 migraciones difieren solo en terminaciones de línea.
- `prisma/schema.prisma` es una versión histórica anterior, ya preservada como objeto Git y asociada, entre otros, al commit `49705f4b81055f9baccbfeb7a6c61bc69a8c8ea8`.
- No contiene archivos ausentes del repositorio o de su historial.

## Decisión recomendada

Los **53 archivos y los 21 directorios** pueden eliminarse junto con la carpeta raíz de cuarentena, siempre que antes de la operación se reconfirme:

1. que la ruta resuelta sea exactamente `_cuarentena-git-chainpulse-2026-11-27` bajo el repositorio autoritativo;
2. que no haya procesos Git activos usando archivos dentro de esa ruta;
3. que `origin/main` siga conteniendo el documento de lanzamiento y el historial mencionado;
4. que el usuario otorgue autorización destructiva explícita para esta eliminación concreta.

La eliminación debe hacerse desde la Terminal nativa del Mac si el puente de Windows vuelve a impedir `unlink`. No se debe ampliar el objetivo a otros directorios ni usar globs.

## Elementos que no deben tocarse en esa operación

- `.git/` del repositorio;
- el stash preexistente;
- ramas locales o remotas;
- worktrees registrados;
- `Claude outputs/`;
- ningún clon de Windows;
- ninguna ruta distinta de la carpeta de cuarentena exacta.
