# Plan reproducible — matriz individual de 209 casillas v11

**Fecha:** 2026-12-12
**Estado:** preparación completa; recálculo bloqueado hasta recuperar la v10 fuente

## Hallazgo de fuente

La auditoría vigente identifica como última versión:

- `matriz-individual-209-casillas-2026-10-21-v10.md`;
- puntaje `95,95/200 = 47,975%`;
- 209 IDs únicos y 200 filas puntuables.

Esa v10 no está presente en:

- el repositorio Git;
- `_documentos-locales/auditorias/` (solo contiene v3–v6);
- Downloads del Mac;
- el árbol local `BigDevelopment` accesible desde esta sesión.

La documentación indica que vive en el Project “Bigdevelopment”. No debe fabricarse una v11 a partir de v6 porque se perderían las transiciones auditadas de v7–v10 y sería imposible demostrar qué filas cambiaron realmente.

## Fuente mínima necesaria

Recuperar una copia byte a byte de `matriz-individual-209-casillas-2026-10-21-v10.md` y registrar:

- ruta de origen;
- tamaño;
- SHA-256;
- conteo de 209 filas e IDs únicos;
- distribución por estado;
- puntaje reproducido exactamente como `95,95/200`.

La fuente debe preservarse sin editar. v11 será un archivo nuevo.

## Reglas de recalificación

Estados históricos observados:

- `P`: parcial;
- `INV`: implementado y verificado por código/pruebas automatizadas;
- `IV`: implementación validada independientemente en uso real;
- `NI`: no implementado;
- `IND`: indeterminado/no verificado;
- `OR`: fuera de alcance por decisión explícita.

Reglas:

1. No subir a `IV` por pruebas unitarias, CI o lectura de código.
2. No acreditar una casilla por la mera existencia de un modelo o enum.
3. Verificar cada capa exigida literalmente: dominio, persistencia, API, UI y operación.
4. Una pieza fusionada pero no desplegada puede ser `INV`, nunca se presenta como producción.
5. Un bloqueo legal u operativo no convierte una implementación técnica en `NI`, pero debe aparecer en Limitación.
6. Mantener fuera del denominador las mismas nueve filas históricas, salvo evidencia explícita de que v10 cambió esa regla.

## Bloques que requieren revisión completa desde v10

### Incremento 4 — KPIs

Revisar los diez pipelines completos y sus capas. Desde octubre se añadieron, entre otros, Stockout, Lead Time, Variabilidad, OTIF proveedor y los tres KPI de incidentes/tiempos. No reutilizar los estados de v6, que declaraba varios como “solo motor”.

### Incremento 5 — consultas determinísticas

v6 marcaba las 29 casillas como `NI`. El incremento se implementó posteriormente. Cada casilla debe verificarse contra clasificadores/catálogos permitidos, control tenant, cálculo determinístico, contrato de respuesta, auditoría y estados sin datos.

### Incremento 6 — investigación

v6 precede prácticamente todo el incremento. Verificar individualmente:

- sugerencias de preguntas y estados;
- consentimientos separados;
- k-anonimato y generalización;
- construcción/versionado de datasets;
- actor INVESTIGADOR y bitácora;
- endpoints y UI;
- solicitudes de exportación, pg-boss, R2 y descarga firmada;
- runbook/aceptación operativa;
- limitación vigente de preguntas sugeridas para Investigador;
- bloqueos operativos ya resueltos y cualquier aceptación aún pendiente.

### Incremento 7

Mantener separado el avance técnico/documental del gate legal. No acreditar uso con datos o usuarios reales mientras la Tarea #58/ANPD siga pendiente.

## Evidencia base a utilizar

- `MVP-DEFINITIVO.md` como fuente literal de las 209 casillas;
- `PLAN-DE-TRABAJO.md` para diseño y secuencia;
- código y pruebas en `origin/main`;
- historial Git/PR para fecha y trazabilidad;
- `docs/engineering/auditoria-general-deuda-tecnica-post-pr78-2026-12-12.md`;
- documentos preservados por PR #80;
- resultados operativos únicamente cuando estén documentados y observados, no por inferencia.

## Proceso mecánico recomendado

1. Parsear v10 y validar 209 IDs únicos.
2. Extraer cada fila a una estructura estable por ID.
3. Auditar en bloques I2–I7, registrando evidencia concreta y limitación.
4. Aplicar cambios únicamente por ID exacto.
5. Generar tabla de transición v10→v11.
6. Recalcular distribución y puntaje con decimales exactos, sin redondeos intermedios.
7. Confirmar que las filas sin cambio sean idénticas carácter por carácter.
8. Guardar v11 como archivo nuevo y conservar v10 intacta.
9. Publicar el script de transformación o, como mínimo, su hash y salida de verificación.

## Criterios de aceptación de v11

- 209 filas, 209 IDs únicos, cero faltantes y cero duplicados;
- denominador reproducible;
- puntaje derivable de la distribución;
- lista exhaustiva de filas modificadas;
- evidencia verificable para cada transición;
- ninguna declaración de despliegue/producción sin evidencia contemporánea;
- SHA-256 de v10 y v11 registrados;
- v11 guardada en la ubicación documental acordada para el Project Bigdevelopment.

## Próximo paso exacto

Obtener del Project Bigdevelopment el archivo v10 original. Con esa única fuente se puede ejecutar el recálculo completo sin requerir decisiones adicionales ni tocar código, Prisma, Neon, R2 o producción.
