# Captura de PreguntaSugerida posterior al resultado (I6-01 / I6-02)

- Rama: `codex/pregunta-sugerida-captura-post-resultado`
- Base: `origin/main` en `1ba67c2383c13db42afa452a018083ba1f512772` (merge de P1)
- Fecha: 2026-12-14
- Alcance: Incremento 6, matriz v11, items I6-01 e I6-02 (invitacion opcional a sugerir una pregunta, inmediatamente despues de un resultado de `EvaluacionExpresV2` valido).

## 1. Auditoria previa (antes de escribir codigo)

Requisito explicito del encargo: no rediseñar el endpoint ni el modelo si el contrato actual ya permite completar el flujo. Se confirmo que SI alcanza, sin ningun cambio de contrato:

- **Endpoint reutilizado tal cual**: `POST /api/question-suggestions`
  (`src/app/api/question-suggestions/route.ts`, `schema.ts`), ya mergeado en una PR previa de Incremento 6 (commit `360096f`). Ya implementa, sin tocar nada:
  - limite de cuerpo 10 KB -> 413 (`MAX_BODY_BYTES`)
  - validacion Zod completa -> 400 (`crearSugerenciaPreguntaSchema`)
  - limite de frecuencia 5/hora -> 429 (`LIMITE_SUGERENCIA_PREGUNTA`, `src/infra/rateLimit/huella.ts`)
  - inserta SOLO `texto/razon/rolSugerido/decisionAyuda/evaluacionExpresV2Id`; el servidor fija `estado: RECIBIDA` siempre, nunca acepta `estado/curadorId/contextoSnapshot/tenantId` del cliente.
  - prueba de regresion existente (`__tests__/route.test.ts`, 9 casos) ya cubre los 400/413/429/500 y el campo-prohibido -- se dejo intacta.
- **Modelo `PreguntaSugerida`** (`prisma/schema.prisma`): ya tiene los campos que el formulario necesita; no se toco `schema.prisma`, no hay migraciones.
- **P1 (curaduria)**: se reviso que el curador ya puede listar/leer/transicionar estas sugerencias por `src/app/plataforma/curaduria/preguntas-sugeridas/**` y `src/app/api/plataforma/preguntas-sugeridas/**`; esta PR no modifica ningun archivo de P1.
- **Pagina/componente del resultado**: `src/app/evaluacion/[id]/resultado/page.tsx` (Server Component) renderiza `ResultadoForm.tsx`, el UNICO componente que pinta el resultado de `EvaluacionExpresV2` en todo el repo (se busco explicitamente por duplicados; no existe ninguno). `evaluacionId` (prop de `ResultadoForm`) es el mismo id de `EvaluacionExpresV2` que el esquema espera en `evaluacionExpresV2Id`.
- **Formulario de captura duplicado**: no existe ninguno; esta es la primera vez que se pide un `texto` libre en este flujo publico.

Conclusion de la auditoria: no se necesito ningun cambio de contrato de servidor. Todo el trabajo es estrictamente de cliente (un componente nuevo + dos archivos de librería nuevos + una integracion de una linea en `ResultadoForm.tsx`).

## 2. Ubicacion exacta de la captura

`src/app/evaluacion/[id]/resultado/ResultadoForm.tsx`: se agrego `<FormularioPreguntaSugerida evaluacionId={evaluacionId} />` inmediatamente antes del enlace final "Volver a la pagina principal", es decir DESPUES de la lista de hallazgos y DESPUES de la seccion condicional de desbloqueo por email. El resultado principal nunca se oculta ni se reemplaza durante el envio del formulario (verificado por prueba, ver seccion 5).

La invitacion solo se monta dentro de la rama `fase:"listo"` de `ResultadoForm` -- es decir, solo aparece cuando ya existe un resultado valido y cargado. Nunca bloquea ni condiciona el acceso al resultado ni a sus acciones existentes.

## 3. Contrato usado (sin cambios)

Ver seccion 1. El cliente nuevo consume `POST /api/question-suggestions` exactamente como esta hoy, vía `crearSugerenciaPregunta` (nueva funcion en `src/lib/evaluacionExpres/api.ts`, usando el mismo `pedir<T>()` ya existente en ese archivo).

Para evitar duplicar el catalogo de `razon` y los limites de longitud en el cliente, `src/lib/evaluacionExpres/preguntaSugerida.ts` los deriva por introspeccion directa del MISMO esquema Zod del servidor:
- `RAZONES_PREGUNTA_SUGERIDA = crearSugerenciaPreguntaSchema.shape.razon.options`
- `LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA = crearSugerenciaPreguntaSchema.shape.texto.maxLength`
- `LONGITUD_MAXIMA_ROL_SUGERIDO` / `LONGITUD_MAXIMA_DECISION_AYUDA` (via `.unwrap().maxLength` sobre los campos opcionales)

