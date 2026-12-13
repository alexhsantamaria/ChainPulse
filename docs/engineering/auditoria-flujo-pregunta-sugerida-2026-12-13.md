# Auditoría y diseño — flujo seguro de PreguntaSugerida para curador e investigador (P1)

2026-12-13 · Rama `codex/pregunta-sugerida-flujo-seguro`, base original `origin/main` @ `6181eb44f5c2dd262febfe651fe0a8830bbcb7eb`; rebaseada sobre `origin/main` @ `3fe2866b7666a0a603e1ad3bf5abbadb0f5d9ca9` (PR #85, cambio ajeno a este dominio) en la ronda de corrección del mismo día.

> **Nota de la ronda de corrección (2026-12-13):** una revisión independiente encontró que este documento, en su versión original, afirmaba un orden de listado y un shape de respuesta que no coincidían con el código entregado, y describía como "riesgo aceptado" la exposición de `evaluacionExpresV2Id` en el detalle del curador en vez de corregir esa exposición. Las secciones 2.1, 4.2 y 5 fueron reescritas abajo para describir exactamente el comportamiento implementado tras esa corrección — no una intención aspiracional.

## 1. Alcance de esta auditoría

Determinar qué puede ver y hacer cada rol de plataforma (`CURADOR_METODOLOGICO`, `INVESTIGADOR`, `ADMINISTRADOR_PLATAFORMA`) sobre `PreguntaSugerida`, sin exponer identificadores de evaluación individual, texto libre sensible, PII, manifiestos internos, ni datos que permitan enumeración. Fase 1 de la tarea; su resultado determina exactamente qué se implementa en la Fase 2.

## 2. El modelo `PreguntaSugerida` y su entorno

### 2.1 Campos (prisma/schema.prisma:2252-2281)

| Campo | Tipo | Origen | Sensibilidad |
|---|---|---|---|
| `id` | `String @id` | servidor | identificador opaco, seguro de exponer a quien ya tiene autorización sobre la fila |
| `evaluacionExpresV2Id` | `String?` | cliente público (opcional) | **referencia directa a una evaluación individual** — ver 2.2 |
| `texto` | `String` | cliente público, libre, ≤500 car. | **texto libre no vetado** — puede contener cualquier cosa que el remitente haya escrito |
| `razon` | enum `RazonPreguntaSugerida` | cliente público | categórico cerrado, seguro |
| `rolSugerido` | `String?` | cliente público, libre, ≤200 car. | **texto libre no vetado** |
| `decisionAyuda` | `String?` | cliente público, libre, ≤1000 car. | **texto libre no vetado** |
| `estado` | enum `EstadoPreguntaSugerida` | servidor (default `RECIBIDA`) | categórico cerrado, seguro |
| `contextoSnapshot` | `Json?` | servidor, job de construcción | **explícitamente diseñado como agregado no identificable** (comentario del modelo: "mismo conjunto permitido que HallazgoExpres.contextoSnapshot") |
| `curadorId` | `String?` | servidor (futuro endpoint curador) | identificador interno de actor de plataforma |
| `createdAt` / `estadoCambiadoEn` | `DateTime` | servidor | metadato operativo, seguro |

El endpoint público existente (`POST /api/question-suggestions`, `src/app/api/question-suggestions/route.ts` + `schema.ts`) ya documenta explícitamente la intención de diseño: *"evaluacionExpresV2Id... nunca lo usa el camino de lectura del Investigador"* (schema.ts:16-18). Esta auditoría confirma y extiende esa frontera a `texto`, `rolSugerido` y `decisionAyuda`: los cuatro campos comparten el mismo origen (la misma entrada pública sin autenticar, sin moderación posterior) y por tanto el mismo nivel de riesgo.

**Corrección de la ronda de revisión (2026-12-13):** el comentario histórico del schema sobre `evaluacionExpresV2Id`, `contextoSnapshot` y `curadorId` explica por qué esos campos existen en el modelo — no autoriza crear una superficie HTTP/UI nueva que los exponga. Los endpoints de lectura para curador implementados en §4.2 NUNCA seleccionan, devuelven ni renderizan `evaluacionExpresV2Id`, `contextoSnapshot` ni `curadorId`, ni en el listado ni en el detalle. El shape de lectura es idéntico y cerrado en ambos: `id, texto, razon, rolSugerido, decisionAyuda, estado, createdAt, estadoCambiadoEn`.

### 2.2 `evaluacionExpresV2Id` — por qué es una referencia a evaluación individual

`EvaluacionExpresV2` (schema.prisma:842-897) contiene directamente `correo`, `nombreCompleto`, `empresaNombre`, `telefono` (nullables, poblados cuando el usuario desbloquea detalle) y `huellaOrigen`. Es un modelo altamente identificable. `PreguntaSugerida.evaluacionExpresV2Id` es un FK directo y opcional a esa fila. Ningún rol de investigación debe poder resolver ese id a nada — ni directa ni indirectamente (p. ej. devolviéndolo en un listado para que el cliente lo use como clave de otra consulta).

### 2.3 Roles de plataforma (`UsuarioPlataforma`, schema.prisma:715-743)

`UsuarioPlataforma` es un actor **no-tenant** (comentario explícito: "este actor no tiene empresaId, así que no puede pasar por tenantClient()"). `PreguntaSugerida` no está en `TENANT_SCOPED_MODELS` (tenantScope.ts:66-93) — no hay RLS de tenant que aplique aquí; el cliente Prisma plano es correcto, igual que en `listadosInvestigador.ts` y `follow-ups/route.ts`.

`RolUsuarioPlataforma`: `CURADOR_METODOLOGICO`, `ADMINISTRADOR_PLATAFORMA`, `INVESTIGADOR`. El patrón ya establecido (`requireAdministradorPlataformaRuta`, `requireInvestigadorRuta`, ambos en `sessionPlataforma.ts:184-213`) usa **igualdad estricta** contra un único rol — nunca "!==" contra otro — para que ningún rol obtenga acceso implícito. No existe todavía un `requireCuradorMetodologicoRuta` equivalente; lo crea esta tarea.

### 2.4 Lo que ya existe (y no se toca)

- `POST /api/question-suggestions` (público, sin sesión) — crea la fila en `RECIBIDA`. Ya fail-closed: nunca acepta `estado`/`curadorId`/`contextoSnapshot` del cliente. **Fuera de alcance, sin cambios.**
- `POST /api/follow-ups` (exclusivo `INVESTIGADOR`, `requireInvestigadorRuta`) — ya implementado (Incremento 6 PR6): crea `SeguimientoPreguntaSugerida` (nota + transición de estado opcional), con concurrencia optimista real (`updateMany` condicional sobre el `estado` observado + chequeo de `count`) y Zod `.strict()` que rechaza cualquier campo adicional. **Fuera de alcance, sin cambios** — esta auditoría lo revisó como precedente de diseño para la Fase 2A, no como código a modificar.
- No existe ningún endpoint de **lectura** (listado o detalle) para `CURADOR_METODOLOGICO`, ni UI de curaduría para `PreguntaSugerida`. Es el hueco que llena la Fase 2A.
- No existe ningún endpoint de lectura para `INVESTIGADOR` sobre `PreguntaSugerida`. Ver §3 para la decisión.
- `BitacoraAccesoInvestigador` (schema.prisma:2360-2378) es el log de acceso existente para Investigación, pero está ligado a `datasetVersionId` (consulta/exportación de dataset), no a `PreguntaSugerida` — no aplica aquí sin extenderlo, y extenderlo no es necesario porque (ver §3) no se concede lectura nueva a Investigador en esta ronda.

## 3. Decisión: lado Investigador — deliberadamente CERRADO

**No se implementa listado ni detalle de `PreguntaSugerida` para `INVESTIGADOR` en esta ronda.**

### 3.1 Evidencia que sustenta la decisión

1. `texto`, `rolSugerido` y `decisionAyuda` son texto libre **sin ningún paso de moderación o anonimización** entre la entrada pública y la base de datos. A diferencia de `contextoSnapshot` (explícitamente diseñado como agregado seguro) o de `HallazgoExpres`/`DatasetContribution` (que pasan por `src/domain/investigacion/anonimizacion.ts`, k-anonimato ≥20 organizaciones, `orgAnonimaId` con hash HMAC irreversible), no existe ningún mecanismo equivalente para el texto libre de `PreguntaSugerida`.
2. `src/infra/investigacion/construccionDataset.ts` (el job que alimenta todo lo que Investigación puede ver) **no referencia `PreguntaSugerida` en absoluto** (grep confirmado, cero coincidencias) — nunca fue diseñado para incluirse en el dataset de investigación.
3. El consentimiento de finalidad `INVESTIGACION` (`ConsentimientoExpres`, `FinalidadConsentimiento.INVESTIGACION`) existe y SÍ se aplica — pero únicamente para filtrar `HallazgoExpres` al construir el dataset (`obtenerConsentimientosVigentes`, `construccionDataset.ts:300-320`). Nada vincula ese consentimiento a "compartir el texto verbatim de una sugerencia con investigadores"; sería una extrapolación no autorizada del alcance de ese consentimiento.
4. Regla transversal de todo este proyecto (vigente desde el inicio del engagement): *Investigación nunca accede a PII ni hace JOIN con tablas de trazabilidad.* Un texto libre público sin vetar es, por definición, una superficie no acotada para PII incidental (un remitente puede escribir un nombre, una razón social, un correo, dentro de "¿hay algo importante que no te preguntamos?").
5. Incluso omitiendo `evaluacionExpresV2Id` del shape de lectura (lo mínimo exigido por el propio comentario del endpoint público), `texto`/`rolSugerido`/`decisionAyuda` seguirían siendo contenido sin vetar expuesto fila por fila — construir ese endpoint sería "inventar una solución insegura", exactamente lo que la tarea pide evitar.

### 3.2 Qué haría falta para abrir este camino en el futuro (no implementado aquí)

- Un paso de moderación/anonimización explícito sobre `texto`/`rolSugerido`/`decisionAyuda` antes de que sean legibles por Investigación — análogo en espíritu a `anonimizacion.ts`, pero para texto libre (redacción, revisión humana del curador antes de "liberar" el texto, o sustitución por un resumen/categoría controlada en vez del texto verbatim).
- Una decisión de producto explícita sobre si el consentimiento de finalidad `INVESTIGACION` ya capturado en `ConsentimientoExpres` cubre "compartir el texto de la sugerencia con investigadores", o si hace falta un texto de consentimiento/finalidad nueva y específica para esto.
- Si se opta por agregados en vez de filas individuales: un modelo de conteo por `razon`×`estado` (o por dimensiones de `contextoSnapshot`) sin texto libre ni ids de fila — technically viable sin tocar PII, pero es un entregable distinto al "listado o detalle de una sugerencia" que pide la tarea, y no fue solicitado explícitamente, así que no se construye por iniciativa propia en esta ronda.

`POST /api/follow-ups` (ya existente) sigue siendo la única superficie de Investigador sobre este dominio — un investigador ya autorizado puede seguir anotando/transicionando sin necesitar lectura adicional del texto original (su nota es su propio registro, no una copia del texto ajeno). No se modifica.

## 4. Contrato implementado — lado Curador metodológico (Fase 2A)

### 4.1 Guard de rol nuevo

`requireCuradorMetodologicoRuta()` / `requireCuradorMetodologicoOrRedirect()` en `src/infra/auth/sessionPlataforma.ts` — mismo patrón exacto que `requireInvestigadorRuta()`/`requireInvestigadorOrRedirect()`: igualdad estricta `rol === "CURADOR_METODOLOGICO"`, 401 sin sesión, 403 con sesión pero rol distinto (incluido `ADMINISTRADOR_PLATAFORMA` — sin acceso implícito).

### 4.2 Endpoints nuevos

- `GET /api/plataforma/preguntas-sugeridas` — listado paginado, filtrable por `estado` (enum, opcional), orden determinista **`createdAt desc, id desc`** (`id` como desempate estable de filas con el mismo `createdAt`; implementado en `ORDEN_LISTADO_CURADOR`, infra). Límite máximo 100 (`?limit=`, por defecto 20), página vía `?page=` (1-based). Validación con Zod (`z.coerce.number().int()` + `z.enum(ESTADOS...)`), nunca clampeo silencioso. Shape de fila cerrado y explícito, **exactamente 8 claves**: `id, texto, razon, rolSugerido, decisionAyuda, estado, createdAt, estadoCambiadoEn` — nunca `evaluacionExpresV2Id`, `contextoSnapshot`, `curadorId` ni `tenantId` (ver corrección de §2.1; probado con aserciones de claves exactas, no solo ausencia individual).
- `GET /api/plataforma/preguntas-sugeridas/[id]` — detalle cerrado de una sugerencia, con el **MISMO shape cerrado de 8 claves que el listado** (misma función de selección en infra, `obtenerPreguntaSugeridaCuradorPorId` reutiliza `SELECT_LISTADO_CURADOR` sin campos adicionales). 404 genérico tanto si no existe como si el id tiene formato inválido (sin oráculo de enumeración).
- `POST /api/plataforma/preguntas-sugeridas/[id]/transicion` — transición de estado explícita y auditable. Body `{ estadoNuevo }` vía Zod `.strict()` (igual que `crearSeguimientoPreguntaSchema`): rechaza cualquier campo adicional (`curadorId`, `estadoAnterior`, etc.) con 400. Reutiliza el MISMO patrón de concurrencia optimista que `registrarSeguimientoPreguntaSugerida` (`updateMany` condicionado al `estado` observado + chequeo `count !== 1`), aplicado directamente sobre `PreguntaSugerida` (asigna `curadorId` = curador autenticado, `estadoCambiadoEn` = ahora). 404 si no existe, 409 si la transición es al mismo estado o si hay carrera de concurrencia (mismos motivos/códigos que `ResultadoRegistrarSeguimiento`, por consistencia).

### 4.3 Por qué no reusar `registrarSeguimientoPreguntaSugerida` tal cual

Esa función crea una fila en `SeguimientoPreguntaSugerida` con `investigadorId` **obligatorio** (`investigadorId: String` no-nullable en el schema) — es, por diseño, el registro de auditoría del investigador, no del curador. El curador transiciona escribiendo directamente sobre `PreguntaSugerida.curadorId`/`estado`/`estadoCambiadoEn`, sin crear una fila de seguimiento (no existe un modelo de bitácora de curador separado; crear uno sería alcance de schema no autorizado por esta tarea). La función nueva (`transicionarPreguntaSugeridaCurador`, infra) replica el MISMO mecanismo de concurrencia condicional línea por línea, por consistencia y porque ya está probado en producción, pero es una función distinta sobre una tabla distinta.

### 4.4 UI nueva

`src/app/plataforma/curaduria/preguntas-sugeridas/` (listado con filtro por estado y paginación) y `.../[id]/` (detalle + formulario de transición), detrás de `requireCuradorMetodologicoOrRedirect()`. Estados de UX completos: carga, vacío, error, no autorizado (vía redirect del guard — nunca se renderiza contenido parcial), éxito. Accesibilidad: labels asociados, encabezados jerárquicos, foco gestionado al resultado de una transición, región viva (`role="status"`/`aria-live`) para error/éxito, botones deshabilitados durante la operación en curso.

## 5. Riesgos residuales

1. **`evaluacionExpresV2Id`, `contextoSnapshot` y `curadorId` nunca se exponen por los endpoints nuevos** (corrección de la ronda de revisión 2026-12-13: una versión anterior de este documento exponía `evaluacionExpresV2Id` en el detalle y lo describía como "riesgo bajo ya aceptado"; esa exposición era una superficie HTTP/UI nueva que el comentario histórico del schema nunca autorizó, y fue eliminada — ver §2.1/§4.2). Esta ronda no introduce ningún camino, directo ni indirecto, para que el curador — ni mucho menos Investigación — resuelva `evaluacionExpresV2Id` a datos de `EvaluacionExpresV2`.
2. **Texto libre sin moderación sigue siendo visible al curador** — es su función (curar/triar contenido crudo); no es un riesgo nuevo introducido por esta tarea.
3. **Sin límite de tasa en los endpoints nuevos** — a diferencia de `/api/question-suggestions` (público), estos endpoints están detrás de sesión de plataforma con MFA; se considera protección suficiente, igual criterio que el resto de `/api/plataforma/rf20/*`.
4. **`curadorId` se sobrescribe en cada transición** (el último curador en transicionar "reclama" la fila, como campo de escritura/auditoría interno de `transicionarPreguntaSugeridaCurador` — nunca devuelto en la respuesta HTTP de esa ruta ni en los endpoints de lectura) — decisión de diseño documentada en 4.3, no hay modelo de bitácora de curador para un historial completo; si se necesita ese historial en el futuro, requiere una tabla nueva (fuera de alcance / requiere diseño de schema explícito).

## 6. Sin bloqueo de schema/migración

Todos los campos necesarios para la Fase 2A ya existen en `PreguntaSugerida` (`curadorId`, `estado`, `estadoCambiadoEn`). No se requiere ninguna migración de Prisma para esta entrega.
