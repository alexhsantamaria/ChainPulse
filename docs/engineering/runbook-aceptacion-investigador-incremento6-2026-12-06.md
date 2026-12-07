# Runbook de aceptación operativa — INVESTIGADOR (Incremento 6)

PR10, Incremento 6 (Investigación). Rama `codex/incremento6-10-aceptacion-investigador`, base `origin/main@0baaf0b65045ed7b6d901a738512e480193ed19b`.

Este runbook ejercita de punta a punta el flujo del rol `INVESTIGADOR` (PR1–PR9) contra un **entorno de prueba** (nunca producción), usando datos pensados para ser **exclusivamente ficticios**. No se ejecuta nada de esto contra Neon/R2/Vercel reales desde esta PR — queda documentado para que Alex (o quien tenga las credenciales de ese entorno) lo corra manualmente cuando autorice tocar ese entorno de prueba.

**Precondicion de aislamiento, obligatoria desde la ronda de correccion del 2026-12-07 (ver bloqueo P1 "el dataset no esta realmente aislado"):** el destino usado para los pasos 4 y 10 debe ser una base/branch de Neon **desechable y exclusiva de esta aceptacion** -- nunca un entorno compartido con datos reales o de otras pruebas. `scripts/investigacion/dataset-sintetico-aceptacion.ts --procesar` verifica, antes de invocar el job real de construccion, que no exista ningun `HallazgoExpres` elegible ajeno al fixture en ese destino exacto (falla cerrado si existe uno solo) -- pero ese chequeo es una PRECONDICION, no una garantia transaccional/atomica: la exclusividad real del destino sigue siendo responsabilidad de quien ejecuta el runbook. Mientras esa exclusividad y la limpieza integral del paso 14 no se hayan verificado en una corrida real contra Neon, este runbook describe un diseño que falla cerrado, **no** una garantia ya demostrada de "exclusivamente datos ficticios" ni de "limpieza completada" -- ambas frases se evitan deliberadamente en el resto de este documento por esa razon.

**Precision importante sobre "limpieza integral" (tercera ronda de correccion, 2026-12-07):** incluso cuando el paso 14 completa sin desviaciones, "integral" significa que ningun artefacto queda **activo/consultable/facturable** -- nunca que no quede ningun registro. `DatasetVersion`, sus `DatasetContribution`, y las `SolicitudExportacionInvestigador` que `--limpiar` invalida quedan **deliberadamente** como filas de auditoria append-only (`RETIRADO`/`CANCELADA`) -- el schema ni siquiera permite borrarlas (`onDelete: Restrict` en `SolicitudExportacionInvestigador.datasetVersionId`). La frase "cero artefactos" **solo** es cierta despues de destruir por completo la base/branch desechable de esta aceptacion -- nunca como resultado de `--limpiar`, por mas corridas que se le den. Ver el detalle completo en el paso 14.

Cada paso indica, cuando aplica, el **origen real del comportamiento** (archivo/función) para que una desviación observada durante la aceptación sea fácil de ubicar en el código.

---

## 1. Variables requeridas

Ninguna de estas variables se imprime nunca en los scripts que las consumen (ver sus propias cabeceras). Se listan aquí solo los **nombres**, nunca valores — cada valor real se confirma a mano, en el entorno de terminal de la persona que ejecuta el runbook, nunca en un archivo que termine commiteado.

**Ya configuradas por la aplicación (infraestructura compartida, no nuevas de este PR):**

| Variable | Para qué se usa en este runbook |
|---|---|
| `AUTH_PLATAFORMA_SECRET` | Firma de sesión de plataforma (login/MFA, pasos 3, 12). |
| `PLATAFORMA_ORIGENES_PERMITIDOS` | Origen/Host permitido para toda escritura de plataforma (`validarSolicitudEscrituraPlataforma` — pasos 6, 9). |
| `INVESTIGACION_ORG_HMAC_SECRET` | Hash irreversible de `orgAnonimaId` (`orgAnonimaId.ts`) — necesario para que "Procesamiento del job" (paso 10, y la publicación del dataset en el paso 4) pueda calcular organizaciones únicas. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | Subida/descarga del objeto de exportación (pasos 10–11). **Nunca** `R2_ENCRYPTION_KEY_ACTIVA`/`R2_ENCRYPTION_KEYS_ANTERIORES` — esas son exclusivas del flujo cifrado de Incremento 4, fuera de alcance aquí (ver "Límites" de PR10). |
| `DATABASE_URL` | Conexión normal de la aplicación (`chainpulse_app`) para correr la app/los endpoints durante el runbook. |

**Específicas de `scripts/rf19/aprovisionar-usuario-plataforma.ts` (paso 2):**

`APROVISIONAR_EMAIL`, `APROVISIONAR_ROL`, `APROVISIONAR_ROL_CONFIRMACION`, `APROVISIONAR_PASSWORD_TEMPORAL`, `DATABASE_URL_PLATAFORMA_ADMIN` (credencial `neondb_owner` — nunca `chainpulse_app`), `ENTORNO_PRUEBA_CONFIRMADO`, `AUTORIZO_RF19_APROVISIONAR_USUARIO_PLATAFORMA`.

