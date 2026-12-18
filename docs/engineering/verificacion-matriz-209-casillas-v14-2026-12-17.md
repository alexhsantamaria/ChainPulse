# Verificacion reproducible de la matriz v14 -- 2026-12-17

## Resultado

- v13: 209 filas, 209 IDs unicos, 199 puntuables, 124.65/199 = 62.638 %.
- v14: 209 filas, 209 IDs unicos, 199 puntuables, 124.80/199 = 62.714 %.
- Cambios de Estado: 2 (S10-01, S10-03); filas sin cambio de Estado: 207.
- Distribucion v13: {"IV":6,"INV":141,"P":26,"IND":5,"NI":21}.
- Distribucion v14: {"IV":6,"INV":142,"P":27,"IND":3,"NI":21}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador, no solo se declara aqui)

- SHA-256 v13 (fuente, fijado y verificado antes de generar): `b7f80676821d2b6742c39575a1b1695b8d2c10d9aafaa18871673d0ef0a32e37`.
- SHA-256 v14: `27a73024783b0175e08e4475b254f4a697f7c64d7b0d0df1261f45ec10c4cde1`.
- Conjunto de 209 IDs: identico entre v13 y v14 (ningun ID agregado, eliminado ni renombrado).
- IDs con Estado distinto entre v13 y v14: exactamente los 2 declarados -- ninguno mas, ninguno menos.
- Las 207 filas no declaradas en "cambios" son identicas caracter por caracter entre v13 y v14 (verificado linea por linea).
- Ninguna transicion declarada es un no-op (mismo estado antes y despues).
- Filas fuera del denominador en v14 (sin cambios respecto a v13): `I4-14`, `S8-04` y `S12-01`...`S12-08` -- 10 en total, igual que en v13.
- Ninguno de los 2 cambios fue pusheado a `origin/main` ni corrio CI/despliegue (son hallazgos de auditoria de solo lectura contra produccion, no codigo nuevo) -- respaldados exclusivamente por `chainpulse/auditoria-real-produccion-s10-i2-22-2026-12-17.md`.

## Alcance deliberadamente minimo (ver cabecera de la matriz v14 para el detalle completo)

Esta ronda NO reevaluo las ~54 filas P/IND/NI restantes de v13, varias de las cuales (bloque Incremento 6 "Datos investigables"/"Espacio del investigador": I6-04, I6-09, I6-12 a I6-30; tambien I4-16/I4-17, ver `chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md`) muestran evidencia visiblemente mas debil que el resto de la matriz y posiblemente ya esten resueltas por entregas de 2026-12-15/16 nunca reflejadas en ninguna version. Se deja pendiente de que Alex decida si prioriza una recalculacion mas grande.

## Reproduccion

Ejecutar el generador con la v13 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-16-v13.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v13 no es exactamente `b7f80676821d2b6742c39575a1b1695b8d2c10d9aafaa18871673d0ef0a32e37`; no encuentra 209 IDs unicos en v13 o en v14; el conjunto de IDs difiere entre v13 y v14; alguna de las 207 filas no declaradas difiere caracter por caracter; el conjunto de IDs con Estado distinto no es exactamente los 2 declarados; alguna transicion declarada no cambia realmente el Estado; o si v13 no reproduce 124,65/199 = 62,638 %.
