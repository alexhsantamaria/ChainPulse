# Auditoría de solo lectura y diseño — Stockout (zona horaria + pipeline completo)

**Fecha:** 2026-11-28
**Base auditada:** `main@39d9440f2cbb035db8b5494fdda78205bda3efac` (copia aislada, clon local sin red — `git clone --local --no-hardlinks`, checkout en esa copia, nunca en el repositorio autoritativo). Confirmado al cerrar: el repositorio autoritativo del Mac sigue en `main` en ese mismo commit, árbol limpio (`main...origin/main`) — coincide exactamente con la base que diste, consistente con que el merge/push de Lead time (PR #46) ya se completó por tu lado. No se creó rama, no se modificó ningún archivo, no se ejecutó Prisma, Neon, migraciones, seeds, integraciones ni despliegues en ningún momento de esta sesión.

Esta auditoría retoma y cierra la **pregunta de diseño pendiente #1** identificada el 2026-11-06 (`auditoria-incremento4-kpis-2026-11-06.md`, Project): *"Stockout — zonaHoraria hoy solo existe en DefinicionKpi.zonaHoraria... ¿Se reutiliza el default de DefinicionKpi, se agrega un campo a Cadena, o se pide explícitamente en cada declaración?"* — que bloqueaba el PR B3 (Stockout) de esa auditoría. Lead time (B1) ya se construyó y mergeó desde entonces; este documento es el diseño equivalente para Stockout.

> **ACTUALIZACIÓN (2026-11-28, post-implementación, segunda ronda de corrección)** — Este documento es la auditoría/diseño ORIGINAL, previa a construir nada. La implementación real (rama `codex/kpi-stockout-pipeline`) siguió este diseño en su mayor parte, pero corrigió dos puntos que este documento, tal como se escribió originalmente, dejaba mal o incompleto. Se anotan inline (buscar "CORRECCIÓN 2026-11-28" en las Secciones 3, 5, 7 y 8.4/8.5) en vez de reescribir la auditoría original, para no perder el razonamiento que llevó a la decisión inicial. Resumen de las dos correcciones, ver detalle en `chainpulse/correccion-stockout-zona-historica-fecha-calendario-2026-11-28.md` (Project):
> 1. **Zona histórica inmutable**: la precedencia real implementada es `observación existente.zonaHorariaReferencia ?? cadena.zonaHoraria ?? definicionKpi.zonaHoraria` (ver Sección 7) — no "recalcular siempre con la configuración vigente" como una primera entrega interpretó por error.
> 2. **Fecha calendario para cualquier zona**: la fecha de corte por fila ancla a **mediodía LOCAL en la zona de destino** (vía `Intl.DateTimeFormat`, verificado con `diaEnZona()`), no a mediodía UTC fijo como proponía originalmente la Sección 3 de este documento — ese ancla fijo fallaba para zonas de offset extremo (`Pacific/Kiritimati`, UTC+14). Ver Sección 5 para la detección de fechas locales inexistentes.

---

## 1. Motor actual de Stockout y sus pruebas

`src/engine/kpis/stockout.ts` (178 líneas) ya existe, **completo y probado**, cerrado por vos el 2026-09-24 en tres rondas de revisión. No requiere ningún cambio para este diseño. Reglas vigentes:

1. Una observación = SKU + ubicación + fecha de corte (día calendario, nunca fecha/hora).
2. Duplicados exactos dentro de la misma carga se colapsan a una sola observación; duplicados que **difieren** son conflicto real — se excluyen ambos, nunca se elige un "ganador" en silencio.
3. Stock faltante o no numérico se excluye y se informa — nunca se convierte en 0.
4. Sin observaciones válidas → `valor: null` ("Sin datos suficientes").
5. El período lo determina quien llama (Bloque B/infra), filtrando filas antes de pasarlas al motor.
6. Nunca se rellenan días faltantes ni se llama "porcentaje de días sin stock" — describe la muestra registrada.
7. **La fecha de corte usa el día calendario según una zona horaria explícita (parámetro `zonaHoraria`), no UTC** — exactamente la pregunta que este documento resuelve. El motor ya está preparado para recibirla; solo le falta quien se la resuelva.
8. Stock negativo cuenta como "sin stock" (entra al numerador) Y se señala aparte como anomalía — nunca se excluye.
9. Productos inactivos (`activo === false`) se excluyen.

Helper compartido: `diaEnZona(fecha: Date, zonaHoraria: string): string` en `src/engine/kpis/compartido.ts`, vía `Intl.DateTimeFormat("en-CA", { timeZone: zonaHoraria, ... })` — maneja **cualquier** zona IANA, DST incluido (ver Sección 5). Es el mismo helper que ya usa Cobertura; no hay dos implementaciones a mantener.

**Pruebas del motor** (`src/engine/kpis/__tests__/stockout.test.ts`, 13 casos): cubren el ejemplo de referencia (100 obs., 12% sin stock), 0%, exclusión de faltantes/inactivos, "sin datos suficientes", anomalía de stock negativo vs. stock cero, colapso de duplicados exactos, conflicto de duplicados que difieren, días distintos en la misma zona (no duplicado), **la hora del día se ignora dentro del mismo día de corte**, **la fecha de corte se calcula en la zona indicada, no en UTC** (caso explícito: `2026-01-01T02:00:00Z` es `2025-12-31` en Lima pero `2026-01-01` en UTC — el motor ya demuestra que usa la zona, no UTC), y distinta ubicación del mismo SKU el mismo día (no duplicado).

**Conclusión de esta sección: cero trabajo pendiente en `src/engine/`.** Todo lo que falta es infraestructura (Bloque B) — exactamente el mismo punto de partida que tuvo Lead time antes de construirse.

---

## 2. Modelos `Empresa`, `Cadena`, `DefinicionKpi` y configuración regional existente

Leí los tres modelos completos en `prisma/schema.prisma`. Hallazgo central: **el único campo de zona horaria en todo el esquema vive en `DefinicionKpi`**:

```
model DefinicionKpi {
  ...
  zonaHoraria     String @default("America/Lima")
  ...
}
```

- `Empresa`: sin ningún campo de zona horaria, locale, país o región.
- `Cadena`: sin ningún campo de zona horaria, locale, país o región (tiene `tipoOperacion`, `periodoInicio`/`periodoFin` de la cadena de valor, nada geográfico).
- `Usuario`/`UsuarioPlataforma`: sin ningún campo de zona horaria ni locale.
- Única aparición de un campo "país" en **todo** el esquema: `EvaluacionExpresV2.pais` (línea 836) — pertenece al cuestionario anónimo RF21, un dominio completamente distinto (evaluación express), sin relación con `Cadena`/`Empresa`/KPIs. No es una fuente aprovechable.
- No existe hoy, en ningún punto del código, una UI para **ver ni editar** `DefinicionKpi.zonaHoraria` — es un valor de seed/ops, invisible para cualquier usuario del producto.

`DefinicionKpi.zonaHoraria` ya se **usa en producción de código** (no solo declarado): `src/infra/kpis/cobertura/job.ts` línea 245 y 265 lo lee explícitamente al procesar una importación de Cobertura (`definicionKpi.zonaHoraria`, nunca un default inventado ahí), con el comentario: *"zonaHoraria de la definicion global del KPI, nunca un default inventado aca"*. Esto confirma que la resolución actual (para el único KPI zone-sensitive ya construido, Cobertura) es: **un valor global por KPI, no por cadena ni por empresa.**

Contraste documental importante: el texto de `prisma/seedDefinicionesKpi.ts` para STOCKOUT y COBERTURA dice literalmente *"según la zona horaria **de la cadena**"* — pero el código real lee la zona horaria **de la definición del KPI**, no de la cadena. Esta es una discrepancia entre la descripción visible al usuario (la que se muestra en el catálogo/`DefinicionKpi.descripcion`) y el mecanismo real — vale la pena corregir el texto o el mecanismo, no dejar la discrepancia tal cual.

`ObservacionCobertura` (la tabla específica de Cobertura, no la genérica) **sí** guarda, por fila, qué zona horaria se usó:

```
zonaHorariaReferencia String   // zona horaria IANA usada por diaEnZona() para calcular fechaCorte -- se guarda para poder auditar/recalcular, nunca se asume despues
```

`ObservacionKpi` (la tabla genérica que usan OTIF/Fill Rate/Lead time, y la que Stockout reutilizaría según el patrón ya establecido) **no tiene** un campo equivalente. Esto importa para la Sección 6.

---

## 3. Cómo OTIF, Fill Rate, Cobertura y Lead time manejan períodos y fechas — y por qué Stockout es distinto

Hay **dos capas de fecha completamente separadas** en este código, y confundirlas sería el error de diseño más probable:

**Capa A — `periodoInicio`/`periodoFin` de `ObservacionKpi`** (la ventana de agregación, ej. "enero 2026"): los 4 KPIs ya construidos (OTIF, Fill Rate, Cobertura a su manera, Lead time) parsean estas fechas con la **misma función `parsearFechaCalendarioEstricta()`**, literalmente duplicada carácter por carácter en `otif/declarar.ts`, `fillRate/declarar.ts` y `leadTime/declarar.ts`: ancla siempre a **medianoche UTC** (`Date.UTC(anio, mes-1, dia)`). Esto es correcto para esta capa porque `periodoInicio`/`periodoFin` son solo una etiqueta de "qué mes/semana se declara", nunca entran al motor para deduplicar por día — por eso la UI (page.tsx de cada KPI) siempre renderiza estas fechas con `timeZone: "UTC"` explícito (patrón repetido en OTIF, Fill Rate, Lead time, OTIF proveedor, Cobertura, `DetalleObservacionKpi.tsx`, `accionesDecisionKpiUi.ts` — 8 archivos, mismo comentario "evita que una zona de offset negativo muestre un día antes").

**Capa B — fecha de corte por fila** (`fecha` en `FilaStockout`/`FilaCobertura`): únicamente Stockout y Cobertura la necesitan, porque son los únicos 2 KPIs cuyo motor deduplica/agrupa por **día calendario real de negocio**, no solo por el período declarado. Ningún otro KPI (OTIF, Fill Rate, Lead time) tiene este problema — sus motores (`calcularRatio`/`calcularPromedio`) no agrupan por fecha en absoluto.

Cobertura ya resolvió, con tu aprobación, cómo construir esa fecha de fila a partir de un string `AAAA-MM-DD` de forma segura para **cualquier** zona horaria real: `src/domain/interpretarFilaCoberturaCsv.ts`, función `fechaCorteDesdeIso()`:

```ts
/** Ancla a MEDIODIA UTC (nunca medianoche) para que diaEnZona() recupere
 * el MISMO dia calendario que este string en cualquier zona horaria real
 * usada por este producto (America Latina, offsets UTC-3 a UTC-6 hoy) --
 * anclar a medianoche UTC desplazaria la fecha un dia hacia atras en
 * cualquier zona con offset negativo... Seguro para cualquier offset real
 * entre UTC-12 y UTC+11... si este producto opera algun dia en una zona
 * de offset UTC+12 o mayor, este anclaje debe revisarse. */
function fechaCorteDesdeIso(fechaIso: string): Date {
  return new Date(`${fechaIso}T12:00:00.000Z`);
}
```

Esto es exactamente la pieza técnica que Stockout necesita reutilizar **literalmente igual**, no reinventar: anclar cada fecha de corte pegada/manual a **mediodía UTC**, nunca medianoche. Por qué funciona: `diaEnZona()` vuelve a derivar el día calendario vía `Intl.DateTimeFormat` dado el instante + la zona; si el instante es mediodía UTC, hace falta un offset de ±12 horas o más para que el día calendario cambie — ningún huso horario real de América Latina (ni América/Bogotá, UTC-5 sin DST) se acerca a ese margen. **América/Bogotá es, por este mismo motivo, totalmente compatible** sin ningún cambio adicional: Colombia no observa horario de verano (abolido hace décadas) y su offset (UTC-5 fijo) está muy por debajo del margen de seguridad de ±12h que ya documenta el comentario de Cobertura.

> **CORRECCIÓN 2026-11-28 (segunda ronda de revisión):** el párrafo anterior resultó ser INCORRECTO para Stockout específicamente, aunque sigue siendo válido para Cobertura (que hoy solo opera en husos de América Latina). Stockout debe aceptar **cualquier** zona IANA válida (ver `src/domain/zonaHoraria.ts`), no solo las de offset entre UTC-12 y UTC+11 — y un ancla de mediodía **UTC** fijo falla para zonas de offset mayor: `Pacific/Kiritimati` (UTC+14) hace que mediodía UTC caiga en la madrugada del día SIGUIENTE allí, corriendo la fecha un día. La implementación real (`src/infra/kpis/stockout/declarar.ts`, función `resolverFechaCorteEnZona()`) ancla en cambio a **mediodía LOCAL en la zona de destino**: calcula el offset real de esa zona en ese instante vía `Intl.DateTimeFormat` (nunca una tabla de offsets fija ni aritmética manual de offsets), converge por punto fijo cuando el offset cambia entre el candidato inicial y el real (cruce de DST), y **verifica explícitamente** el resultado con `diaEnZona()` — el MISMO helper que `calcularStockout()` ya usa internamente — antes de aceptarlo. Mediodía (en vez de medianoche) se conserva como punto de partida porque evita casi cualquier hueco de transición de DST, pero la garantía real es esa verificación explícita, no la hora elegida. Probado con `America/Lima`, `America/New_York` (ambas transiciones de DST), `Pacific/Kiritimati` (UTC+14) y `Pacific/Pago_Pago` (UTC-11) — ver Sección 8.4.

---

## 4. ¿Existe ya una configuración por cadena, empresa, usuario o definición de KPI?

Respuesta directa, ya adelantada en la Sección 2: **solo por `DefinicionKpi`, de forma global (un valor por KPI, compartido por todas las cadenas y empresas de la plataforma), sin ninguna UI para verlo ni cambiarlo.** No existe nada por `Cadena`, nada por `Empresa`, nada por `Usuario`. El texto del seed sugiere "por cadena" pero el código no lo implementa así — es la discrepancia ya señalada en la Sección 2.

---

## 5. Impacto de cambios de horario de verano (DST)

`diaEnZona()` usa `Intl.DateTimeFormat` con la zona IANA pasada como parámetro — **no** hace aritmética manual de offsets. Esto significa que el motor **ya es DST-safe por construcción**: para cualquier instante dado, `Intl` resuelve el offset correcto vigente en esa fecha exacta en esa zona (usando la base de datos `tzdata`/ICU del runtime de Node), sea una fecha con DST activo, inactivo, o en transición. No hay ningún cálculo manual de "+5 horas" en ningún punto de este código que pudiera romperse en una transición — eso sería el error típico a evitar, y no está presente.

El único riesgo real, y es de infraestructura, no de código: **el runtime de Node debe tener su `tzdata`/ICU actualizado** para que zonas con reglas de DST que cambian por ley (poco frecuente pero ocurre — cambios de ley de horario de verano en algunos países) se resuelvan con la regla vigente. Esto se mitiga manteniendo Node actualizado en producción (una práctica operativa, no un cambio de código) y no es específico de Stockout — ya aplica igual a Cobertura hoy.

Caso límite documentado para que quede explícito (no observado como bug, solo como límite teórico): si la construcción de una fecha de corte usara **medianoche** en vez de mediodía UTC, y la zona de destino tuviera su transición de DST exactamente a medianoche local (prácticamente ningún país la pone ahí — la inmensa mayoría transiciona a la 1am, 2am o 3am), el ancla de mediodía UTC ya evita este caso por el margen de ±12h, así que no aplica aquí. Documentarlo de todas formas en el comentario del helper (como ya hace Cobertura) es la práctica correcta — ya está hecha, solo hay que replicarla.

**Conclusión: Stockout no tiene ningún problema de DST pendiente de resolver en el motor ni en la construcción de fechas — el mecanismo ya existente (replicado de Cobertura) es correcto para cualquier zona IANA real, DST incluido.**

> **CORRECCIÓN 2026-11-28 (segunda ronda de revisión) — detección de fechas locales inexistentes:** esta sección, en su versión original, no contemplaba un caso real distinto del DST ordinario: un cambio HISTÓRICO de línea de fecha puede eliminar un día calendario completo en una zona. Caso verificado empíricamente (no asumido) durante las pruebas: `Pacific/Apia` (Samoa) saltó del `2011-12-29` directo al `2011-12-31` al cambiar de UTC-11 a UTC+13 a fin de 2011 — el `2011-12-30` nunca existió allí. `resolverFechaCorteEnZona()` (ver corrección de la Sección 3) detecta este caso de forma genérica, sin necesitar una lista de excepciones históricas: construye el instante candidato y lo verifica con `diaEnZona()`; si el día calendario pedido simplemente no es representable en esa zona, la verificación falla y la función devuelve `null` — el caller lo trata como `DATOS_INVALIDOS`, igual que cualquier otra fila con forma inválida, nunca como un instante que en realidad representa otro día. Los días calendario adyacentes al salto (`2011-12-29`, `2011-12-31`) se resuelven con normalidad.

---

## 6. Comparación de las 5 opciones de resolución de `zonaHoraria`

| | **1. Por Cadena** | **2. Por Empresa** | **3. Dentro de `DefinicionKpi`** (statu quo) | **4. Indicada en cada carga** | **5. UTC fijo documentado** |
|---|---|---|---|---|---|
| **Ventajas** | Semánticamente correcto para una plataforma multi-país; coincide con lo que el seed ya *describe* ("zona horaria de la cadena"); una cadena = un lugar real, ajuste "una vez y listo". | Más simple que por cadena si una empresa opera en un solo país (plausible hoy); un solo punto de configuración por cliente. | **Cero trabajo nuevo** — ya implementado y en uso real por Cobertura; Stockout solo lee el mismo campo. Camino más rápido a producción. | Máxima flexibilidad; cubre el caso raro de una cadena con operación física en más de un huso horario real. | Cero configuración; determinista; trivialmente comparable entre cadenas/empresas/países. |
| **Riesgos** | Necesita UI para fijarlo (no existe hoy) o quedar en `null` con fallback — admins podrían no configurarlo y heredar un default incorrecto en silencio. | Más grueso que por cadena: si una empresa tuviera cadenas en 2 países, falla igual que la opción 3 pero sin la ventaja de "ya implementado". Sin evidencia hoy de que esto ocurra en tu cartera de clientes. | **Un único valor compartido por TODA la plataforma, para TODAS las cadenas y empresas, de un KPI que ya pediste poder usar en `America/Bogota`** — el momento en que atiendas un segundo país con Stockout/Cobertura activos simultáneamente, este valor único queda mal para uno de los dos. Hoy no es un riesgo (todo tu catálogo de clientes opera en el mismo huso), pero es una limitación real, no hipotética, dado que preguntaste explícitamente por compatibilidad con Bogotá. | Viola tu propio criterio de "minimalismo de UX" (un campo más, en cada carga, que el usuario puede equivocar); riesgo nuevo y más difícil de detectar: la MISMA cadena podría quedar con cargas de distintos meses calculadas bajo zonas distintas si el usuario se equivoca una sola vez — nada lo impide ni lo detecta hoy. | Contradice directamente la regla 7 que vos mismo cerraste el 2026-09-24 tras 3 rondas de revisión ("usar una fecha diaria según la zona horaria definida... no UTC"); para cualquier cliente en Perú/Colombia/LatAm, una lectura de stock tomada de noche local ya es "mañana" en UTC — esto produciría errores sistemáticos y silenciosos en el caso de uso más común, no un caso de borde. |
| **Necesidad de migración** | Aditiva, mínima: 1 columna `zonaHoraria String?` nullable en `Cadena`. Sin backfill obligatorio (fallback a opción 3 si es `null`). | Aditiva, mínima: 1 columna nullable en `Empresa`. Mismo perfil que la opción 1. | **Ninguna** — el campo ya existe y ya se usa. | Ninguna migración de esquema (viaja en el payload de la carga), pero si se quiere auditar después, conviene guardarla por observación (ver Sección 2, `ObservacionKpi` no tiene ese campo hoy). | Ninguna. |
| **Impacto en datos históricos** | Ninguno hoy (Stockout no persiste nada todavía). A futuro: si se cambia la zona de una cadena después de tener observaciones, las antiguas quedan correctas SOLO si se guarda qué zona se usó en cada observación (ver recomendación, Sección 7). | Igual que la opción 1. | Ninguno hoy. A futuro, cambiar el valor global afecta retroactivamente la interpretación de TODAS las observaciones ya persistidas de TODAS las cadenas, sin distinción — el riesgo de auditoría más alto de las 5 opciones si algún día cambia. | Cada observación es autocontenida (trae su propia zona), pero comparar períodos de la MISMA cadena entre sí puede volverse "manzanas con naranjas" si el usuario varió la zona sin darse cuenta — el peor caso para coherencia histórica. | Ninguno (consistente por construcción), pero "consistente" no es lo mismo que "correcto" — sería consistentemente incorrecto para cualquier zona con offset negativo. |
| **Experiencia de usuario** | Configurar una vez por cadena (al crearla o después); invisible en el día a día de declarar Stockout. Requiere construir esa UI (no existe hoy). | Configurar una vez por empresa; aún más invisible en el día a día, pero menos preciso si la empresa no es homogénea. | Totalmente invisible hoy (ni siquiera hay dónde verlo) — ningún esfuerzo de UX, pero tampoco ningún control del usuario. | Un campo más, cada vez que se declara — fricción directa y repetida, el peor de los 5 en minimalismo de UX. | Invisible, cero fricción — pero el resultado mostrado sería silenciosamente incorrecto para tu mercado principal. |

---

## 7. Recomendación

**No se recomienda ninguna opción "pura" de la lista — se recomienda una combinación de la 3 y la 1, con la 2 disponible como ampliación futura si hiciera falta, y se descartan explícitamente la 4 y la 5 para Stockout.**

**Para este corte concreto (desbloquear Stockout ya, con el menor trabajo nuevo posible):**

- **Resolver `zonaHoraria` leyendo `cadena.zonaHoraria ?? definicionKpi.zonaHoraria`** — es decir, agregar YA la columna `zonaHoraria String?` (nullable) a `Cadena` (una migración aditiva mínima, sin backfill: toda cadena existente queda en `null` y hereda el default global sin que nadie note ningún cambio), pero **sin construir todavía ninguna UI para editarla** — se deja como lo que ya es `DefinicionKpi.zonaHoraria` hoy: un campo configurable por ops/seed si algún día hace falta, nunca obligatorio para el usuario. Esto cuesta literalmente una línea de `??` más en el código de resolución, comparado con leer solo `definicionKpi.zonaHoraria` — el costo adicional de blindarse contra el riesgo de la opción 3 es casi cero, y evita quedar atado a un único valor global de plataforma justo cuando preguntaste por compatibilidad con un segundo país.
- Esto **no** contradice "reutilizar el patrón ya construido" — Cobertura seguiría leyendo únicamente `definicionKpi.zonaHoraria` (no se le toca nada); Stockout agrega un nivel de fallback más, sin quitarle nada a nadie.
- **Rechazar la opción 2** (por Empresa) como mecanismo primario: no hay hoy ninguna evidencia de una empresa con cadenas en distintos países, y agregar un tercer nivel de fallback (`cadena ?? empresa ?? definicionKpi`) sin un caso real que lo justifique sería complejidad anticipada, no resuelta. Queda documentada como ampliación trivial si alguna vez aparece ese caso (un `??` más en la misma cadena de resolución).
- **Rechazar la opción 4** (por carga): viola tu propio criterio de minimalismo de UX y abre una clase de inconsistencia silenciosa entre cargas de la misma cadena que ningún otro mecanismo detecta.
- **Rechazar la opción 5** (UTC fijo) para Stockout específicamente: revertiría, en la práctica, la regla 7 que vos mismo cerraste tras 3 rondas de revisión, y produciría resultados sistemáticamente incorrectos para tu mercado actual (cualquier lectura de stock nocturna en Perú u otro país de offset negativo).

**Complemento recomendado para integridad de auditoría (aplica también a Lead time/OTIF/Fill Rate si algún día lo necesitan, pero es más urgente para Stockout por ser zone-sensitive):** agregar una columna nullable `zonaHorariaReferencia String?` a `ObservacionKpi` (migración aditiva, sin backfill — las filas existentes de OTIF/Fill Rate/Lead time no la necesitan y quedan en `null`), que Stockout rellene siempre con la zona efectivamente usada al confirmar (el resultado de `cadena.zonaHoraria ?? definicionKpi.zonaHoraria`, nunca recalculada después). Esto replica exactamente el campo que `ObservacionCobertura.zonaHorariaReferencia` ya tiene, por la misma razón que su propio comentario documenta: *"se guarda para poder auditar/recalcular, nunca se asume despues"*. Sin este campo, si alguna vez cambiás la zona de una cadena (o el default global), no hay forma de saber qué zona produjo una observación histórica de Stockout ya persistida.

> **CORRECCIÓN 2026-11-28 (segunda ronda de revisión) — precedencia exacta de "zona histórica inmutable":** el párrafo anterior ("nunca recalculada después") es correcto en su intención pero quedó incompleto sobre CÓMO se cumple eso en cada confirmación — una primera entrega de la implementación lo interpretó, por error, como "recalcular con la configuración vigente en cada reconfirmación, igual que valor/numerador" (porque RF-K2 de idempotencia sí exige recalcular esos tres campos en cada reconfirmación). Alex corrigió ese criterio explícitamente: `zonaHorariaReferencia` NO es un resultado de cálculo, es la zona CON LA QUE se calculó, y debe conservarse para siempre una vez que una observación la tiene. La precedencia REAL implementada, en orden, es:
>
> ```
> observación existente.zonaHorariaReferencia
> ?? cadena.zonaHoraria
> ?? definicionKpi.zonaHoraria
> ```
>
> Es decir: antes de resolver `cadena.zonaHoraria ?? definicionKpi.zonaHoraria`, se busca primero si YA existe una `ObservacionKpi` para la clave única exacta de la petición (`cadenaId + definicionKpiId + periodoInicio + periodoFin + fuente`) y, si esa fila ya tiene `zonaHorariaReferencia`, esa zona se reutiliza tal cual — tanto al previsualizar como al reconfirmar, sin volver a consultar `Cadena`/`DefinicionKpi` para decidir la zona. Solo una observación NUEVA (sin fila existente para esa clave), o una fila HEREDADA cuya `zonaHorariaReferencia` sea todavía `null`, resuelve desde la configuración vigente — y esa resolución queda fijada para siempre a partir de esa primera confirmación. Implementado en `resolverContextoStockout()` (`src/infra/kpis/stockout/persistir.ts`), probado en `persistir.test.ts` (crear con una zona, cambiar la cadena de zona, reconfirmar la misma observación conserva la zona original; una observación nueva sí usa la configuración vigente).

**Dos migraciones aditivas en total, ninguna requiere backfill, ninguna rompe nada existente — pendientes de tu autorización explícita, no incluidas en este diseño hasta entonces** (mismo criterio que ya aplicaste en la auditoría del 2026-11-06 para el campo `proveedorAlias` de OTIF proveedor).

---

## 8. Diseño del pipeline completo de Stockout

### 8.1 Diferencia deliberada del patrón manual/pegado de OTIF/Fill Rate/Lead time — y por qué

OTIF y Fill Rate (ambos KPIs de razón, como Stockout) resuelven su modo "manual" aceptando directamente un par `{numerador, denominador}` ya agregado por el usuario, sin pasar por el motor fila a fila. **Esto no es trasladable a Stockout sin perder exactamente la granularidad que el motor ya construyó y probó** (colapso de duplicados, exclusión de conflictos, anomalía de stock negativo, exclusión de inactivos/faltantes) — un usuario no "sabe" naturalmente un numerador/denominador de Stockout de la misma forma que sabe "until entregas a tiempo sobre total de pedidos"; Stockout es inherentemente una observación por SKU+ubicación+día, no un agregado que alguien ya trae calculado.

**Diseño propuesto: el modo "manual" de Stockout es una fila única** (SKU, ubicación, fecha de corte, stock disponible, activo opcional) que se pasa, igual que el modo "pegado" (N filas), al **mismo** `calcularStockout()` — nunca dos caminos de cálculo distintos. Esto degenera correctamente: una sola fila no puede tener conflicto de duplicado consigo misma, y toda la lógica de exclusión/anomalía se ejercita igual con 1 o con 500 filas. Es una desviación deliberada del patrón numerador/denominador de OTIF/Fill Rate, justificada por la forma de dato que el propio motor ya exige — se documenta explícitamente en el código, igual que se hizo con la desviación de Lead time (sin campos de ratio editables a mano).

### 8.2 Inventario de archivos previstos

**Nuevos — dominio y motor (sin tocar `src/engine/kpis/stockout.ts`, ya completo):**

| Archivo | Rol |
|---|---|
| `src/domain/limitesDeclaracionStockout.ts` | Límites explícitos (máx. filas pegado, máx. tamaño de body) — mismo patrón que `limitesDeclaracionLeadTime.ts`/`limitesDeclaracionOtif.ts`. |
| `src/infra/kpis/stockout/declarar.ts` | Validación/cálculo puro. Exporta `EntradaDeclaracionStockout` (manual = 1 fila; pegado = N filas), `parsearFechaCalendarioEstricta()` (reutilizado para `periodoInicio`/`periodoFin`, Capa A), `construirFechaDeCorte(fechaIso: string): Date` (ancla a **mediodía UTC**, réplica literal de `fechaCorteDesdeIso()` de Cobertura — ver Sección 3), `previsualizarObservacionStockout()` que resuelve `zonaHoraria = cadena.zonaHoraria ?? definicionKpi.zonaHoraria` y llama a `calcularStockout(filas, zonaHoraria)` sin modificar el motor. |
| `src/infra/kpis/stockout/persistir.ts` | `confirmarObservacionStockout()` — revalida, resuelve cadena + `DefinicionKpi` (codigo `STOCKOUT`, estado `PUBLICADA`), guarda `zonaHorariaReferencia` efectivamente usada (si se autoriza la migración de la Sección 7), upsert idempotente igual patrón que Lead time. |
| `src/infra/kpis/stockout/__tests__/declarar.test.ts` | Pruebas unitarias (sin DB) — ver 8.4. |

**Nuevos — API (mismo patrón exacto que Lead time, sin inventar ningún endpoint nuevo tipo):**

| Archivo | Rol |
|---|---|
| `src/app/api/kpis/stockout/observaciones/route.ts` | GET listado, `requireSession()`. |
| `src/app/api/kpis/stockout/observaciones/previsualizar/route.ts` | POST, `requireAdmin()`. |
| `src/app/api/kpis/stockout/observaciones/confirmar/route.ts` | POST, `requireAdmin()`. |

**Nuevos — UI (mismo patrón que Lead time: wizard + página + wrapper de detalle reutilizado):**

| Archivo | Rol |
|---|---|
| `src/app/dashboard/kpis/stockout/DeclaracionStockoutWizard.tsx` | Asistente: paso manual (1 fila: SKU, ubicación, fecha de corte, stock disponible, checkbox "activo") / paso pegado (textarea, mismas columnas, N filas); previsualización con columna de advertencias (duplicado colapsado / conflicto excluido / anomalía de stock negativo — las 3, ya calculadas por el motor, solo se muestran); confirmación no bloqueante. |
| `src/app/dashboard/kpis/stockout/page.tsx` | Página `/dashboard/kpis/stockout` — formulario + historial (mismo patrón `formatearFecha` con `timeZone: "UTC"` para `periodoInicio`/`periodoFin`, Capa A). |
| `src/app/dashboard/kpis/stockout/observaciones/[id]/page.tsx` | Wrapper de detalle, 6 líneas, reutiliza `DetalleObservacionKpi` — idéntico al de Lead time. |

**Modificados (mismo patrón que la activación de Lead time):**

| Archivo | Cambio |
|---|---|
| `src/infra/kpis/catalogoPipelineKpi.ts` | `STOCKOUT`: las 4 capacidades de `null` a `"OBSERVACION_KPI"`. |
| `src/app/dashboard/kpis/_compartido/DetalleObservacionKpi.tsx` | `CodigoHabilitado` ensanchado a incluir `"STOCKOUT"`; `RUTA_HISTORIAL.STOCKOUT = "/dashboard/kpis/stockout"`. |
| `src/infra/kpis/__tests__/catalogoPipelineKpi.test.ts` | Prueba STOCKOUT habilitado; "cinco KPIs pendientes" → "cuatro" (quedarían `VARIABILIDAD_LEAD_TIME`, `OTIF_PROVEEDOR`... — recalcular la lista exacta al momento de construir, hoy sería: `VARIABILIDAD_LEAD_TIME`, `TIEMPO_DETECCION`, `TIEMPO_DECISION`, `TIEMPO_RECUPERACION`, ya que `OTIF_PROVEEDOR` está activo desde el PR de Incremento 5). |
| `src/infra/kpis/__tests__/estadoVisualizacion.test.ts` | Mismo ajuste en los 3 `describe` (detalle/histórico/acciones habilitados). |
| `prisma/schema.prisma` | **Solo si se autorizan las 2 migraciones de la Sección 7**: `Cadena.zonaHoraria String?` + `ObservacionKpi.zonaHorariaReferencia String?`. |
| `prisma/seedDefinicionesKpi.ts` | Ajustar el texto de `descripcion`/`reglasExclusion` de STOCKOUT para que diga "zona horaria de la cadena (o, si no está definida, la de la definición del KPI)" — corrige la discrepancia documental de la Sección 2, sin tocar el texto de Cobertura (fuera de alcance de este diseño). |

Inventario total estimado: **11 archivos nuevos + 4-6 modificados** (2 de ellos condicionados a tu autorización de migración), en línea con el tamaño real de Lead time (16 archivos) — Stockout es ligeramente más grande por los 2 archivos de migración potenciales y el manejo de fechas de fila.

### 8.3 Reutilización confirmada (persistencia, histórico, detalle, análisis, acciones)

Idéntica a Lead time, **sin ningún componente genérico nuevo**: al activar las 4 capacidades en `catalogoPipelineKpi.ts`, Stockout hereda automáticamente:
- **Persistencia**: `ObservacionKpi` genérica (mismo `@@unique([cadenaId, definicionKpiId, periodoInicio, periodoFin, fuente])`).
- **Detalle**: `DetalleObservacionKpi.tsx` genérico, sin cambios de lógica (solo ensanchar el tipo).
- **Histórico**: `cargarHistoricoObservacionesKpi()` genérico, sin ruta propia.
- **Acciones**: `AccionesDecisionKpi` genérico, montado sin condición de código.

Las 4 quedan genuinamente navegables por el mismo camino de clics que Lead time (historial → detalle → histórico/acciones visibles ahí mismo) — verificable con el mismo criterio ya aplicado (prueba de `href` exacto + existencia del wrapper en esa ruta).

### 8.4 Pruebas previstas

**Motor** (`stockout.ts`): ya completo, 13 casos, sin cambios.

**`declarar.ts`** (nuevo, sin DB), como mínimo:
- Manual: fila válida; stock negativo (anomalía, no excluida); stock faltante/no numérico (excluida); producto inactivo (excluido); fecha inválida (`DATOS_INVALIDOS`).
- Pegado: sin duplicados; duplicado exacto colapsado; duplicado en conflicto excluido (ambas filas señaladas, ninguna "ganadora"); misma SKU/ubicación en días distintos (no duplicado); distinta ubicación mismo día (no duplicado); la hora del día se ignora dentro del mismo día de corte.
- **Zona horaria**: `cadena.zonaHoraria` definida → se usa esa, no la de `DefinicionKpi`; `cadena.zonaHoraria` nula → cae al default de `DefinicionKpi`; prueba explícita con `America/Bogota` confirmando que una fecha de corte "2026-01-01" pegada se interpreta como `2026-01-01` en Bogotá (réplica del caso ya probado en el motor para Lima, con otra zona, confirmando portabilidad real a un segundo país).
- **CORRECCIÓN 2026-11-28 — zonas extremas y fecha no representable** (ver Secciones 3 y 5): `resolverFechaCorteEnZona()` probado con round-trip vía `diaEnZona()` en `America/Lima`, `America/New_York` (alrededor de ambas transiciones de DST, 2026-03-07/08/09 y 2026-10-31/11-01/02), `Pacific/Kiritimati` (UTC+14, el offset positivo más extremo que existe), `Pacific/Pago_Pago` (UTC-11) y `UTC`; fecha de calendario inexistente (`2026-02-30`) rechazada; fecha no representable por salto histórico de línea de fecha (`Pacific/Apia`, `2011-12-30`) rechazada, con los días adyacentes aceptados con normalidad. Prueba de integración adicional (no solo el resolutor aislado) ejercitando el pipeline completo (`previsualizarObservacionStockout`) con `Pacific/Kiritimati`/`Pacific/Pago_Pago`/fecha no representable.
- **CORRECCIÓN 2026-11-28 — zona histórica inmutable** (ver Sección 7): crear una observación con una zona, cambiar la cadena a otra zona después, y confirmar que previsualizar/reconfirmar la MISMA observación conservan la zona original (nunca la nueva); una observación nueva sí usa la configuración vigente; una fila heredada con `zonaHorariaReferencia: null` adopta la zona vigente en su primera confirmación.
- Confirmación no bloqueante: la advertencia de duplicado/conflicto/anomalía nunca bloquea `confirmar`, y el payload de `confirmar` es idéntico al de `previsualizar` (mismo patrón ya usado en Lead time).
- Sin filas interpretables → `TABLA_VACIA_O_SIN_FILAS_INTERPRETABLES`; demasiadas filas → `DEMASIADAS_FILAS`.

**`persistir.ts`** (con mocks de Prisma, mismo patrón que Lead time): aislamiento de tenant, upsert idempotente, `zonaHorariaReferencia` persistida igual a la efectivamente resuelta (si se autoriza esa migración).

**UI/rutas** (mismo patrón que Lead time): render de la página; manual válido/inválido; pegado con tabla de advertencias visibles (duplicado/conflicto/anomalía, las 3 distinguibles); confirmación no bloqueante; histórico vacío y con filas; enlace al detalle sin 404 (mismo criterio estructural ya usado: href exacto + existencia del archivo wrapper); aislamiento/autorización.

**Catálogo**: Stockout habilitado; los KPIs restantes sin capacidades siguen sin ellas (prueba exhaustiva del catálogo completo, mismo patrón ya usado en Lead time).

### 8.5 Criterios de aceptación

1. `calcularStockout()` no se modifica — cero cambios en `src/engine/kpis/stockout.ts` ni en sus 13 pruebas existentes.
2. La zona horaria se resuelve como `cadena.zonaHoraria ?? definicionKpi.zonaHoraria` (si se autoriza la migración de `Cadena`) o, como alternativa mínima sin migración, directamente `definicionKpi.zonaHoraria` (statu quo, opción 3 pura) — a decidir explícitamente antes de codear, ver Sección 7.
3. Una fecha de corte "AAAA-MM-DD" (manual o pegada) se interpreta como el mismo día calendario en **cualquier zona horaria IANA aceptada** (no solo América Latina — CORREGIDO 2026-11-28, ver Secciones 3/5/8.4: incluye offsets extremos como `Pacific/Kiritimati` UTC+14 y `Pacific/Pago_Pago` UTC-11), anclando a mediodía LOCAL en la zona de destino y verificando el resultado con `diaEnZona()`, nunca con un ancla UTC fijo ni aritmética manual de offsets; una fecha de calendario no representable en la zona (inexistente, o eliminada por un cambio histórico de línea de fecha) se rechaza explícitamente (`DATOS_INVALIDOS`) en vez de resolverse en silencio a otro día.
3bis. Una observación ya existente (identificada por su clave única de upsert) conserva para siempre la zona horaria con la que se calculó originalmente (`zonaHorariaReferencia`) — un cambio posterior en `Cadena.zonaHoraria`/`DefinicionKpi.zonaHoraria` nunca recalcula, con carácter retroactivo, el día calendario ya usado para una observación persistida (CORREGIDO 2026-11-28, ver Sección 7 para la fórmula de precedencia exacta).
4. El modo manual es una fila única con los mismos 5 campos del motor (`sku`, `ubicacion`, `fecha`, `stockDisponible`, `activo` opcional) — nunca un numerador/denominador sintético.
5. Ninguna fila se filtra, fusiona o elimina silenciosamente — duplicados exactos se colapsan (señalado), conflictos se excluyen (señalado, ambas filas), nunca una "ganadora" elegida en silencio — igual que ya exige el motor.
6. La anomalía de stock negativo se muestra siempre, nunca bloquea la confirmación.
7. Las 4 capacidades del catálogo (persistencia/detalle/histórico/acciones) quedan genuinamente navegables por clic, sin ningún 404, reutilizando los componentes genéricos ya existentes — cero código nuevo de detalle/histórico/acciones.
8. Ningún cambio en `prisma/schema.prisma` se aplica sin tu autorización explícita y por separado de este diseño — las 2 migraciones propuestas (Sección 7) quedan pendientes de esa autorización, no incluidas por defecto.
9. `git diff --check` limpio, ESLint limpio, pruebas focalizadas 100% verde en copia aislada (mismo protocolo de validación ya usado en Lead time) antes de cualquier staging/commit.

---

## 9. Alcance explícitamente no cubierto en este documento

- No se decidió todavía si construir la migración de `Cadena.zonaHoraria`/`ObservacionKpi.zonaHorariaReferencia` ahora o diferirla — queda a tu aprobación (Sección 7).
- No se tocó ningún archivo, no se creó rama, no se corrió Prisma/Neon/migraciones/seeds/integraciones/carga/despliegues.
- No se diseñó una UI para editar `Cadena.zonaHoraria` ni `DefinicionKpi.zonaHoraria` (quedan como campo de ops/seed, igual que hoy) — fuera del alcance pedido ("captura manual y pegada", no "panel de configuración regional").
- No se resolvieron las otras preguntas de diseño pendientes de la auditoría del 2026-11-06 (Tiempo de detección/decisión/recuperación, Variabilidad de lead time) — quedan igual de pendientes, este documento es exclusivamente sobre Stockout.

Este diseño queda a tu disposición para aprobación. Nada se construyó todavía.