**Específicas de `scripts/investigacion/dataset-sintetico-aceptacion.ts` (pasos 4, 10, 13–14):**

`DATASET_SINTETICO_DATABASE_URL` (credencial `chainpulse_app` — nunca la admin), `DATASET_SINTETICO_CANTIDAD_ORGANIZACIONES` (opcional, entero ≥ 20, default 25), `DATASET_SINTETICO_ARCHIVO_ESTADO` (opcional — ruta del archivo de estado local que hace idempotente la reutilización de la `DatasetVersion` del fixture entre corridas; nunca se commitea), `ENTORNO_PRUEBA_CONFIRMADO`, y **tres** variables de autorización distintas entre sí (autorizar una nunca autoriza, de paso, otra):

**Archivo de estado local — rediseñado en la ronda de corrección del 2026-12-07 (bloqueo P1 "el archivo de estado no está ligado al destino"):** ya no basta con `huellaOrigen`/`datasetVersionId`. Ahora guarda también una identidad **no secreta** del destino exacto (`host:puerto/base?schema=esquema`, la misma representación que `ENTORNO_PRUEBA_CONFIRMADO` — nunca una credencial), y la escritura es **atómica** (archivo temporal + `rename()` — nunca queda un archivo a medio escribir). Cada modo valida esa identidad antes de usar el estado: un archivo de **otro destino**, **corrupto**, **ausente**, o cuya escritura haya fallado se trata siempre como "nada utilizable para este destino" — nunca se reutiliza por error contra la base/branch equivocada. En particular, `--limpiar` **nunca** borra la fuente sintética ni anuncia una limpieza integral si existen filas de fixture pero el estado no es utilizable para el destino exacto (ver paso 14) — aborta explícitamente para que se investigue a mano.

- `AUTORIZO_INCREMENTO6_DATASET_SINTETICO_ACEPTACION` (modo preparar, sin flags de modo — paso 4).
- `AUTORIZO_INCREMENTO6_PROCESAMIENTO_DATASET_SINTETICO` (modo `--procesar` — paso 4/10, **nueva** desde la ronda de corrección del 2026-12-07: invoca el job real de construcción, así que requiere su propia autorización, distinta de "preparar").
- `AUTORIZO_INCREMENTO6_LIMPIEZA_DATASET_SINTETICO` (modo `--limpiar` — paso 14: ahora también retira la `DatasetVersion` e invalida/purga sus exportaciones, ver ese paso).

`ENTORNO_PRUEBA_CONFIRMADO` es la **misma disciplina** en los dos scripts: antes de correr cualquiera de los dos con `--ejecutar`, confirmar a mano el destino exacto (`host:puerto/base?schema=esquema`) que el propio script imprime al arrancar (`resumenUrl`/`destinoConfirmado`, `src/infra/pruebaRevocacion/destinoPrueba.ts`) y recién entonces fijar la variable con ese valor exacto.

---

## 2. Aprovisionamiento del INVESTIGADOR

Usar `scripts/rf19/aprovisionar-usuario-plataforma.ts` (PR10 lo amplió para aceptar `APROVISIONAR_ROL=INVESTIGADOR`, además de `CURADOR_METODOLOGICO`/`ADMINISTRADOR_PLATAFORMA`, sin tocar ninguno de los dos roles existentes).

```
APROVISIONAR_EMAIL=investigador-aceptacion@example.com \
  APROVISIONAR_ROL=INVESTIGADOR APROVISIONAR_ROL_CONFIRMACION=INVESTIGADOR \
  APROVISIONAR_PASSWORD_TEMPORAL=<temporal, nunca pegada en texto compartido> \
  DATABASE_URL_PLATAFORMA_ADMIN=<credencial neondb_owner del entorno de prueba> \
  ENTORNO_PRUEBA_CONFIRMADO=<destino exacto confirmado a mano> \
  AUTORIZO_RF19_APROVISIONAR_USUARIO_PLATAFORMA=si \
  npx tsx scripts/rf19/aprovisionar-usuario-plataforma.ts --ejecutar
```

Correr primero **sin** `--ejecutar` (modo diagnóstico) para confirmar rol de conexión + unicidad del email antes de insertar nada. El script nunca imprime la contraseña temporal; transmitirla a quien vaya a hacer login por un canal separado y seguro.

---

## 3. Primer login y enrolamiento MFA

La cuenta se crea con `mfaHabilitado=false` (igual que los otros dos roles) — el investigador enrola MFA en su **primer login real** (`src/app/api/plataforma/mfa/enrolar`), nunca un secreto TOTP generado por el script de aprovisionamiento.