Si el servidor cambia el catalogo o los limites, el cliente los sigue automaticamente sin tocar este archivo.

## 4. Decisiones de privacidad

- Esta pantalla pertenece al flujo publico posterior al resultado, NO al area de INVESTIGADOR. No se abrio ningun acceso de texto libre nuevo para INVESTIGADOR.
- No se modifico la autorizacion de CURADOR construida en P1.
- El cliente NUNCA envia `estado`, `curadorId`, `contextoSnapshot`, `tenantId`, campos de auditoria, identidad, email, telefono, IP ni ningun otro campo fuera de `texto/razon/rolSugerido/decisionAyuda/evaluacionExpresV2Id`. Esto no depende de disciplina manual: el tipo de retorno de `construirPayloadPreguntaSugerida` (`src/lib/evaluacionExpres/preguntaSugerida.ts`) es el mismo `CrearSugerenciaPreguntaInput` inferido del esquema Zod del servidor, asi que es estructuralmente imposible agregar un campo prohibido sin que `tsc` falle. Ademas hay una prueba de regresion explicita que recorre varias combinaciones de entrada y confirma la ausencia de esas claves (`preguntaSugerida.test.ts`) y otra equivalente a nivel de red (`FormularioPreguntaSugerida.test.tsx`).
- `evaluacionExpresV2Id` nunca se muestra como campo editable: viaja directo desde la prop `evaluacionId` de la pagina de resultado, nunca desde un `<input>`.
- El registro siempre queda en `RECIBIDA` -- eso lo decide el servidor (sin cambios); el cliente no tiene forma de influir en el estado.
- Ninguna sugerencia modifica el cuestionario automaticamente (el endpoint reutilizado nunca lo hizo).
- Nada de este formulario se guarda en `localStorage`, logs, analytics, Sentry ni mensajes de error: los unicos mensajes mostrados al usuario son los textos fijos de `mensajeError()`/los textos locales del componente; nunca se interpola el cuerpo de la sugerencia ni el id devuelto por el servidor en ningun mensaje.
- Tras un envio exitoso, el formulario se reemplaza por un boton "Sugerir otra pregunta" (accion secundaria explicita) -- no hay forma de reenviar accidentalmente la MISMA interaccion.

## 5. Inventario de archivos

Nuevos:
- `src/lib/evaluacionExpres/preguntaSugerida.ts`
- `src/app/evaluacion/[id]/resultado/FormularioPreguntaSugerida.tsx`
- `src/lib/evaluacionExpres/__tests__/preguntaSugerida.test.ts`
- `src/app/evaluacion/[id]/resultado/__tests__/FormularioPreguntaSugerida.test.tsx`
- `src/app/evaluacion/[id]/resultado/__tests__/ResultadoForm.test.tsx`
- `docs/engineering/captura-pregunta-sugerida-post-resultado-2026-12-14.md` (este archivo)

Modificados:
- `src/app/evaluacion/[id]/resultado/ResultadoForm.tsx` (una importacion + una linea de integracion)
- `src/lib/evaluacionExpres/api.ts` (se agrego `crearSugerenciaPregunta` + tipo `RespuestaSugerenciaPregunta`)
- `src/lib/evaluacionExpres/etiquetas.ts` (se agregaron `etiquetaRazonPreguntaSugerida` y dos entradas de error: `CUERPO_INVALIDO`, `CUERPO_DEMASIADO_GRANDE`)

Sin cambios (solo lectura, confirmados reutilizables durante la auditoria):
- `src/app/api/question-suggestions/route.ts`, `schema.ts`, `__tests__/route.test.ts`
- `prisma/schema.prisma`
- `src/infra/rateLimit/huella.ts`
- Todo lo de P1 (`src/app/plataforma/curaduria/preguntas-sugeridas/**`, `src/app/api/plataforma/preguntas-sugeridas/**`)

## 6. Pruebas ejecutadas

Nuevas/focalizadas (31 pruebas, las 18 escenarios pedidos mas cobertura adicional):
- `preguntaSugerida.test.ts` -- 10/10 (catalogo exacto, limites de longitud derivados del esquema del servidor, texto vacio/blanco -> null, forma exacta del payload, omision de opcionales en blanco, ausencia estructural de `estado/curadorId/contextoSnapshot/tenantId`).
- `FormularioPreguntaSugerida.test.tsx` -- 17/17 (labels accesibles; `evaluacionExpresV2Id` nunca visible; texto vacio no dispara fetch y mueve el foco; forma exacta del body enviado; doble clic -> una sola solicitud; boton deshabilitado durante el envio; exito mueve el foco y nunca revela el id del servidor; tras exito el formulario se reemplaza por "Sugerir otra pregunta"; mensajes especificos para 413/429/500/red; el nodo `aria-live` es el MISMO nodo del DOM antes y despues de un cambio de estado; `estado` nunca presente en el body).
- `ResultadoForm.test.tsx` -- 4/4 (la invitacion solo aparece con un resultado valido completado; no aparece con un resultado en error; es opcional y no bloquea el resultado/enlace de salida; el hallazgo principal permanece visible durante/despues del envio).

