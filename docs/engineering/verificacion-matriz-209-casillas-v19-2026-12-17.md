# Verificacion reproducible de la matriz v19 -- 2026-12-17

## Resultado

- v18: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- v19: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- Cambios de Estado: 1 (S12-02: P -> INV, fuera del denominador puntuable). Correcciones de evidencia: 1 (S12-04, mismo Estado). Filas sin ningún cambio: 207.
- Distribución v18 (puntuable): {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.
- Distribución v19 (puntuable): {"IV":6,"INV":154,"P":19,"IND":3,"NI":17} (idéntica a v18 -- ninguna de las 2 filas cambiadas es puntuable).

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v18 (fuente, fijado y verificado antes de generar): `ff7ae8f14f463d64f99a70546ccf4fff356edc0985e7160a844defb36628556e`.
- SHA-256 v19: `e9b991df01217376bdd15ede9c6249dcd9dffcc00ad58b3815ae1931f408e940`.
- Conjunto de 209 IDs: idéntico entre v18 y v19.
- IDs con Estado distinto entre v18 y v19: exactamente 1 (S12-02).
- S12-02 transicionó P -> INV (verificado explícitamente). S12-04 mantuvo su Estado (verificado explícitamente).
- Las 207 filas restantes son idénticas carácter por carácter entre v18 y v19.
- Las filas de S12-02 y S12-04 SÍ difieren carácter por carácter.
- El puntaje y el porcentaje de las 199 filas puntuables NO cambiaron respecto a v18 (ambas filas están fuera del denominador).

## Reproducción

Ejecutar el generador con la v18 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v18.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v18 no es exactamente `ff7ae8f14f463d64f99a70546ccf4fff356edc0985e7160a844defb36628556e`; la transición declarada para S12-02 no cambia realmente el Estado; la corrección de evidencia de S12-04 no cambia ninguna de sus 5 columnas o sí cambia su Estado; no encuentra 209 IDs únicos en v18 o en v19; el conjunto de IDs difiere; alguna fila no declarada difiere carácter por carácter; S12-02 no transiciona exactamente P->INV; S12-04 cambia de Estado; el puntaje o el porcentaje de las 199 filas puntuables cambian; o si v18 no reproduce 130,60/199 = 65,628 %.