1. Login con el email + contraseña temporal recibidos por el canal seguro.
2. La app exige completar el enrolamiento MFA antes de continuar (mismo flujo ya probado para `CURADOR_METODOLOGICO`/`ADMINISTRADOR_PLATAFORMA` — PR9 no introdujo ningún camino nuevo de login, solo el destino posterior).
3. Confirmar que, tras login + MFA, `/plataforma` redirige a `/plataforma/investigador/datasets` (corrección de PR9 a `src/app/plataforma/page.tsx`: antes de PR9 **cualquier** sesión válida caía siempre en `/plataforma/rf20/cuestionarios`, sin mirar el rol).

---

## 4. Preparación del dataset sintético

Usar `scripts/investigacion/dataset-sintetico-aceptacion.ts` (PR10; rediseñado en la ronda de corrección del 2026-12-07 — ver bloqueos P1 en la cabecera de este documento y del propio script). Dos sub-pasos, cada uno su propio modo del script: **sembrar la fuente** (`--ejecutar`, modo preparar, por defecto) y **procesarla/publicarla** (`--procesar --ejecutar`, que invoca el job real, reutilizado tal cual, nunca una copia ni un atajo).

**Precondición, antes de correr nada de este paso:** el destino (`DATASET_SINTETICO_DATABASE_URL`) debe ser una base/branch de Neon desechable y exclusiva de esta aceptación (ver advertencia al inicio de este documento). El modo `--procesar` verifica esto automáticamente como precondición de ejecución (falla cerrado si detecta una sola fuente ajena elegible), pero esa verificación no sustituye la exclusividad real del entorno.

```
DATASET_SINTETICO_DATABASE_URL=<credencial chainpulse_app del entorno de prueba DESECHABLE Y EXCLUSIVO> \
  ENTORNO_PRUEBA_CONFIRMADO=<destino exacto confirmado a mano> \
  AUTORIZO_INCREMENTO6_DATASET_SINTETICO_ACEPTACION=si \
  npx tsx scripts/investigacion/dataset-sintetico-aceptacion.ts --ejecutar
```

Esto crea (si no existen ya ≥ 20 — es idempotente: no duplica si se vuelve a correr) 25 organizaciones ficticias (`EvaluacionExpresV2` + `ConsentimientoExpres` vigente + `HallazgoExpres`, todas con `huellaOrigen="incremento6-aceptacion-investigador:fixture-sintetico:v1"`, todas en la misma celda `sector+dimension` para garantizar k-anonimato por diseño — ver cabecera del script), reutilizando de solo lectura la `CuestionarioVersion` `PUBLICADA` de `evaluacion-expres-v2` que ya exista en ese entorno (el script nunca crea una). Termina reutilizando (si ya existe una de una corrida anterior no retirada) o creando una `DatasetVersion` nueva en estado `BORRADOR`, cuyo `id`/`numero` registra en el archivo de estado local (`DATASET_SINTETICO_ARCHIVO_ESTADO`) para que las corridas siguientes (incluido `--procesar`/`--limpiar`) la identifiquen sin ambigüedad y sin crear una segunda.

El script **nunca publica** el dataset él mismo (ver su cabecera: "no publicar insertando arbitrariamente una fila final"). Para completar la preparación, correr el **modo `--procesar`** del mismo script — invoca, tras pasar su chequeo de aislamiento, la misma función que usa `construccionDatasetJob.ts` en producción (`construirODecidirPublicacion`, reutilizada sin modificar):

```
# Primero en modo diagnostico -- confirma el conteo de fuentes ajenas sin procesar nada:
DATASET_SINTETICO_DATABASE_URL=<mismo destino> ENTORNO_PRUEBA_CONFIRMADO=<mismo destino exacto> \
  npx tsx scripts/investigacion/dataset-sintetico-aceptacion.ts --procesar

# Si el chequeo de aislamiento reporta 0 fuentes ajenas, recien entonces:
DATASET_SINTETICO_DATABASE_URL=<mismo destino> ENTORNO_PRUEBA_CONFIRMADO=<mismo destino exacto> \
  AUTORIZO_INCREMENTO6_PROCESAMIENTO_DATASET_SINTETICO=si \
  npx tsx scripts/investigacion/dataset-sintetico-aceptacion.ts --procesar --ejecutar
```

Si el chequeo de aislamiento reporta una o más fuentes ajenas, el script se niega a invocar `construirODecidirPublicacion()` y aborta con `FUENTES_AJENAS_ELEGIBLES_PRESENTES` — eso significa que el destino usado **no es exclusivo** del fixture; detener el runbook y corregir el destino antes de continuar, nunca forzar el procesamiento.

Confirmar en la salida `{ ok: true, resultado: { ok: true, completo: true, publicado: true } }`. Si `publicado: false`, revisar `manifiesto.evaluacion.detalle` de esa `DatasetVersion` (motivo `BAJO_UMBRAL_K_ANONIMATO` en alguna celda) — con la combinación fija que siembra el script esto no debería ocurrir; un `false` aquí es una desviación real a reportar, no un resultado esperado del runbook.

