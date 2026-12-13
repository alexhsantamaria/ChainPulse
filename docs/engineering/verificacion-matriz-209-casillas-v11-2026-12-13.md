# Verificación reproducible de la matriz v11 — 2026-12-13

## Resultado

- v10: 209 filas, 209 IDs únicos, 200 puntuables, 95.95/200 = 47.975 %.
- v11: 209 filas, 209 IDs únicos, 200 puntuables, 119.60/200 = 59.800 %.
- Cambios de Estado: 50; filas sin cambio de Estado: 159.
- Distribución v10: {"IV":6,"INV":97,"P":33,"IND":8,"NI":56}.
- Distribución v11: {"IV":6,"INV":130,"P":34,"IND":5,"NI":25}.

## Integridad

- SHA-256 v10: `fa6957e7dafdfa35ca2869f3cb0249d99fb64fe1238411689a3f4f99dda03946`.
- SHA-256 v11: `88df03ebc72ec603f8bfa38c664254cf6c608e2a2d0400c672a0fe331ce48d88`.
- Fuente v10 preservada sin edición: sí; la copia tiene los mismos bytes UTF-8 que el origen recuperado.
- IDs faltantes o duplicados: ninguno.
- Filas fuera del denominador: `I4-14` y `S12-01`…`S12-08`, sin cambios.

## Reproducción

Ejecutar el generador con la v10 original como primer argumento. El proceso falla cerrado si no encuentra 209 IDs únicos, si v10 no reproduce 95,95/200 o si una transición declarada no cambia realmente el Estado.
