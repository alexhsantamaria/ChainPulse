# Verificacion reproducible de la matriz v20 -- 2026-12-18

## Resultado

- v19: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- v20: 209 filas, 209 IDs únicos, 199 puntuables, 130.95/199 = 65.804 %.
- Cambios de Estado: 1 (I6-09: P -> INV, dentro del denominador puntuable -- el puntaje SÍ cambia). Correcciones de evidencia: 1 (S9-11, mismo Estado INV). Filas sin ningún cambio: 207.
- Distribución v19 (puntuable): {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.
- Distribución v20 (puntuable): {"IV":6,"INV":155,"P":18,"IND":3,"NI":17}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v19 (fuente, fijado y verificado antes de generar): `e9b991df01217376bdd15ede9c6249dcd9dffcc00ad58b3815ae1931f408e940`.
- SHA-256 v20: `420f7b98d181310b9bdf97d33b5fca0ae621195c547b1409e88888853f6b73c7`.
- Conjunto de 209 IDs: idéntico entre v19 y v20.
- IDs con Estado distinto entre v19 y v20: exactamente 1 (I6-09).
- I6-09 transicionó P -> INV (verificado explícitamente). S9-11 mantuvo su Estado INV (verificado explícitamente).
- Las 207 filas restantes son idénticas carácter por carácter entre v19 y v20.
- Las filas de I6-09 y S9-11 SÍ difieren carácter por carácter.
- El delta de puntaje es exactamente +0,35 (una sola fila puntuable P->INV), verificado explícitamente contra el valor esperado.

## Reproducción

Ejecutar el generador con la v19 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v19.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v19 no es exactamente `e9b991df01217376bdd15ede9c6249dcd9dffcc00ad58b3815ae1931f408e940`; la transición declarada para I6-09 no cambia realmente el Estado; la corrección de evidencia de S9-11 no cambia ninguna de sus 5 columnas o sí cambia su Estado; no encuentra 209 IDs únicos en v19 o en v20; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; I6-09 no transiciona exactamente P->INV; S9-11 cambia de Estado; el delta de puntaje no es exactamente +0,35; o si v19 no reproduce 130,60/199 = 65,628 %.
