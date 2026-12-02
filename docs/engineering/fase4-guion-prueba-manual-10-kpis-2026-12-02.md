---
title: Fase 4 — guion de prueba manual integral de los 10 KPIs
fecha: 2026-12-02
tipo: guion de prueba manual — para ejecutar a mano (Alex o un agente con navegador y sesión real); ningún paso de este documento fue ejecutado contra datos reales en esta ronda
alcance: los 10 KPIs del catálogo vigente, sobre `main @ 5f4cf1c0bb3647e523914a4357626372d3b31560`
fase: Fase 4 de la ronda integral de cierre técnico autorizada el 2026-12-02 — complemento de `fase4-auditoria-estructural-10-kpis-2026-12-02.md`
---

# Fase 4 — guion de prueba manual de los 10 KPIs

Ningún paso de este guion se ejecutó contra Neon/Preview/Production en esta ronda — es una auditoría estructural + documento de prueba, no una ejecución. La Sección 5 marca explícitamente qué pasos necesitan escribir datos reales y requieren autorización separada antes de ejecutarse.

## 1. Checklist común — repetir para cada uno de los 10 KPIs

Para cada KPI, con una sesión ADMINISTRADOR y otra RESPONSABLE (dos pasadas):

1. **Entrada desde el catálogo**: ¿existe un enlace visible desde el dashboard hacia este KPI para este rol? (Para 6 de los 10, hoy la respuesta es NO — ver Hallazgo 2 de la auditoría estructural; navegar por URL directa y continuar el resto del checklist igual.)
2. **Captura manual o pegada** (N/A para Cobertura, que es importación CSV): pegar un bloque de filas válido, confirmar que el wizard las parsea y muestra la previsualización correcta.
3. **Validaciones**: enviar al menos una fila inválida (campo faltante, tipo incorrecto, fecha mal formada) y confirmar que el wizard la señala sin bloquear las filas válidas restantes.
4. **Previsualización**: confirmar que los valores calculados en la previsualización coinciden con los que aparecen después de confirmar (sin discrepancia entre "lo que se muestra antes" y "lo que se persiste").
5. **Confirmación**: confirmar la declaración; verificar el mensaje de éxito y que redirige o actualiza la vista esperada.
6. **Persistencia**: recargar la página (F5) y confirmar que los datos confirmados siguen ahí (no es un estado solo-de-cliente).
7. **Histórico** (N/A para OTIF Proveedor, decisión de producto): abrir el listado histórico y confirmar que la observación recién confirmada aparece.
8. **Detalle**: abrir el detalle de una observación concreta (`observaciones/[id]` o `importaciones/[id]`) y confirmar que todos los campos coinciden con lo declarado.
9. **Análisis** (N/A para OTIF Proveedor): si el KPI tiene vista de tendencia/análisis, confirmar que no rompe con una sola observación ni con observaciones de distintos períodos.
10. **Acciones** (N/A para OTIF Proveedor y para Cobertura, que usa `IMPORTACION_CSV` en vez de `OBSERVACION_KPI`): abrir el panel de acciones/decisión sobre una observación y confirmar que se puede registrar una acción sin error.
11. **Navegación sin 404**: desde el detalle, volver al listado; desde el listado, volver al dashboard — confirmar que ningún enlace intermedio da 404.
12. **Estado vacío**: con una cadena sin ninguna observación de este KPI, confirmar que el mensaje de "sin datos" es específico de este KPI (no un genérico mal aplicado — ver Sección 4 de la auditoría estructural).
13. **Estado cero real**: si el KPI admite un valor legítimo de cero (p. ej. cero incidentes en el período, cero quiebres de stock), confirmar que se distingue visualmente de "sin datos" (mensaje distinto, no el mismo texto).
14. **Estado sin datos tras exclusiones**: forzar que todas las filas de una carga queden excluidas del cálculo (sin `fin`, o con `fin` anterior a `inicio` — ver Sección 4 de la auditoría estructural, ambos casos son indistinguibles para el motor) y confirmar qué mensaje ve el usuario — este es un punto que la auditoría estática no pudo resolver, exclusivo de la prueba manual.
15. **Permisos**: con la sesión RESPONSABLE, confirmar que los botones de declarar/confirmar/acciones están ausentes o deshabilitados (nunca que aparezcan y fallen al hacer clic — eso sería peor, un permiso de UI inconsistente con el de API).
16. **Mensajes específicos y coherentes**: ningún mensaje de error genérico tipo "Ha ocurrido un error" sin indicar qué falló — confirmar que los mensajes nombran el campo/motivo real.

## 2. KPIs de incidentes — Tiempo de Detección, Tiempo de Decisión, Tiempo de Recuperación