**Nuevo en la ronda de corrección del 2026-12-07 (bloqueo P1 "el conteo no demuestra pertenencia"):** justo en ese momento exacto — aislamiento ya verificado, publicación ya exitosa — el script persiste en el archivo de estado un **"conjunto esperado"**: el `totalContribuciones` y el conteo de `HallazgoExpres` del fixture tal como están en ese instante. Este snapshot es lo que el paso 14 exige que coincida, exacto, antes de retirar/limpiar nada (ver ese paso) — nunca una comparación de dos conteos tomados al mismo tiempo entre sí, que un conjunto mezclado podría igualar por coincidencia.

**Importante (bloqueo único de la quinta ronda de corrección, 2026-12-07) — qué significa que este snapshot NO se haya guardado:** si `--procesar` nunca llegó a completar y publicar con éxito, el archivo de estado queda **sin** este snapshot. Eso **no** demuestra por sí solo que la `DatasetVersion` siga `BORRADOR` y vacía — `construirODecidirPublicacion()` puede haber persistido contribuciones/checkpoint antes de terminar incompleta, o haber completado sin publicar (también con contribuciones ya persistidas), o incluso haber publicado con éxito y fallado recién después, al guardar este mismo snapshot. El paso 14 (punto 2) consulta el estado real antes de asumir nada.

---

## 5. Prueba del listado y detalle

Con sesión de `INVESTIGADOR` activa:

1. `/plataforma/investigador/datasets` — debe listar el dataset recién publicado (y **solo** datasets `PUBLICADO`; `listarDatasetVersionesPublicadas()`, PR9). Confirmar que el conteo de organizaciones/contribuciones mostrado es coherente (≥ 20 organizaciones).
2. `/plataforma/investigador/datasets/<numero>` — debe mostrar el detalle cerrado sin exponer ninguna fila individual, `objetoStorageKey`, ni ningún campo identificable.

---

## 6. Solicitud CSV/JSON

`POST /api/research/datasets/<numero>/export` (PR6), con sesión de `INVESTIGADOR`, header `Content-Type: application/json`, header `Idempotency-Key` (un UUID generado por el cliente — la UI de PR9 ya lo genera por `useState(() => crypto.randomUUID())` y lo reutiliza en reintentos del mismo intento), cuerpo `{ "proposito": "<texto, 1-500 caracteres>", "formato": "CSV" }` (o `"JSON"` — únicos dos valores válidos).

Esperado: `202` (`ok: true`, solicitud en estado `PENDIENTE`). **Nunca** afirma que el archivo está listo en esta respuesta — eso solo lo dice el estado `COMPLETADA` (paso 8).

---

## 7. Reutilización idempotente

Repetir EXACTAMENTE la misma petición del paso 6, mismo `Idempotency-Key`. Esperado: `200` (no `202`) — la única señal de "reutilizada" es el código HTTP (el cuerpo no trae un campo `creada` explícito, ver `interpretarRespuestaSolicitudExportacion.ts`, PR9). Confirmar que es la MISMA solicitud (mismo `id`) y que no se creó una segunda fila.

---

## 8. Consulta de estados

`GET /api/research/exports/<id>` (PR6/PR7). Confirmar que el estado transiciona por el conjunto cerrado `PENDIENTE` → `PROCESANDO` → (`COMPLETADA` | `FALLIDA` | `CANCELADA` | `EXPIRADA`), y que `/plataforma/investigador/solicitudes` (PR9) lista esta solicitud filtrada por la propia sesión (`listarSolicitudesExportacionInvestigador(usuarioId)` — nunca un listado global).

---

## 9. Cancelación de solicitud activa

Antes de que el job la procese (o creando una segunda solicitud de prueba con otro `Idempotency-Key` para tener margen), `POST /api/research/exports/<id>/cancel` (PR6). Confirmar:

- Mientras está `PENDIENTE` o `PROCESANDO`: cancela, pasa a `CANCELADA` con `motivoCancelacion=SOLICITADA_POR_INVESTIGADOR`.
- Reintentar la cancelación sobre una solicitud ya en estado terminal (`COMPLETADA`/`FALLIDA`/`CANCELADA`/`EXPIRADA`): debe rechazar (nunca cancela dos veces ni cambia un estado terminal).
- La UI de PR9 (`SolicitudCard.tsx`) solo muestra el botón "Cancelar" cuando el estado está en `{PENDIENTE, PROCESANDO}` — confirmar que tampoco aparece fuera de esos dos estados.

---

## 10. Procesamiento del job

Este es el job de **generación de la exportación** (`src/infra/investigacion/exportacionDatasetJob.ts` / `generacionExportacion.ts`, PR6/PR7 — distinto del job de construcción del dataset del paso 4), encolado por pg-boss vía `encolarGeneracionExportacion()` en el momento de la solicitud (paso 6).