Regresion (68 pruebas, archivos NO tocados por esta PR, todas en verde):
- `src/app/api/question-suggestions/__tests__/route.test.ts` (9) -- el endpoint reutilizado sigue igual.
- `src/infra/investigacion/__tests__/curaduriaPreguntaSugerida.test.ts` (13)
- `src/app/plataforma/curaduria/preguntas-sugeridas/[id]/__tests__/TransicionarPreguntaPanel.test.tsx` (8)
- `src/app/plataforma/curaduria/preguntas-sugeridas/[id]/__tests__/page.test.ts` (2)
- `src/app/plataforma/curaduria/preguntas-sugeridas/__tests__/ListadoPreguntasSugeridasCliente.test.tsx` (7)
- `src/app/api/plataforma/preguntas-sugeridas/__tests__/route.test.ts` (10)
- `src/app/api/plataforma/preguntas-sugeridas/[id]/transicion/__tests__/route.test.ts` (12)
- `src/app/api/plataforma/preguntas-sugeridas/[id]/__tests__/route.test.ts` (7)

Suite completa (dividida en 4 shards de `vitest run --shard`, por el limite de tiempo por llamada del entorno): 3025 pruebas pasaron. Dos excepciones, **ambas confirmadas preexistentes en `origin/main` antes de esta PR** (se verificaron reproduciendo exactamente el mismo fallo en un worktree desechable de `origin/main`, con las mismas dependencias, antes de tocar nada de esta rama):
1. `src/app/api/public/evaluations/[id]/complete/__tests__/route.test.ts` -- un caso intermitente dentro del shard 3/4 (pasa 100% en ejecucion aislada); se reprodujo el mismo fallo, en el mismo shard, sobre `origin/main` sin ningun cambio de esta PR.
2. `src/infra/rf20/__tests__/gobernanzaVersiones.test.ts` -- toda la suite falla porque instancia un `PrismaClient` real y el motor nativo de Prisma no puede descargarse en este entorno (`binaries.prisma.sh` bloqueado, error documentado del entorno, no de esta PR); se reprodujo identico en el worktree de `ChainPulse-a11y-foco-estados-wizards-kpi`, sin tocar nada de esta rama.

Ninguna de las dos pruebas anteriores corresponde a un archivo creado o modificado por esta PR.

Typecheck en frio (`tsc --noEmit`): se comparo contra un baseline construido deliberadamente igual de `origin/main` (mismo commit base, mismas dependencias resueltas) para aislar el ruido causado por un Prisma Client generado desactualizado en este entorno (limitacion preexistente, ver seccion 7). El diff entre ese baseline y esta rama fue CERO antes de corregir dos errores reales en el codigo nuevo (`FormularioPreguntaSugerida.tsx`, acceso por indice a un arreglo bajo `noUncheckedIndexedAccess`) y CERO despues de corregirlos.

ESLint focalizado y completo (`eslint .`): limpio, sin errores ni advertencias.

`git diff --check`: sin conflictos de espacio en blanco.

Build de produccion (`next build`): no llego a completarse dentro del limite de tiempo de una sola llamada de shell de este entorno (~170 s); en la porcion que alcanzo a correr no se observo ningun error, solo advertencias normales de cache de webpack. No se pudo confirmar un build completo exitoso dentro de esta sesion.

## 7. Riesgos residuales

- **Build de produccion no confirmado end-to-end** en este entorno por el limite de tiempo por llamada (ver seccion 6). Se recomienda correrlo en CI o en una maquina sin ese limite antes de dar por cerrado el incremento.
- **Prisma Client generado desactualizado en este entorno** (preexistente, no introducido por esta PR): el motor nativo no puede descargarse (`binaries.prisma.sh` bloqueado), y el cliente JS/TS disponible localmente esta desactualizado respecto al `schema.prisma` actual en mas de un worktree de este Mac. Esto no afecto el codigo de esta PR (no se toco Prisma), pero bloquea la ejecucion real de `src/infra/rf20/__tests__/gobernanzaVersiones.test.ts` y pudo introducir ruido en el typecheck en frio -- mitigado comparando contra un baseline de `origin/main` con las mismas dependencias exactas.
- **Prueba intermitente preexistente** en `.../complete/__tests__/route.test.ts` bajo cierta composicion de shard (ver seccion 6) -- no relacionada con esta PR, recomendable investigarla por separado.
- **Requalificacion de la matriz v11** (I6-01/I6-02) se deja fuera de esta PR, a proposito, para despues del merge y verificacion -- tal como se indico.