Repetir esta sub-sección completa **3 veces**, una por KPI (son el mismo modelo `IncidenteOperativo`, pero cada wrapper calcula un par de timestamps distinto — ver Sección 6 de la auditoría estructural). **Prioridad alta**: son los únicos 3 KPIs sin ningún test automatizado hoy (Hallazgo 1).

1. **Crear incidente**: declarar un incidente nuevo con `ocurrioEn` y el/los timestamp(s) relevante(s) para este KPI poblados. Confirmar que se calcula y persiste correctamente.
2. **Comprobar cronología**: declarar un incidente donde los timestamps estén en el orden lógico esperado (`ocurrioEn` ≤ `interrumpioEn` ≤ `detectadoEn` ≤ `decididoEn` ≤ `recuperadoEn`) y confirmar que el valor calculado es el esperado a mano (diferencia en horas).
3. **Detección / decisión / recuperación**: confirmar específicamente que el KPI usa el par de timestamps correcto (p. ej. Tiempo de Detección = `detectadoEn - ocurrioEn`, no `decididoEn - ocurrioEn` por error) — comparar el resultado mostrado contra un cálculo manual con una calculadora.
4. **Casos sin timestamp**: declarar un incidente donde el timestamp final relevante para este KPI quede `null` (incidente todavía no detectado/decidido/recuperado). Confirmar que esa fila queda excluida del promedio sin romper el cálculo de las demás, y revisar qué mensaje ve el usuario (ver punto 14 de la Sección 1).
5. **Orden temporal inválido**: declarar un incidente donde el timestamp final sea *anterior* al inicial para este KPI (dato cargado con error). Confirmar que el motor lo excluye igual que el caso sin timestamp (comportamiento ya confirmado por lectura del código, Sección 4 de la auditoría) — y confirmar si el usuario recibe alguna señal de que ese dato en particular es sospechoso, o si se pierde silenciosamente en el promedio.
6. **Incidentes fuera del período**: declarar un incidente con `ocurrioEn` fuera del rango de fechas que el filtro de período está mostrando. Confirmar que no aparece en el cálculo del período activo, pero sí aparece si se cambia el filtro al período correcto.
7. **Idempotencia**: reconfirmar el mismo incidente (misma `referenciaClave`) con datos actualizados. Confirmar que **actualiza la fila existente** (restricción `@@unique([cadenaId, referenciaClave])`, Sección 6 de la auditoría) y que el histórico no muestra un duplicado.
8. **Histórico y detalle**: confirmar que el incidente aparece en el histórico con sus 5 timestamps visibles (los que estén poblados) y que el detalle no oculta ninguno.

## 3. Stockout — dependencia de zona horaria

1. **Zona horaria efectiva**: con la cadena en una zona horaria conocida (p. ej. `America/Lima`, UTC-5), declarar un stockout con una fecha/hora cerca de medianoche local y confirmar que el día calendario que se le asigna es el correcto en esa zona, no en UTC.
2. **Zona histórica inmutable**: cambiar la zona horaria de la cadena (si el permiso lo permite, ver punto 6) después de ya tener stockouts declarados, y confirmar que los stockouts **ya confirmados** conservan la fecha calendario que tenían al momento de declararse — no se recalculan retroactivamente con la nueva zona (este es el comportamiento que `docs/engineering/correccion-stockout-zona-historica-fecha-calendario-2026-11-28.md` y `diseno-stockout-zonahoraria-2026-11-28.md` ya documentan como diseño aprobado — este paso confirma que el comportamiento documentado sigue siendo el real).
3. **Fechas alrededor de DST**: si la zona de prueba observa horario de verano (la mayoría de zonas sudamericanas relevantes para este proyecto no lo observan actualmente — confirmar con qué zona de prueba se cuenta antes de ejecutar este paso; si ninguna zona disponible observa DST, documentar esto como limitación del guion, no como caso "sin aplicar").
4. **Zonas extremas**: probar con una zona de offset extremo (p. ej. UTC+14 o UTC-12) y confirmar que el cálculo de día calendario no se rompe en el límite.
5. **Fecha calendario inexistente**: si la zona de prueba tuvo alguna vez un cambio de zona horaria nacional con un "día saltado" (poco común, pero confirmar si aplica a alguna zona soportada), probar ese caso específico.
6. **Permisos para modificar la zona de la cadena**: confirmar con la sesión RESPONSABLE que el endpoint `/api/cadenas/[id]/zona-horaria` rechaza el cambio (o que el botón no está disponible en la UI), y que con ADMINISTRADOR sí funciona — este control vive en una ruta separada de las rutas de KPIs (Sección 3 de la auditoría estructural) y no se verificó su permiso real en esta auditoría, solo se confirmó que la ruta existe.

