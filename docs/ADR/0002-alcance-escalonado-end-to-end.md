# ADR-0002 — Reconciliación con la especificación end-to-end y hoja de ruta escalonada

Fecha: 2026-09-12
Estado: Aceptado — vigencia parcial; hoja de ruta histórica reemplazada

> **Nota de vigencia (2026-12-13).** Este ADR continúa vigente para sus
> decisiones arquitectónicas y principios de diseño (monolito modular,
> motor puro y determinístico, vocabulario y desarrollo escalonado). Su tabla
> de incrementos y sus afirmaciones sobre trabajo futuro son históricas y ya
> no constituyen la hoja de ruta operativa. Para alcance y estado actual,
> consultar `MVP-DEFINITIVO.md`, `PLAN-DE-TRABAJO.md` y
> `docs/engineering/auditoria-general-deuda-tecnica-post-pr78-2026-12-12.md`.
> Esta nota no revoca las decisiones originales ni modifica retrospectivamente
> el contexto registrado en el ADR.

## Contexto

Después de aprobar `requirements.md` y ADR-0001, apareció en la carpeta del proyecto `chainpulse_end_to_end.md`: una especificación mucho más profunda del producto (metáfora del electrocardiograma, recorrido de usuario en 7 etapas, motor de diagnóstico con escalera de evidencia E0-E3, contratos de datos TS, y una arquitectura de monorepo distinta de la ya aprobada). Alex pidió analizar la viabilidad de construir todo lo que ese documento propone, insistiendo en que el proyecto sea **escalonado**, y pidió desplegar distintos roles para que cada uno diera su punto de vista antes de armar un documento único.

Se desplegaron 7 análisis independientes — Producto, CTO/Arquitectura, Ingeniería Full-Stack, UX/UI, QA, Seguridad y Negocio/Finanzas — cada uno leyendo los tres documentos completos (`requirements.md`, ADR-0001 y `chainpulse_end_to_end.md`). Este ADR consolida sus conclusiones. No descarta `chainpulse_end_to_end.md`: lo conserva como visión de producto a mediano plazo y fuente de vocabulario, y decide qué entra ya, qué se pospone explícitamente, y qué colisiona con lo ya aprobado y cómo se resuelve.

## Decisiones de reconciliación (resueltas por consenso de los 7 roles, sin requerir input adicional de Alex)

**1. Arquitectura — se mantiene el monolito Next.js de ADR-0001, no el monorepo.** Los 7 roles coinciden: un monorepo con `apps/web` + `apps/api` + 6 paquetes internos exige tooling (Turborepo/Nx, versionado de paquetes, CI más complejo) que no se justifica para un desarrollador solo y que además duplicaría el problema de aislamiento multi-tenant en dos runtimes. La misma separación de responsabilidades que busca la Sección 9 del documento end-to-end (dominio puro, motor de diagnóstico, análisis de grafo) se logra con carpetas dentro de un único proyecto: `domain/`, `engine/` (función pura, sin Prisma ni Next), `infra/` (Prisma, RLS, middleware) y `app/` (rutas). Si el volumen real algún día exige extraer el motor a un servicio aparte, la ruta de crecimiento ya definida en ADR-0001 cubre ese paso, y es mecánicamente idéntica si el código ya vive aislado sin dependencias de infraestructura.

**2. Terminología — se mantiene "Eslabón"/"Conexión".** `SupplyNode`/`SupplyEdge` (contratos TS del documento nuevo) no se convierten en nuevas entidades de dominio: quedan como los tipos internos del motor puro, mapeados desde/hacia `Eslabón`/`Conexión` al entrar y salir del motor. Evita el problema de tener dos vocabularios para lo mismo.

**3. Escalera de evidencia E0-E3 — se adopta como etiqueta, no como mecanismo nuevo.** E0 es la evaluación exprés anónima (ya existe como `EvaluacionExpres`); E1 es el ciclo de pulso con varios responsables (ya existe). E2 (evidencia manual/CSV) y E3 (datos conectados) quedan documentados como visión, pero no se construyen hasta Incremento 4/5.

