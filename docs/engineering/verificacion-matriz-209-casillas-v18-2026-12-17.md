# Verificacion reproducible de la matriz v18 -- 2026-12-17

## Resultado

- v17: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- v18: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- Cambios de Estado: 1 (S12-07: IND -> P, fuera del denominador puntuable). Correcciones de evidencia: 0. Filas sin ningún cambio: 208.
- Distribución v17 (puntuable): {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.
- Distribución v18 (puntuable): {"IV":6,"INV":154,"P":19,"IND":3,"NI":17} (idéntica a v17 -- S12-07 no es puntuable).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v17 (fuente, fijado y verificado antes de generar): `35ea2f8f50bbaad02ea76b6a457710fd19809bf13bd5e726f82601866b771e56`.
- SHA-256 v18: `ff7ae8f14f463d64f99a70546ccf4fff356edc0985e7160a844defb36628556e`.
- Conjunto de 209 IDs: idéntico entre v17 y v18.
- IDs con Estado distinto entre v17 y v18: exactamente 1 (S12-07).
- S12-07 transicionó IND -> P (verificado explícitamente).
- Las 208 filas restantes son idénticas carácter por carácter entre v17 y v18.
- La fila de S12-07 SÍ difiere carácter por carácter.
- El puntaje y el porcentaje de las 199 filas puntuables NO cambiaron respecto a v17 (S12-07 está fuera del denominador).

## Reproducción

Ejecutar el generador con la v17 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v17.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v17 no es exactamente `35ea2f8f50bbaad02ea76b6a457710fd19809bf13bd5e726f82601866b771e56`; la transición declarada en "cambios" no cambia realmente el Estado; no encuentra 209 IDs únicos en v17 o en v18; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; la fila de S12-07 NO difiere carácter por carácter; S12-07 no transiciona exactamente IND->P; el puntaje o el porcentaje de las 199 filas puntuables cambian; o si v17 no reproduce 130,60/199 = 65,628 %.