En el entorno de prueba, confirmar que el worker de pg-boss ya desplegado (o una invocación manual de su función de procesamiento, si el entorno de prueba no corre el worker continuamente) recoge la solicitud `PENDIENTE`/`PROCESANDO` y la deja en `COMPLETADA` (archivo subido a R2 bajo el prefijo `research/exports/{datasetVersion}/...`, Opción 2 de la auditoría de diseño del 2026-12-04) o, si algo falla, `FALLIDA` con un motivo sanitizado (nunca un error crudo de Postgres/R2 expuesto). Confirmar en los logs del job que nunca aparece `objetoStorageKey`, ninguna credencial de R2, ni el contenido del archivo.

---

## 11. Descarga firmada

Con la solicitud ya `COMPLETADA`, click en "Descargar" (PR9 `SolicitudCard.tsx`) → `GET /api/research/exports/<id>/download` (PR8). Confirmar:

- La respuesta JSON trae la URL firmada; la UI la consume **una sola vez**, en el mismo click (`window.location.assign(url)`), y **nunca** la guarda en `localStorage`/`sessionStorage`/cookies/estado persistido/logs.
- La descarga real abre/empieza de inmediato.
- Repetir la petición de descarga después de que la URL firmada ya haya expirado (o contra un `id` de una solicitud ya `EXPIRADA`/no disponible): esperar `404`, interpretado por la UI como "archivo no disponible o expirado" (nunca un error interno expuesto).
- Simular (o esperar, si el entorno de prueba lo permite) una falla temporal de R2: esperar `503`, interpretado como "indisponibilidad temporal".
- Confirmar que la respuesta nunca incluye `objetoStorageKey`, manifiestos, ni ningún detalle interno.

---

## 12. Verificación de aislamiento por rol

Con una sesión de `ADMINISTRADOR_PLATAFORMA` o `CURADOR_METODOLOGICO` (nunca `INVESTIGADOR`):

1. Navegar a `/plataforma/investigador/datasets` (o cualquier ruta bajo `/plataforma/investigador/**`): `requireInvestigadorOrRedirect()` (PR9, único guard de todo el segmento, en el `layout.tsx`) debe redirigir, **nunca** renderizar nada de esa subrama.
2. Intentar `POST /api/research/datasets/<numero>/export` (o cualquier otro endpoint de `/api/research/**`) con esa sesión: `requireInvestigadorRuta()` debe rechazar — ningún acceso implícito para esos dos roles, ningún sistema de autenticación nuevo.
3. Con una sesión de **usuario tenant** (cookie de `src/infra/auth/session.ts`, no la de plataforma): confirmar que ni siquiera llega a evaluar el guard de plataforma (cookie distinta) y recibe el mismo tratamiento que cualquier visitante sin sesión de plataforma.

---

## 13. Expiración/retiro

- **Expiración de una solicitud `COMPLETADA`**: `expirarSolicitudesExportacionCompletadas()` (`exportacionMantenimiento.ts`, PR7) transiciona solicitudes completadas más allá de su TTL a `EXPIRADA`. Confirmar que, tras expirar, el botón "Descargar" deja de estar disponible y una descarga ya en curso contra ese `id` responde como "expirado" (mismo tratamiento de 404 del paso 11).
- **Retiro del dataset (publicado)**: `retirarDatasetVersion()` (`src/infra/investigacion/retiroDataset.ts`, **nuevo** en la ronda de corrección del 2026-12-07 — cierra el hueco que esta misma sección documentaba hasta ahora) transiciona una `DatasetVersion` de `PUBLICADO` a `RETIRADO` (idempotente: una versión ya retirada, o que nunca se publicó, es un no-op seguro). `invalidarExportacionesPorDatasetRetirado()`/`limpiarObjetosExportacionCancelada()` (`exportacionMantenimiento.ts`) siguen siendo las funciones existentes de producción, **sin modificar en su comportamiento por defecto** — el único cambio (misma ronda) es un parámetro `datasetVersionId` **opcional**: omitido (como en su único llamador real de producción, `api/internal/jobs/run/route.ts`), hacen el mismo barrido global de siempre; el arnés de aceptación **siempre** lo pasa, para acotar la limpieza exclusivamente a la `DatasetVersion` rastreada por este fixture y nunca tocar artefactos de otros datasets retirados/solicitudes canceladas ajenas que puedan coexistir en el mismo destino. El modo `--limpiar` del arnés de aceptación (paso 14) encadena las tres, detrás de un chequeo de exclusividad reforzado — nunca las invoca si la pertenencia de las contribuciones es ambigua (ver paso 14).
- **Retiro de una `DatasetVersion` `BORRADOR` demostradamente vacía** (nuevo en la **quinta** ronda de corrección, 2026-12-07 — ver paso 14, punto 2): `retirarDatasetVersionBorradorVacio()` (mismo archivo) transiciona `BORRADOR` → `RETIRADO` — una transición **distinta y estrictamente separada** de la de arriba (nunca una generalización de `retirarDatasetVersion()`, que sigue siendo exclusivamente `PUBLICADO` → `RETIRADO`). El llamador (el arnés de aceptación, paso 14) es responsable de haber verificado, antes de invocarla, que la `DatasetVersion` está real y demostradamente vacía — esta función solo aplica la transición atómica, no reverifica nada.
- Ambos mecanismos son genéricos (no exclusivos del arnés de aceptación): cualquier decisión de producto futura para retirar un dataset — publicado o abandonado en `BORRADOR` — puede reutilizar la función correspondiente tal cual.

