# Auditoría del stash histórico

**Fecha:** 2026-12-12
**Modo:** solo lectura; el stash no fue aplicado, modificado ni eliminado

## Identidad

- Referencia: `stash@{0}`.
- Commit: `3ef9b2f07e0c47ab8c9b37314f82132ce66dac81`.
- Fecha: 2026-11-06T05:43:25Z.
- Base: `4dbf8e95b1598cf0af6066668db5583e2f9bc73e`.
- Asunto: `WIP on incremento4-pr1-resultados-kpi-visibles`.
- Tiene tres padres: base, índice y archivos no rastreados.

## Cambios WIP rastreados

El parche modifica seis archivos de OTIF, Fill Rate y Cobertura para añadir navegación hacia resultados/detalles duraderos.

Se generó el parche exacto base→stash y se ejecutó:

```text
git apply --reverse --check --ignore-space-change --ignore-whitespace
```

sobre `main`. Resultado: exit 0. Esto demuestra que el parche ya está incorporado en la versión actual. Además, las cadenas y rutas funcionales correspondientes están presentes en los wizards y páginas actuales.

## Tercer padre — archivos originalmente no rastreados

- Contiene 38 archivos.
- Los 38 existen actualmente en `origin/main`.
- 20 conservan exactamente el mismo blob.
- 18 evolucionaron posteriormente.
- Las versiones actuales incluyen ampliaciones, correcciones y pruebas posteriores; ninguna ruta desapareció.
- Siete de las versiones antiguas evolucionadas aparecen explícitamente en el historial de `main`; las once restantes eran snapshots intermedios del stash, pero sus rutas y funcionalidad existen en versiones actuales más completas.

Ejemplos de evolución verificada:

- scripts RF19 ampliados con validaciones y modos de aceptación posteriores;
- detalle KPI compartido y pruebas crecieron sustancialmente;
- páginas de Cobertura incorporaron correcciones y mayor cobertura;
- wrappers OTIF/Fill Rate corrigieron la ruta relativa del componente compartido;
- RF20 y estado de visualización KPI recibieron implementaciones posteriores.

## Conclusión

El stash no conserva trabajo funcional único pendiente de integración. Su contenido está incorporado o superado por `main`.

Puede eliminarse mediante `git stash drop 'stash@{0}'`, pero únicamente después de:

1. reconfirmar que sigue apuntando al commit `3ef9b2f...`;
2. confirmar que `main` continúa limpio y sincronizado;
3. obtener autorización destructiva explícita para retirar ese stash concreto.

No se recomienda aplicarlo: reintroduciría versiones antiguas y produciría conflictos sobre archivos que evolucionaron ampliamente.
