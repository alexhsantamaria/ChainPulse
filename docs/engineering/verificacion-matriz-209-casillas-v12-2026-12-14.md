# Verificacion reproducible de la matriz v12 -- 2026-12-14

## Resultado

- v11: 209 filas, 209 IDs unicos, 200 puntuables, 119.60/200 = 59.800 %.
- v12: 209 filas, 209 IDs unicos, 200 puntuables, 120.30/200 = 60.150 %.
- Cambios de Estado: 2 (I6-01, I6-02); filas sin cambio de Estado: 207.
- Distribucion v11: {"IV":6,"INV":130,"P":34,"IND":5,"NI":25}.
- Distribucion v12: {"IV":6,"INV":132,"P":32,"IND":5,"NI":25}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v11 (fuente, fijado y verificado antes de generar): `88df03ebc72ec603f8bfa38c664254cf6c608e2a2d0400c672a0fe331ce48d88`.
- SHA-256 v12: `9537a07bdc412ed574113f626984ea317129b47133a029ed0c21ca398ffc3a76`.
- Conjunto de 209 IDs: identico entre v11 y v12 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v11 y v12: exactamente `I6-01` e `I6-02` -- ninguno mas, ninguno menos.
- Las 207 filas no declaradas en "cambios" son identicas caracter por caracter entre v11 y v12 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador: `I4-14` y `S12-01`...`S12-08`, sin cambios respecto a v11.
- Alcance de esta ronda: unicamente I6-01 e I6-02, por instruccion explicita.

## Reproduccion

Ejecutar el generador con la v11 fusionada (PR #86, `docs/engineering/matriz-individual-209-casillas-2026-12-13-v11.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v11 no es exactamente `88df03ebc72ec603f8bfa38c664254cf6c608e2a2d0400c672a0fe331ce48d88`; no encuentra 209 IDs unicos en v11 o en v12; el conjunto de IDs difiere entre v11 y v12; alguna de las 207 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente `I6-01`/`I6-02`; alguna transicion declarada no cambia realmente el Estado; o si v11 no reproduce 119,60/200.
