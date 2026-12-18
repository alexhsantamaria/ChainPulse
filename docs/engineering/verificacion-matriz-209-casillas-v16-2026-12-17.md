# Verificacion reproducible de la matriz v16 -- 2026-12-17

## Resultado

- v15: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- v16: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- Cambios de Estado: 0. Correcciones de evidencia (mismo Estado): 2 (I4-16, I4-17). Filas sin ningún cambio: 207.
- Distribución v15: {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.
- Distribución v16: {"IV":6,"INV":154,"P":19,"IND":3,"NI":17} (idéntica a v15).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v15 (fuente, fijado y verificado antes de generar): `48d85be90d2d233aa061e21f8ad9a4b5998e2ebb3c5eaf725b8cc9b1c00a55ac`.
- SHA-256 v16: `7f876837827623fba61bab0e3d296c5db83ce6ffd8019841b1c76ee6074f4249`.
- Conjunto de 209 IDs: idéntico entre v15 y v16.
- IDs con Estado distinto entre v15 y v16: 0.
- Ninguna de las 2 correcciones de evidencia cambió el Estado de su fila.
- Las 207 filas no declaradas son idénticas carácter por carácter entre v15 y v16.
- Las 2 filas de "correccionesEvidencia" SÍ difieren carácter por carácter.
- El puntaje y el porcentaje NO cambiaron respecto a v15.

## Reproducción

Ejecutar el generador con la v15 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v15.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v15 no es exactamente `48d85be90d2d233aa061e21f8ad9a4b5998e2ebb3c5eaf725b8cc9b1c00a55ac`; alguna transición en "cambios" no cambia realmente el Estado; alguna corrección en "correccionesEvidencia" no cambia realmente ninguna de sus 5 columnas de texto, o si cambia el Estado; no encuentra 209 IDs únicos en v15 o en v16; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; alguna fila de "correccionesEvidencia" NO difiere carácter por carácter; el puntaje o el porcentaje cambian; o si v15 no reproduce 130,60/199 = 65,628 %.