**4. Principios de copy/UX se adoptan ya, sin depender de qué tan sofisticado sea el motor.** Distinguir declarado/inferido/verificado, no prometer impacto garantizado, y mostrar siempre qué evidencia sustenta una conclusión y su limitación: son reglas de redacción y de UI, cuestan lo mismo bien hechas desde el día uno que mal hechas y corregidas después.

**5. El motor se construye por partes, no de una vez.** El pipeline determinístico (validar → normalizar → calcular → resultado inmutable, con `ruleVersion` adjunto) se construye desde el Incremento 1 como función pura y versionada, probada con tests de snapshot (misma entrada + misma regla = mismo resultado, byte a byte). Pero el resto del pipeline de las Secciones 7.2-7.6 del documento nuevo (criticidad/grafo, detección de contradicciones, cálculo de confianza multifactor) se trocea: cada subsistema se prueba aislado con sus propios fixtures antes de integrarse, y los que dependen de datos que el MVP todavía no tiene (varias personas respondiendo, CSV) se posponen a los incrementos donde esos datos existen.

**6. El mapa visual se pospone al Incremento 2.** El Incremento 1 usa una vista tabular del mismo modelo de datos (accesible por diseño, sin reinventar navegación por teclado ni contraste). El mapa interactivo con capas conmutables, ficha de detalle y leyenda accesible llega después, con una librería de grafos existente (React Flow es la recomendación técnica) en vez de un motor de layout propio.

**7. Las preguntas adaptativas se posponen al Incremento 2.** El Incremento 1 usa un cuestionario fijo y corto, para no romper RNF2 (menos de 5 minutos) — restricción que se aplica también a la evaluación exprés, no solo al ciclo de pulso registrado.

**8. Seguridad — minimización ya, controles pesados solo cuando la función que protegen exista.** Usar alias en vez de nombres reales de proveedores/clientes, y reglas estrictas de qué campos pueden entrar a un prompt de IA (si se usa IA para redactar texto, nunca para tocar puntuaciones): esto se aplica desde ya, sin costo. Análisis de malware y límites de archivo se posponen hasta que exista carga de CSV (Incremento 4) — no hay nada que proteger todavía.

**9. Monetización — tres hipótesis de ingreso distintas, ninguna se construye ahora.** La Fase 2 ya aprobada en `requirements.md` (publicidad de proveedores patrocinada), la Fase 2bis nueva del 2026-09-12 (suscripción por diagnóstico detallado: electrocardiograma completo + reporte exportable, ver Sección 10 de `requirements.md`) y la Fase 3 (agente de IA) se documentan como hipótesis separadas, todas posteriores al MVP.

## Hoja de ruta por incrementos

Reemplaza la tabla de 6 niveles del documento end-to-end por una versión ejecutable en solitario, alineada con la ruta de crecimiento ya aprobada en ADR-0001:

| Incremento | Contenido | Criterio de "listo" |
|---|---|---|
| **1 — Primer pulso** | RF1-RF18 de `requirements.md` tal como quedaron tras la quinta ronda de decisiones (Sección 12 de `requirements.md`): motor v1 que calcula salud/criticidad/dependencia/riesgo por separado por conexión con un único `ruleVersion` inmutable por resultado, índice de integración de la cadena (RF16), evaluación exprés con gate de dos niveles de presentación (resultado macro sin datos persistido de inmediato, resultado detallado a cambio de correo/nombre/empresa obligatorios y teléfono opcional) con control de abuso de desbloqueo (RF17) y minimización de datos de terceros (RF18), textos de explicación con plantillas fijas, cuestionario calibrado para pyme comercial (escala Likert 1-5 + No sé/No aplica) + nivel 1 de visualización (gauge/semáforo + barras, Sección 10 de `requirements.md`), e instrumentación mínima de uso (RNF9) | Una persona completa la evaluación exprés en menos de 5 minutos; ve al menos el resultado macro sin dar ningún dato; "no sé"/"no aplica" nunca da puntuación cero; mismo input + misma versión de reglas da el mismo resultado, incluido el orden de desempate de RF7, byte a byte (test de snapshot); un correo/teléfono con formato inválido no se persiste (RNF8); un segundo intento de desbloqueo con otro contacto no genera un nuevo desbloqueo válido (RF17); la prueba de aislamiento multi-tenant pasa con datos reales de las dos empresas piloto |
| **2 — Mapa y profundidad** | Mapa visual interactivo con capas por flujo, ficha de detalle por eslabón/conexión, preguntas adaptativas acotadas (nivel 2 de visualización, Sección 10 de `requirements.md`, para cuentas registradas y evaluación exprés detallada) | Las dos empresas piloto navegan el mapa y confirman/corrigen conexiones sin ayuda |
| **3 — Cerrar el ciclo** | Cuenta completa, responsable y fecha de seguimiento, nueva medición, comparación e historial | Al menos una piloto ejecuta la acción recomendada y registra una segunda medición comparable |
| **4 — Evidencia** | Invitación interáreas, detección de contradicciones, CSV opcional (con validación de esquema y límites), reporte exportable | — |
| **5 — Escala** | Integraciones selectivas, analítica temporal, biblioteca de mejora ampliada, riesgo probabilístico si hay datos suficientes | Solo si hay tracción real medida, según los triggers ya definidos en ADR-0001 (no antes) |
| **Monetización (fuera de los incrementos numerados, Fase 2bis de `requirements.md`)** | Electrocardiograma completo a detalle + flujo correcto de nodos + reporte exportable PDF/Word (nivel 3 de visualización, Sección 10 de `requirements.md`), solo para servicios de pago | Solo cuando exista un modelo de pago validado — no se construye en el MVP |

Cada incremento se da por terminado solo cuando pasa su propio criterio de "listo" — no hay fecha fija ni se amplía el alcance de un incremento mientras el anterior no esté cerrado (Fase 4 del prompt maestro: "no ampliar alcance silenciosamente").

## Plan de pruebas mínimo, no opcional, para el Incremento 1

Innegociable: la prueba de fuga entre tenants con datos reales de las dos empresas piloto simultáneas (ya definida en ADR-0001); pureza/determinismo del motor v1 verificada con snapshot tests, incluido el orden de desempate de RF7 cuando dos conexiones empatan en salud y criticidad (riesgo, dependencia, id como criterios sucesivos); manejo correcto de "no sé"/"no aplica" (un falso cero aquí engaña al usuario); que cada resultado quede grabado de forma inmutable junto con su `ruleVersion` único; que editar los datos de criticidad de una `Conexión` no altere retroactivamente un ciclo ya cerrado (RNF6); que un correo o teléfono con formato inválido se rechace antes de persistir (RNF8); y que un segundo intento de desbloqueo de RF13 con datos de contacto distintos nunca genere un nuevo desbloqueo válido (RF17). Puede esperar a incrementos posteriores: pruebas de contradicciones entre áreas (exige más de un respondiente, llega en el Incremento 4), pruebas sobre la escalera de evidencia E2/E3, y cualquier validación de "concordancia con revisión de especialistas" (Sección 13 del documento end-to-end), que es un proceso de validación continuo, no un gate de CI.

## Decisiones confirmadas por Alex (2026-09-12)