---

## 14. Limpieza final

```
DATASET_SINTETICO_DATABASE_URL=<credencial chainpulse_app del entorno de prueba> \
  ENTORNO_PRUEBA_CONFIRMADO=<destino exacto confirmado a mano> \
  AUTORIZO_INCREMENTO6_LIMPIEZA_DATASET_SINTETICO=si \
  npx tsx scripts/investigacion/dataset-sintetico-aceptacion.ts --limpiar --ejecutar
```

Correr primero `--limpiar` (sin `--ejecutar`) para ver cuántas filas de fixture existen y qué `DatasetVersion` está rastreada antes de limpiar.

**Rediseñado en la tercera ronda de corrección (2026-12-07) — tres bloqueos P1 sobre el diseño de la segunda ronda; el punto 2 fue corregido de nuevo en la quinta ronda (mismo día, ver más abajo).** Este modo hace, en este orden, **antes** de tocar nada irreversible:

1. **Estado no utilizable para este destino ⇒ abortar sin tocar nada (bloqueo "archivo de estado no ligado al destino").** Si el archivo de estado está ausente, corrupto, o pertenece a otro destino/otra huella de fixture: cuando además existen filas de fixture en este destino, el script **aborta por completo** — no borra la fuente, no retira nada, y **nunca** anuncia una limpieza integral — y pide investigación manual. Solo cuando tampoco hay ninguna fila de fixture es esto un no-op idempotente legítimo (nada que limpiar). Esta es la corrección directa al hueco que la segunda ronda dejaba abierto: antes, un archivo ausente/corrupto/de otro destino con filas de fixture presentes llevaba a borrar la fuente igual, advirtiendo pero sin abortar — eso podía dejar huérfana una `DatasetVersion` de otra corrida, o actuar sobre el destino equivocado.
2. **Dataset sin snapshot de Bloqueo 3 ⇒ verificación explícita del estado real antes de decidir nada (rediseñado en la quinta ronda de corrección, 2026-12-07 — "sin snapshot" NO implica "BORRADOR vacío", bloqueo único de esa ronda).** Si el estado es utilizable pero nunca se persistió el snapshot del paso 4 (`--procesar` nunca completó y publicó con éxito), el script **ya no asume** que la `DatasetVersion` sigue `BORRADOR` sin contribuciones ni solicitudes — eso podía ser falso: un procesamiento incompleto tras persistir checkpoint, uno completo-sin-publicar, o uno publicado con fallo posterior al guardar el snapshot pueden dejar contribuciones/solicitudes reales sin que el archivo de estado lo refleje. En su lugar, consulta explícitamente el estado actual de la `DatasetVersion`, el total real de `DatasetContribution` asociadas, y el total real de `SolicitudExportacionInvestigador` asociadas (`evaluarLimpiezaSinSnapshot()`, `dataset-sintetico-aceptacion.ts`) — nunca reconstruye el snapshot ausente a partir de estos conteos. Solo si las tres señales demuestran el caso realmente vacío (`BORRADOR`, 0 contribuciones, 0 solicitudes) procede: retira esa `DatasetVersion` (`retirarDatasetVersionBorradorVacio()`, ver paso 13 — nunca un hard-delete ni queda huérfana/acumulable para la siguiente preparación) y **recién después** borra la fuente sintética y limpia el archivo de estado. Para cualquier otra combinación (`PUBLICADO`, `RETIRADO` inesperado, contribuciones > 0, solicitudes > 0, o la `DatasetVersion` ya no existe) el script **aborta por completo** — no borra la fuente, no toca el archivo de estado, no retira nada — y exige investigación manual.
3. **Dataset ya publicado ⇒ verificación de Bloqueo 3, luego retiro+invalidación+purga acotados (Bloqueo 1), luego borrado de la fuente.** Compara el `totalContribuciones` y el conteo de `HallazgoExpres` del fixture **actuales** contra el **conjunto esperado** que `--procesar` persistió en el momento exacto en que verificó aislamiento y publicó (ver paso 4) — **nunca** una comparación de dos conteos tomados al mismo tiempo entre sí (un conjunto mezclado, con algunas contribuciones ajenas que hayan entrado por una ventana de aislamiento perdida más algunos hallazgos de fixture excluidos por cualquier motivo, podría conservar el mismo total simultáneo por pura coincidencia — exactamente el escenario que motivó este cambio). Cualquier discrepancia contra ese snapshot aborta sin retirar ni borrar nada. Si la verificación pasa: retira la `DatasetVersion` (`retirarDatasetVersion()`, paso 13), e invalida/purga sus solicitudes y objetos R2 **acotado exclusivamente a esa `DatasetVersion`** (`invalidarExportacionesPorDatasetRetirado()`/`limpiarObjetosExportacionCancelada()` con `datasetVersionId` — ver paso 13: sin este acotamiento, ambas funciones barren **globalmente** y podrían tocar solicitudes/objetos de otro dataset retirado o cancelado que coexista en el mismo destino). Cada barrido se repite hasta agotar el trabajo pendiente (nunca confía en una sola llamada acotada por `batchSize`); si el límite de iteraciones de seguridad se alcanza antes de agotar todo, el script reporta la limpieza como **parcial** — nunca como completa — y no borra la fuente ni limpia el estado (queda seguro para correr `--limpiar --ejecutar` de nuevo: el retiro y los barridos ya hechos son idempotentes). Solo cuando ambos barridos terminan de verdad se borra la fuente sintética (misma igualdad exacta por `huellaOrigen` de siempre) y se limpia el archivo de estado.