## 4. Lead time y Variabilidad de lead time

Repetir para los dos KPIs (comparten motor y wizard con el mismo patrón, Sección 5 de la auditoría estructural):

1. **Cero válido**: declarar un proceso con `inicio === fin` (duración cero) y confirmar que se acepta y se calcula como `0`, no como "sin datos".
2. **Una sola fila**: declarar una única observación y confirmar que el promedio/variabilidad se calcula igual (para Variabilidad, con una sola fila la desviación estándar matemáticamente no está definida o es `0` según la fórmula usada — confirmar cuál de las dos cosas hace el sistema y si el mensaje es coherente con eso).
3. **Mínimo de filas**: confirmar cuál es, en la práctica, el mínimo de filas que el wizard exige antes de habilitar "previsualizar" (no se determinó por lectura de código en esta auditoría).
4. **Duplicados heurísticos**: pegar un bloque con al menos 2 filas que el wizard debería detectar como "posible duplicado" (mismo proceso, fechas iguales o muy cercanas) y confirmar que aparece el mensaje "N fila(s) con posible duplicado..." (Sección 5 de la auditoría) y que **no bloquea** la confirmación — confirmar explícitamente las dos cosas, no solo una.
5. **Orden preservado**: pegar filas en un orden específico y confirmar que el histórico/detalle las muestra en el mismo orden relativo que se pegaron (o en el orden documentado si el sistema las reordena a propósito — confirmar cuál es el comportamiento esperado antes de calificar esto como correcto o incorrecto).
6. **Numerador/denominador nulos**: para Lead time, declarar una fila sin `fin` (numerador nulo en la práctica) y confirmar que queda excluida del promedio con el mensaje correcto (Sección 4 de la auditoría: mismo camino de código que "orden temporal inválido").
7. **Mensajes de SIN_DATOS y CERO_REAL**: con una cadena sin ninguna observación, confirmar el mensaje SIN_DATOS; con observaciones cuyo resultado real es cero, confirmar el mensaje CERO_REAL — y confirmar que son mensajes **visiblemente distintos** entre sí (punto 13 de la Sección 1).

## 5. Pasos que requieren escribir datos reales — pendientes de autorización separada

Ningún paso de este guion requiere, por sí mismo, escribir en Neon/Preview/Production — todos pueden ejecutarse contra una base de prueba local o un tenant de prueba ya existente. El único punto donde este guion recomienda tener cuidado explícito:

- **Entorno exacto**: cualquier ejecución de este guion contra el Preview real de Vercel escribe en la base de datos que ese Preview tiene configurada — si esa base es la misma que Production (a confirmar, no asumido: depende de la configuración de variables de entorno de Preview en Vercel, fuera del alcance de esta auditoría), entonces **todo** este guion pasa a ser una escritura en Production y requiere la misma autorización que cualquier otra escritura real.
- **Datos que se crearían**: para cada KPI, 2-5 observaciones/incidentes de prueba con un prefijo identificable en su campo de texto libre (p. ej. `referencia`/`titulo` con el prefijo `PRUEBA-FASE4-2026-12-02-`) para poder encontrarlos y limpiarlos después sin ambigüedad.
- **Datos que se modificarían**: potencialmente la `zonaHoraria` de la cadena de prueba (Sección 3, punto 2) — esto afecta la interpretación de TODOS los stockouts de esa cadena, no solo los de prueba; usar una cadena de prueba dedicada, nunca una cadena con datos reales de un cliente piloto.
- **Estrategia de limpieza**: borrar (no solo archivar) las filas con el prefijo `PRUEBA-FASE4-2026-12-02-` al terminar, vía un script dedicado de limpieza (en la línea de los `scripts/limpiar:*` ya existentes en `package.json`) — nunca a mano con SQL directo contra Neon sin pasar por el mismo camino de `tenantClient()`/RLS que usa el código de producción.
- **Comandos o pasos**: no se proponen comandos concretos en este documento — hace falta primero que Alex confirme contra qué entorno (Preview dedicado vs. Production) se ejecutaría esto, porque ese dato cambia por completo el nivel de autorización necesario.
- **Riesgos**: contaminar métricas reales de un cliente piloto si se usa la cadena equivocada; dejar residuos de prueba sin limpiar si el script de limpieza falla a mitad de camino (mitigar con el mismo prefijo identificable, para poder re-ejecutar la limpieza de forma idempotente).

**Esta sección queda marcada como pendiente de autorización explícita y separada — no se ejecuta en esta ronda.** El resto del guion (Secciones 1-4) es seguro de ejecutar contra cualquier entorno de prueba sin autorización adicional, dado que no modifica nada fuera de los datos de prueba que el propio guion crea y limpia.
