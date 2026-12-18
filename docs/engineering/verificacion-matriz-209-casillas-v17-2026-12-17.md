# Verificacion reproducible de la matriz v17 -- 2026-12-17

## Resultado

- v16: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- v17: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- Cambios de Estado: 0. Correcciones de evidencia (mismo Estado): 1 (S10-06). Filas sin ningún cambio: 208.
- Distribución v16: {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.
- Distribución v17: {"IV":6,"INV":154,"P":19,"IND":3,"NI":17} (idéntica a v16).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v16 (fuente, fijado y verificado antes de generar): `7f876837827623fba61bab0e3d296c5db83ce6ffd8019841b1c76ee6074f4249`.
- SHA-256 v17: `35ea2f8f50bbaad02ea76b6a457710fd19809bf13bd5e726f82601866b771e56`.
- Conjunto de 209 IDs: idéntico entre v16 y v17.
- IDs con Estado distinto entre v16 y v17: 0.
- La corrección de evidencia (S10-06) no cambió el Estado de su fila.
- Las 208 filas no declaradas son idénticas carácter por carácter entre v16 y v17.
- La fila de "correccionesEvidencia" (S10-06) SÍ difiere carácter por carácter.
- El puntaje y el porcentaje NO cambiaron respecto a v16.

## Reproducción

Ejecutar el generador con la v16 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v16.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v16 no es exactamente `7f876837827623fba61bab0e3d296c5db83ce6ffd8019841b1c76ee6074f4249`; alguna transición en "cambios" no cambia realmente el Estado; la corrección en "correccionesEvidencia" no cambia realmente ninguna de sus 5 columnas de texto, o si cambia el Estado; no encuentra 209 IDs únicos en v16 o en v17; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; la fila de "correccionesEvidencia" NO difiere carácter por carácter; el puntaje o el porcentaje cambian; o si v16 no reproduce 130,60/199 = 65,628 %.