Es idempotente en cada paso (correrla de nuevo cuando ya no queda nada no falla, solo informa que no hay nada que limpiar). Respeta en todo momento los invariantes append-only del schema: **nunca** hace un hard-delete de `DatasetVersion` ni de `SolicitudExportacionInvestigador` (ambas quedan como filas de auditoría, en estado `RETIRADO`/`CANCELADA`), y nunca toca una fila ajena (el borrado de la fuente usa siempre una igualdad exacta contra `huellaOrigen`, nunca un `LIKE`/prefijo; el acotamiento de la invalidación/purga usa siempre una igualdad exacta contra `datasetVersionId`).

**"Cero artefactos" — precisión que se repite aquí porque es la que más fácil se pasa por alto:** incluso tras una corrida de `--limpiar --ejecutar` completamente exitosa y sin desviaciones, `DatasetVersion`, sus `DatasetContribution`, y las `SolicitudExportacionInvestigador` ya `CANCELADA`/`invalidadas` **permanecen en la base** — por diseño, como auditoría append-only, y porque el schema ni siquiera permite borrarlas (`onDelete: Restrict`). "Integral" significa que ningún artefacto queda activo, consultable por un `INVESTIGADOR`, ni facturable — **nunca** que la fila desaparece. La única forma de llegar a "cero artefactos" literal es destruir por completo la base/branch desechable de esta aceptación — nunca `--limpiar` por sí solo, sin importar cuántas veces se corra.

**Límite estructural del chequeo de exclusividad (Bloqueo 3), documentado sin disimularlo:** la comparación de conteos contra el conjunto esperado persistido (punto 3 arriba) demuestra que **nada cambió** desde el momento en que `--procesar` verificó aislamiento — **nunca** demuestra membresía fila por fila. `DatasetContribution` no tiene (por diseño: la anonimización es irreversible por construcción, ver `prisma/schema.prisma`) una clave foránea hacia la fuente que permita verificar eso directamente. La única garantía estructural completa de que ninguna contribución ajena quedó mezclada es destruir por entero la base/branch desechable — este chequeo es un mecanismo de limpieza razonable y fail-closed para cuando eso no es práctico, nunca un sustituto de esa garantía.

**Limitación conocida, documentada sin disimularla:** si el archivo de estado local se pierde (o se edita a mano) y existen filas de fixture sin ningún estado utilizable para este destino, el script **ya no borra la fuente** (cambio respecto a la segunda ronda, ver punto 1 arriba) — aborta por completo y pide investigación manual. Si el estado es utilizable pero no tiene snapshot, el script verifica el estado real antes de actuar (ver punto 2) y aborta igual ante cualquier señal ambigua. Si, en cambio, el estado es utilizable y hay snapshot pero el límite de iteraciones de un barrido se alcanza antes de agotar el trabajo pendiente, el script reporta la limpieza como parcial y tampoco borra la fuente ni el estado (ver punto 3). Cualquiera de estos casos es una desviación a reportar antes de dar por cerrada la aceptación.

Adicionalmente: revocar/desactivar la cuenta de `INVESTIGADOR` de aceptación creada en el paso 2, si el entorno de prueba lo requiere (fuera del alcance de los scripts de este PR — no existe hoy un script de "desactivar cuenta de plataforma"; ver hueco documentado al final de este runbook).

---

## 15. Consultas de verificación que no expongan PII

Antes de dar por cerrada la aceptación, correr (contra el entorno de prueba, de solo lectura) estas verificaciones — ninguna de ellas puede nunca devolver una fila de `evaluaciones_expres_v2` completa ni ningún campo de `hallazgos_expres_traza`:

```sql
-- Confirma que el dataset publicado solo expone columnas ya anonimizadas
-- (nunca orgAnonimaId permite re-identificar nada: es un hash HMAC).
SELECT dimension, sector, "rangoTamano", "rolParticipante", pais, "estadoCategoria",
       count(DISTINCT "orgAnonimaId") AS organizaciones_unicas
FROM dataset_contribuciones
WHERE "datasetVersionId" = '<id de la DatasetVersion del paso 4>'
GROUP BY 1,2,3,4,5,6;
-- organizaciones_unicas de cada fila debe ser >= 20 (UMBRAL_K_ANONIMATO_DEFAULT).

-- Confirma que BitacoraAccesoInvestigador registro el acceso del
-- INVESTIGADOR de aceptacion, sin exponer ningun dato del dataset en si
-- (filtrosUsados es metadatos de la consulta, nunca una fila de contenido).
SELECT accion, "filtrosUsados", "createdAt"
FROM bitacora_acceso_investigador
WHERE "usuarioPlataformaId" = '<id de la cuenta creada en el paso 2>'
ORDER BY "createdAt" DESC
LIMIT 20;

-- Confirma que ninguna SolicitudExportacionInvestigador expone
-- objetoStorageKey fuera de lo estrictamente necesario para el propio
-- job (columna interna -- nunca se selecciona en ninguna respuesta de
-- API, ver urlDescargaExportacion.ts); esta consulta es solo para
-- verificar que la fila existe y su estado, nunca para imprimir esa
-- columna en un reporte compartido.
SELECT id, estado, formato, "createdAt", "finalizadoEn"
FROM solicitudes_exportacion_investigador
WHERE "usuarioPlataformaId" = '<id de la cuenta creada en el paso 2>'
ORDER BY "createdAt" DESC;
```

Si cualquiera de estas consultas (o cualquier log de aplicación revisado durante el runbook) muestra un email, nombre, `empresaId`, o una fila de `hallazgos_expres`/`evaluaciones_expres_v2` por fuera de lo que esta cuenta de aceptación sembró, es una desviación de seguridad real — detener el runbook y reportarlo, nunca continuar.

---

## Resumen de huecos documentados (no bloquean PR10, quedan para un PR futuro)

1. **Desactivación de una cuenta de plataforma** (paso 14): no existe un script equivalente a `restablecer-mfa-plataforma-mantenimiento.ts` para desactivar/eliminar una cuenta completa.
2. **Preguntas sugeridas e INVESTIGADOR** (documentado ya en PR9, sigue vigente): sin UI ni endpoint de descubrimiento, por diseño, hasta que exista un flujo de curación.
3. **Chequeo de aislamiento no atómico** (paso 4, ver advertencia al inicio de este documento): `--procesar` falla cerrado si detecta fuentes ajenas, pero es una precondición verificada antes de procesar, no una garantía transaccional contra una inserción concurrente durante el procesamiento mismo. La mitigación real es operativa (destino desechable y exclusivo), no solo de código.

El hueco de "retiro de `DatasetVersion`" que esta sección documentaba hasta la ronda de corrección del 2026-12-07 quedó cerrado por `retirarDatasetVersion()` (ver paso 13) — se deja esta nota para que quede trazable el porqué del cambio.

Tres huecos adicionales, abiertos por la segunda ronda del 2026-12-07 y cerrados por la **tercera** ronda, el mismo día — se deja esta nota por la misma razón de trazabilidad:

- "La limpieza no estaba acotada a la `DatasetVersion` rastreada" (`invalidarExportacionesPorDatasetRetirado()`/`limpiarObjetosExportacionCancelada()` barrían globalmente) — cerrado con el parámetro `datasetVersionId` opcional (ver paso 13) más el barrido repetido hasta agotar batchSize (ver paso 14).
- "El archivo de estado no estaba ligado al destino exacto" — cerrado con la identidad no secreta del destino, la lectura discriminada (ausente/corrupto/válido), la escritura atómica, y el aborto sin borrar nada cuando el estado no es utilizable (ver sección de variables y paso 14).
- "El conteo simultáneo de contribuciones vs. hallazgos no demuestra pertenencia" — cerrado comparando contra un conjunto esperado persistido en el momento verificado de `--procesar` (ver pasos 4 y 14), documentando explícitamente que esto tampoco es una prueba de membresía fila por fila.

Un hueco más, abierto por la **cuarta** ronda del 2026-12-07 (misma precisión de "sin snapshot ⇒ nunca procesado ⇒ BORRADOR vacío" que resultó ser falsa) y cerrado por la **quinta** ronda, el mismo día — misma razón de trazabilidad: "sin snapshot NO implica BORRADOR vacío" — cerrado verificando explícitamente estado/contribuciones/solicitudes reales antes de decidir, y retirando (nunca dejando huérfana) la `DatasetVersion` solo en el caso demostrado vacío (`evaluarLimpiezaSinSnapshot()`/`retirarDatasetVersionBorradorVacio()`, ver paso 14 punto 2 y paso 13).

Ninguno de los huecos listados arriba es un defecto de PR10 — son límites de alcance ya documentados (PR9 y esta misma ronda) que un PR futuro puede cerrar.
