# Verificacion reproducible de la matriz v15 -- 2026-12-17

## Resultado

- v14: 209 filas, 209 IDs únicos, 199 puntuables, 124.80/199 = 62.714 %.
- v15: 209 filas, 209 IDs únicos, 199 puntuables, 130.60/199 = 65.628 %.
- Cambios de Estado: 12 (I6-04, I6-12, I6-13, I6-14, I6-15, I6-16, I6-18, I6-20, I6-21, I6-23, I6-24, I6-25); filas sin cambio de Estado: 197.
- Distribución v14: {"IV":6,"INV":142,"P":27,"IND":3,"NI":21}.
- Distribución v15: {"IV":6,"INV":154,"P":19,"IND":3,"NI":17}.

## Integridad (todo lo siguiente se verifica en fallo cerrado dentro del generador)

- SHA-256 v14 (fuente, fijado y verificado antes de generar): `27a73024783b0175e08e4475b254f4a697f7c64d7b0d0df1261f45ec10c4cde1`.
- SHA-256 v15: `48d85be90d2d233aa061e21f8ad9a4b5998e2ebb3c5eaf725b8cc9b1c00a55ac`.
- Conjunto de 209 IDs: idéntico entre v14 y v15.
- IDs con Estado distinto entre v14 y v15: exactamente los 12 declarados -- ninguno más, ninguno menos.
- Las filas no declaradas en "cambios" son idénticas carácter por carácter entre v14 y v15.
- Ninguna transición declarada es un no-op.
- Filas fuera del denominador (sin cambios respecto a v14): `I4-14`, `S8-04` y `S12-01`...`S12-08` -- 10 en total.
- Ninguno de los 12 cambios fue pusheado a `origin/main` ni corrió CI/despliegue -- respaldados por código y pruebas ya verificados localmente en esta sesión, mismo criterio ya aplicado en v13.

## Lo verificado y descartado en esta ronda (sin cambio de Estado)

- **I6-09**: el campo `ConsentimientoExpres.metodoRetiro`/`retiradoEn` existe en el schema y se LEE en varios lugares (`agregadosOperativos.ts`, `construccionDataset.ts`), pero ningún punto del código lo ESCRIBE -- sigue siendo un campo de datos sin mecanismo ejecutable de retiro. Sin cambio.
- **I6-17**: ninguna entrega de esta ventana lo toca; la minimización deliberada (no exportar el resultado completo original) sigue vigente tal como v13/v14 la describen. Sin cambio.
- **I6-30**: búsqueda amplia (`grep -rn "causal"`) en todo `src/` no encontró ningún verificador semántico de causalidad -- la regla sigue siendo contractual/de diseño. Sin cambio.
- **I4-16/I4-17**: evidencia débil ya documentada (ver `chainpulse/hallazgo-evidencia-i4-16-i4-17-matriz-v13-2026-12-17.md`), pero ambas ya están en `INV` -- una corrección de evidencia sin cambio de Estado no puede pasar por el Fallo cerrado #2 de este generador. Sin cambio en esta ronda.

## Reproducción

Ejecutar el generador con la v14 existente (`docs/engineering/matriz-individual-209-casillas-2026-12-17-v14.md`) como primer argumento. El proceso falla cerrado si: el SHA-256 de esa v14 no es exactamente `27a73024783b0175e08e4475b254f4a697f7c64d7b0d0df1261f45ec10c4cde1`; no encuentra 209 IDs únicos en v14 o en v15; el conjunto de IDs difiere entre v14 y v15; alguna fila no declarada difiere carácter por carácter; el conjunto de IDs con Estado distinto no es exactamente los 12 declarados; alguna transición declarada no cambia realmente el Estado; o si v14 no reproduce 124,80/199 = 62,714 %.
