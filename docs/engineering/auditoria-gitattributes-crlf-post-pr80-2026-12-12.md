# Auditoría de `.gitattributes` y terminaciones de línea

**Fecha:** 2026-12-12
**Modo:** solo lectura; no se modificó ningún archivo del repositorio

## Resultado

La deuda general de terminaciones de línea ya fue atendida por el commit `f6bc3677b904b5b71ac5f120607a0abdc4e42148`, actualmente ancestro de `origin/main`.

La configuración vigente es correcta para el código ordinario:

- `* text=auto eol=lf`;
- `.bat` y `.cmd` en CRLF;
- formatos binarios comunes declarados como binarios.

El índice contiene 869 archivos rastreados. No hay archivos de texto con terminaciones mixtas. En el worktree antiguo examinado aparecen 88 archivos con CRLF físico, pero 85 de ellos tienen contenido LF en el índice y no producen cambios en `git status`; son un efecto local de un checkout anterior con `core.autocrlf=true`, no deuda del repositorio.

## Excepción real pendiente

Tres archivos históricos de evidencia RF24 permanecen en CRLF también dentro del índice:

- `docs/operations/rf24/2026-10-28/reporte-verificacion-post-deploy.json`;
- `docs/operations/rf24/2026-10-28/verificacion-post-deploy-cruda.json`;
- `docs/operations/rf24/2026-10-28/rf24-post-deploy-v3-verificacion.log`.

Esto es intencional y debe preservarse. Sus SHA-256 actuales coinciden exactamente con `docs/operations/rf24/2026-10-28/SHA256SUMS.txt`:

- `4e6fd0c60fd892e00934cdf2d3ba7fdde12be274de4dbc9c0446d308012cc053`;
- `a331c425e23f3dfa2164427abdeef57c5c855eec09275aee7d6d2eb2cd6e16dd`;
- `df8d5debeea4e474f22fc41b81a88465172130115a061514af90a37e5db3e3c9`.

Una futura ejecución indiscriminada de `git add --renormalize .` cambiaría esos bytes y rompería la verificación forense.

## PR mínimo recomendado

Crear un PR independiente que modifique únicamente `.gitattributes` y agregue tres excepciones literales:

```gitattributes
# Evidencia RF24: conservar bytes exactos validados por SHA256SUMS.txt.
docs/operations/rf24/2026-10-28/reporte-verificacion-post-deploy.json -text
docs/operations/rf24/2026-10-28/verificacion-post-deploy-cruda.json -text
docs/operations/rf24/2026-10-28/rf24-post-deploy-v3-verificacion.log -text
```

No debe ejecutar `git add --renormalize .`, ni modificar los tres archivos de evidencia, ni actualizar sus hashes.

## Validación obligatoria del PR

1. `git diff --cached --name-status` muestra solo `.gitattributes`.
2. Los tres SHA-256 siguen coincidiendo con `SHA256SUMS.txt`.
3. `git check-attr text -- <ruta>` devuelve `text: unset` para las tres rutas.
4. `git diff-tree --check HEAD^ HEAD` queda limpio.
5. No se necesita ejecutar tests, typecheck ni build: es un cambio exclusivo de atributos y preservación de evidencia.

## Conclusión

No hace falta otro PR de normalización general. Solo falta proteger explícitamente estas tres evidencias históricas antes de cualquier renormalización futura.
