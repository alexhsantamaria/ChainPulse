# Verificacion reproducible de la matriz v13 -- 2026-12-16

## Resultado

- v12: 209 filas, 209 IDs unicos, 200 puntuables, 120.30/200 = 60.150 %.
- v13: 209 filas, 209 IDs unicos, 199 puntuables, 124.65/199 = 62.638 %.
- Cambios de Estado: 10 (I3-22, I3-24, I3-25, I6-19, S8-03, S8-04, S11-09, S11-10, S11-13, S11-18); filas sin cambio de Estado: 199.
- Distribucion v12: {"IV":6,"INV":132,"P":32,"IND":5,"NI":25}.
- Distribucion v13: {"IV":6,"INV":141,"P":26,"IND":5,"NI":21}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v12 (fuente, fijado y verificado antes de generar): `9537a07bdc412ed574113f626984ea317129b47133a029ed0c21ca398ffc3a76`.
- SHA-256 v13: `b7f80676821d2b6742c39575a1b1695b8d2c10d9aafaa18871673d0ef0a32e37`.
- Conjunto de 209 IDs: identico entre v12 y v13 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v12 y v13: exactamente los 10 declarados -- ninguno mas, ninguno menos.
- Las 199 filas no declaradas en "cambios" son identicas caracter por caracter entre v12 y v13 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador en v13: `I4-14`, `S8-04` (nueva esta ronda) y `S12-01`...`S12-08` -- 10 en total, frente a 9 en v12.
- Ninguna de las 10 transiciones fue pusheada a `origin/main` ni corrio CI/despliegue -- todas estan respaldadas unicamente por verificacion local (typecheck, lint, pruebas automatizadas), salvo S8-04 que es una decision de producto sin codigo.

## Reproduccion

Ejecutar el generador con la v12 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-14-v12.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v12 no es exactamente `9537a07bdc412ed574113f626984ea317129b47133a029ed0c21ca398ffc3a76`; no encuentra 209 IDs unicos en v12 o en v13; el conjunto de IDs difiere entre v12 y v13; alguna de las 199 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente las 10 declaradas; alguna transicion declarada no cambia realmente el Estado; o si v12 no reproduce 120,30/200 = 60,15 %.