1. **Modelo de puntaje — se separan los 4 conceptos ya, desde el Incremento 1.** Alex decidió no seguir la recomendación de los 7 roles de mantener el eje único "grado de dependencia": el Incremento 1 calcula salud, criticidad, dependencia y riesgo por separado para cada conexión, tal como describe la Sección 4.2 del documento end-to-end. Para no romper RNF2 (cuestionario de menos de 5 minutos), los datos de criticidad (impacto, alternativa, tiempo tolerable, tiempo de recuperación) se declaran una sola vez al crear la conexión (RF3 actualizado), no en cada ciclo de pulso — solo la salud se pregunta en cada ciclo. Esto amplía el alcance del Incremento 1 respecto de lo que recomendaban los 7 roles, pero es una decisión explícita de Alex, no una ampliación silenciosa. Incorporado en `requirements.md` RF3/RF7 y Sección 9.
2. **Retención de datos de evaluación exprés — resuelta con un gate de dos niveles, no con un plazo de anonimización.** En vez de la propuesta original (anonimizar a los 90 días), Alex definió: el visitante ve un **resultado macro** sin dar ningún dato (RF12 actualizado); si quiere el **resultado detallado**, debe dejar datos de contacto — correo, nombre completo y empresa obligatorios, **teléfono opcional** (ajustado en la cuarta ronda, `requirements.md` Sección 11 punto 4, a pedido de Seguridad) — con aviso previo de para qué se usan y dos consentimientos separados sin premarcar (RF13 actualizado, RF14 nuevo). La vista macro no recoge datos personales, así que no hay nada que retener ni anonimizar. La vista detallada se guarda indefinidamente (mismo criterio que RNF6), porque el dato se entrega de forma deliberada y avisada, no de forma silenciosa. Para la evaluación que nunca llega a pedir el detalle, la quinta ronda (Sección 12 de `requirements.md`) sí fijó un plazo — 90 días para purgar cualquier identificador de sesión, indefinido para los puntajes agregados, que nunca fueron dato personal. Incorporado en `requirements.md` RF11-RF18, RNF7-RNF9 y Secciones 9, 11 y 12.
3. **Texto de explicación de resultados — plantillas fijas para el Incremento 1.** Confirmado, tal como recomendaron los 7 roles. Se evaluará IA para este texto más adelante, con datos reales de uso.
4. **Segmento inicial de calibración — pyme comercial (retail/distribución).** El cuestionario v1 y los pesos provisionales se calibran primero para una pyme que compra, almacena y distribuye/vende, sin producción propia.

Queda sin resolver, sin bloquear nada por defecto: Seguridad señaló que `requirements.md` ya aprobó abrir la evaluación exprés al público general desde el lanzamiento (RF11), y sugirió considerar, solo como opción a evaluar más adelante, un lanzamiento inicial limitado al círculo conocido de Alex antes de abrir a tráfico anónimo de internet, mientras no haya revisión jurídica formal. Esto no revierte lo ya aprobado — se sigue construyendo para apertura pública total salvo que Alex decida lo contrario.

**Ronda 3 (misma fecha, 2026-09-12).** Alex definió tres niveles de visualización del electrocardiograma escalonados por nivel de acceso — gratis (gráfico simple con puntos clave), cuenta registrada/evaluación detallada (mapa algo más detallado) y pago (electrocardiograma completo a detalle + flujo correcto de nodos + reporte exportable PDF/Word) — detallados en la Sección 10 de `requirements.md`. El nivel 1 entra al Incremento 1, el nivel 2 al Incremento 2 (ya planeado arriba), y el nivel 3 queda documentado como Fase 2bis de monetización, fuera del MVP.

## Consecuencias

`chainpulse_end_to_end.md` no se descarta ni se trata como la nueva especificación literal: queda como documento de visión y referencia de vocabulario/estructura para los incrementos 2 en adelante. `requirements.md` y ADR-0001 siguen vigentes tal como fueron aprobados; este ADR-0002 los complementa con la reconciliación de conflictos y la hoja de ruta, sin reabrir lo ya decidido salvo en los 4 puntos listados arriba.

## Estado final

Estado: **Aceptado** — las 4 decisiones necesarias para el Incremento 1 quedaron confirmadas por Alex el 2026-09-12 (sección anterior), y la cuarta y quinta ronda de análisis multi-rol (`requirements.md`, Secciones 11 y 12) cerraron los pendientes de arquitectura que este ADR había dejado abiertos (estructura de `ruleVersion`, gate macro/detalle como presentación, campos de tipo de flujo/estado, valores numéricos de calibración). El Incremento 1 (RF1-RF18, RNF1-RNF9) queda listo para construirse (Fase 4 del prompt maestro) con las dos empresas piloto; abrir la evaluación exprés a tráfico público general queda condicionado a la revisión legal ya señalada arriba como pendiente, no a nada técnico.
