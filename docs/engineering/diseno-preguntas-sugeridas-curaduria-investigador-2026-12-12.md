# Diseño — curaduría y descubrimiento seguro de preguntas sugeridas

**Fecha:** 2026-12-12
**Estado:** propuesta documental; no implementada
**Alcance:** Incremento 6 / deuda funcional posterior; sin cambios de código, esquema, migraciones ni datos

## 1. Problema confirmado

`PreguntaSugerida` recibe texto libre desde un endpoint público. Ese texto, `rolSugerido`, `decisionAyuda` y la referencia opcional a `EvaluacionExpresV2` pueden contener o vincular información sensible. El modelo y sus comentarios asignan al Curador metodológico la revisión del contexto original, pero el flujo implementado de seguimiento y transición de estados autoriza exclusivamente al rol `INVESTIGADOR`.

No existe hoy:

- endpoint de listado o detalle para Curador;
- endpoint de listado para Investigador;
- campo separado de texto curado/publicable;
- historial append-only de decisiones del Curador;
- contrato explícito que determine qué estados y campos puede descubrir cada actor.

Por tanto, no es seguro construir una pantalla del Investigador leyendo directamente `PreguntaSugerida.texto` ni reutilizar la fila completa como respuesta API.

## 2. Decisión de producto propuesta

### Curador metodológico

El Curador es el único actor que puede consultar el contenido original recibido y su contexto operacional. Su responsabilidad es:

1. revisar la sugerencia original;
2. agrupar duplicados o variantes;
3. producir una redacción curada que no contenga PII ni secretos comerciales;
4. aprobar, rechazar o especializar la candidata;
5. dejar una decisión append-only con actor, fecha, estado anterior/nuevo y justificación.

El contenido original nunca se sobrescribe: se conserva con acceso restringido para trazabilidad y eventual cumplimiento legal.

### Investigador

El Investigador nunca recibe el texto original, `evaluacionExpresV2Id`, `curadorId`, `contextoSnapshot` crudo, `rolSugerido`, `decisionAyuda` ni notas internas del Curador.

Solo puede descubrir preguntas que tengan una versión curada y se encuentren en alguno de estos estados:

- `CANDIDATA`;
- `EN_PRUEBA`;
- `APROBADA`;
- `ESPECIALIZADA`.

La respuesta debe ser una proyección cerrada y permitida explícitamente, por ejemplo:

- identificador público/no secuencial;
- texto curado;
- razón normalizada;
- estado;
- segmento generalizado ya aprobado para divulgación, si aplica;
- fecha de publicación o de cambio de estado.

Los estados `RECIBIDA`, `AGRUPADA` y `RECHAZADA` no son descubribles por el Investigador. Un identificador inexistente o no visible debe producir la misma respuesta genérica para evitar enumeración.

### Seguimientos

El endpoint de seguimientos del Investigador se mantiene separado del acto de curaduría. El Investigador puede dejar notas cualitativas y solicitar transiciones únicamente sobre preguntas ya visibles para ese rol. La eventual máquina de estados debe definirse explícitamente; hasta entonces no debe ampliarse el grafo por inferencia.

## 3. Cambios de datos recomendados

Un PR de esquema independiente debe evaluar, como mínimo:

- `textoCurado String?`;
- `curadoEn DateTime?`;
- relación con el Curador responsable, reutilizando `curadorId` si su semántica se fija claramente;
- un modelo append-only de decisión de curaduría, distinto de `SeguimientoPreguntaSugerida`;
- restricciones que impidan estados divulgables sin `textoCurado` y sin evidencia de curaduría.

Antes de diseñar la migración se debe medir, mediante una consulta autorizada y de solo lectura en dev/staging, cuántas filas existen por estado y cuántas contienen texto/contexto. No se debe añadir un `CHECK` incompatible con filas heredadas sin un plan de backfill explícito.

No se recomienda reutilizar `SeguimientoPreguntaSugerida` para decisiones del Curador: el modelo actual documenta y restringe su actor a `INVESTIGADOR`, y mezclar ambos eventos haría ambiguo el historial.

## 4. Plan de entrega en PRs pequeños

### PR-Q1 — contrato y esquema de curaduría

- decisión/ADR breve;
- campos y modelo append-only;
- migración aditiva y compatible con datos heredados;
- constraints fail-closed para nuevos estados divulgables;
- pruebas de replay de migraciones contra Postgres local desechable.

### PR-Q2 — API y UI del Curador

- listado y detalle protegidos por `CURADOR_METODOLOGICO`;
- proyección que permite consultar original/contexto solo al Curador;
- acción transaccional de curar/decidir;
- historial append-only;
- pruebas de roles: investigador y administrador no obtienen acceso implícito.

### PR-Q3 — API de descubrimiento del Investigador

- listado paginado de preguntas curadas visibles;
- detalle con respuesta cerrada;
- mismo 404 para inexistente/no visible;
- cero joins o exposición de `EvaluacionExpresV2` al Investigador;
- pruebas negativas de ausencia de todos los campos sensibles.

### PR-Q4 — UI del Investigador y seguimientos

- listado, filtros y detalle;
- accesibilidad completa;
- notas/seguimientos únicamente sobre filas visibles;
- estados vacíos, errores temporales y expiración de sesión;
- pruebas de navegación, permisos y no exposición.

## 5. Pruebas mínimas obligatorias

1. Curador ve el original; Investigador nunca lo recibe.
2. `RECIBIDA`, `AGRUPADA` y `RECHAZADA` son indistinguibles de inexistente para Investigador.
3. Un estado divulgable sin texto curado falla cerrado.
4. Las respuestas no contienen `evaluacionExpresV2Id`, `curadorId`, contexto crudo ni notas internas.
5. La decisión de Curador es append-only y atómica con el cambio de estado.
6. Una carrera de dos decisiones no registra un estado anterior falso.
7. Administrador y Curador no heredan permisos del Investigador, ni viceversa.
8. Texto original y texto curado se someten a límites de tamaño y sanitización de presentación.
9. La paginación usa orden estable y no filtra conteos ocultos.
10. Ninguna sugerencia modifica automáticamente una `CuestionarioVersion` publicada.

## 6. Decisiones que deben aprobarse antes de implementar

- política de retención o anonimización del texto original;
- quién puede pasar cada transición de estado;
- si `AGRUPADA` necesita relación explícita con una pregunta canónica;
- qué segmento generalizado, si alguno, es publicable al Investigador;
- tratamiento de filas heredadas antes de activar constraints estrictos.

## 7. Recomendación

Aprobar primero este contrato como PR documental. Después ejecutar Q1 y Q2 antes de construir cualquier listado para el Investigador. Esto cierra la contradicción actual de actores y evita que una implementación aparentemente pequeña convierta texto libre público en una fuga cross-tenant.
