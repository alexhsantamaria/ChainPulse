# ChainPulse

> Trabajo de Fin de Máster — BigSchool
> Alumno: Alex Santamaria · Repositorio: https://github.com/alexhsantamaria/ChainPulse · Producción: https://chain-pulse-steel.vercel.app

> **[Carta Fundacional del proyecto](./docs/PROJECT_CHARTER.md)** — propósito, principios no negociables y alcance autorizado. Lectura obligatoria antes de cualquier cambio funcional, técnico, arquitectónico o comercial.

ChainPulse es un SaaS multi-empresa de diagnóstico de cadenas de suministro: detecta dónde existe descoordinación entre los eslabones de una cadena (áreas, procesos, proveedores), identifica cuál es el eslabón más débil y recomienda qué mejorar primero, con seguimiento de avance en el tiempo.

## 1. Descripción general

La tesis del producto es que una cadena de suministro solo tiene éxito si está verdaderamente integrada — no basta con que cada área funcione bien por separado. Por eso ChainPulse mide la coordinación *entre* eslabones, no el desempeño aislado de cada uno: combina dos fuentes de información que casi nunca se recogen juntas en la práctica — los datos estructurales de cada conexión (impacto sobre la promesa al cliente, si existe alternativa, tiempo tolerable y tiempo de recuperación) y la percepción periódica de las personas que trabajan en cada punto de la cadena, capturada con un cuestionario breve y recurrente.

El eslabón o los eslabones más débiles se identifican con una frontera de Pareto entre salud y criticidad (nunca se fuerza un único ganador cuando hay más de un candidato genuinamente empatado), y sobre ese resultado el sistema arma una recomendación priorizada. La captura de datos está descentralizada por diseño — cada responsable de área contesta desde su propia cuenta, sin ver ni editar lo de otro eslabón — y los resultados de cada ciclo quedan inmutables una vez cerrados.

El producto ofrece dos puertas de entrada: una **evaluación exprés pública**, gratuita y sin necesidad de cuenta, que da un diagnóstico en minutos a partir de siete preguntas estandarizadas; y una **cuenta completa**, pensada para una organización que quiere medir su cadena de forma recurrente con varios responsables y un historial comparable en el tiempo. El alcance es deliberadamente genérico por sector (manufactura, retail, logística, agroindustria), calibrado inicialmente sobre el perfil de una pyme comercial de retail/distribución.

Con honestidad: para los indicadores operativos puros (OTIF, Fill Rate, Stockout, lead time) la matemática — ratios y promedios — es la misma que podría escribirse en una hoja de cálculo. La ventaja real del producto está en el motor de diagnóstico de coordinación (salud/criticidad/riesgo/eslabón más débil/índice de integración) y en el flujo de captura descentralizada y periódica que lo alimenta.

## 2. Stack tecnológico

| Capa | Tecnología | Motivo |
|---|---|---|
| Framework y lenguaje | Next.js 15 + TypeScript, monolito full-stack | Un solo lenguaje de punta a punta, despliegue simple, arquitectura pensada para un desarrollador solo (ver `docs/ADR/0001-arquitectura-inicial.md`) |
| UI | React 19, Tailwind CSS 4, `@xyflow/react` (React Flow) para el mapa interactivo de cadena | — |
| Base de datos | PostgreSQL gestionado en Neon, vía Prisma ORM 6 | Aislamiento multi-tenant por fila (`empresaId`) más Row-Level Security de Postgres como segunda capa independiente ("cinturón y tirantes") |
| Autenticación | Auth.js v5 (credenciales), hash Argon2id (`@node-rs/argon2`), MFA por TOTP, JWT firmados (`jose`) para invitaciones y recuperación de contraseña sin tablas adicionales | Ver `docs/ADR/0003-autenticacion.md` |
| Procesamiento en segundo plano | `pg-boss` (cola de trabajos nativa sobre el mismo Postgres), consumida por una ruta HTTP corta, nunca un proceso persistente | Vercel no mantiene procesos de larga duración entre invocaciones (ver `docs/ADR/0004-cola-de-jobs.md`) |
| Programación de tareas | Vercel Cron (diario) + workflow de GitHub Actions cada 15 minutos como respaldo | Redundancia barata para tareas que no exigen tiempo real |
| Correo saliente | Resend | Invitaciones, recuperación de contraseña, notificación de apertura de ciclo |
| Almacenamiento de archivos | Cloudflare R2 (`@aws-sdk/client-s3`, API compatible S3), con cifrado de aplicación AES-256-GCM propio sobre el cifrado en reposo de R2 | Protege ante una credencial de API filtrada o un bucket mal configurado (ver `docs/ADR/0006-cifrado-r2.md`) |
| Validación | Zod | Validación de esquemas en API y formularios |
| Observabilidad y calidad | Sentry (errores en producción), Vitest + Testing Library (pruebas unitarias e integración), ESLint, Husky (pre-commit), GitHub Actions (CI) | — |
| Hosting | Vercel, plan Hobby | Presupuesto de infraestructura ~US$0/mes mientras el producto no tiene clientes de pago |

El motor de diagnóstico (salud, criticidad, riesgo, eslabón más débil, índice de integración, recomendación) está escrito como funciones puras en `src/engine/`, sin dependencia de Prisma ni de Next.js — se puede probar de forma aislada y no se reescribe si el producto migrara de framework o base de datos.

## 3. Instalación y ejecución

```bash
git clone https://github.com/alexhsantamaria/ChainPulse.git
cd ChainPulse
npm install               # dispara "postinstall": prisma generate (necesita acceso real a internet)
cp .env.example .env      # completar las variables (ver detalle abajo)
npm run typecheck         # tsc --noEmit
npm run lint               # eslint .
npm run test               # vitest run — pruebas unitarias, sin base de datos
npm run dev                 # Next.js en http://localhost:3000
```

**Variables de entorno** (`.env`, no versionado — plantilla anotada completa en `.env.example`): conexión a PostgreSQL (`DATABASE_URL`, `SEED_DATABASE_URL`, `SHADOW_DATABASE_URL` para migraciones), secretos de Auth.js (`NEXTAUTH_SECRET`/`AUTH_SECRET`, `NEXTAUTH_URL`/`AUTH_URL`), secretos propios de la app (`HUELLA_ORIGEN_SALT`, `CRON_SECRET`, `INVESTIGACION_ORG_HMAC_SECRET`, `AUTH_PLATAFORMA_SECRET`), correo (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`), almacenamiento (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, más las claves de cifrado de aplicación `R2_ENCRYPTION_KEY_*`) y observabilidad (`SENTRY_DSN`, opcional para desarrollo). Sin una base Postgres real, `npm run dev` levanta pero las rutas que tocan base de datos fallan — para una prueba funcional completa hace falta una base Postgres (Neon u otra) con `prisma/rls.sql` aplicado.

Para correr las pruebas de integración (necesitan una base real) y las migraciones: `npm run prisma:migrate`, `npm run test:integration`.

**Nota sobre el entorno de desarrollo de este proyecto en particular:** se construyó con asistencia de Claude (Anthropic) trabajando en un entorno sandbox sin acceso a `binaries.prisma.sh`, así que la validación final contra una base de datos real y `prisma generate` completo se corrió siempre en una máquina Windows aparte — ver el historial detallado en [`docs/engineering/HISTORIAL-DESARROLLO.md`](./docs/engineering/HISTORIAL-DESARROLLO.md). En una máquina con acceso normal a internet, `npm install` genera el cliente de Prisma completo sin pasos adicionales.

## 4. Estructura del proyecto

```
ChainPulse/
├── src/
│   ├── app/                  # Rutas de Next.js (App Router)
│   │   ├── api/               # Endpoints: auth, cadenas, ciclos, conexiones, consultas,
│   │   │                      # eslabones, incidentes, invitaciones, kpis, plataforma,
│   │   │                      # public (evaluación exprés), research, mfa...
│   │   ├── dashboard/          # Cuenta completa: eslabones, conexiones, ciclos, kpis, cadenas, métricas
│   │   ├── evaluacion/         # Evaluación exprés pública (sin cuenta)
│   │   ├── invitacion-cadena/  # Participación multi-rol sobre una Cadena
│   │   ├── login / registro / recuperar-contrasena / activar-mfa
│   │   └── plataforma/         # Administración interna (no es para el cliente final)
│   ├── engine/                # Motores de cálculo puros, sin Prisma ni Next.js
│   │   ├── v2/                  # Motor de la evaluación exprés (5 dimensiones)
│   │   ├── kpis/                 # 10 KPIs operativos (OTIF, Fill Rate, Stockout, lead time...)
│   │   ├── cadena/                # Comparación multi-rol
│   │   └── salud.ts, criticidad.ts, riesgo.ts, eslabonMasDebil.ts, indiceIntegracion.ts, recomendacion.ts
│   ├── infra/                 # Infraestructura: auth, ciclos, conexiones, kpis, mapa, jobs,
│   │                          # rate limiting, storage (R2), investigación, email...
│   ├── domain/                 # Tipos, validaciones y reglas de dominio puras
│   ├── lib/                    # Utilidades compartidas
│   ├── auth.ts / auth.config.ts / middleware.ts
├── prisma/
│   ├── schema.prisma           # Modelo de datos completo
│   ├── rls.sql                  # Políticas de Row-Level Security (aislamiento multi-tenant)
│   ├── migrations/               # Migraciones versionadas
│   └── seed*.ts                 # Semillas de datos (cuenta de prueba, catálogo de KPIs, cuestionario v2)
├── docs/
│   ├── ADR/                    # Decisiones de arquitectura (0001-0006)
│   ├── engineering/              # Auditorías, diseño, deuda técnica, historial de desarrollo
│   ├── architecture/ / operations/
│   └── PATRONES.md
├── scripts/                   # Scripts operativos (jobs, migraciones de datos, diagnóstico R2...)
├── requirements.md             # Requisitos funcionales/no funcionales, actores, criterios de aceptación
├── MVP-DEFINITIVO.md            # Alcance del MVP, incrementos 1-7
├── PLAN-DE-TRABAJO.md            # Plan de trabajo detallado por incremento
└── vitest.config.ts / vitest.integration.config.ts
```

## 5. Funcionalidades principales

### Evaluación exprés pública (`/evaluacion`)

Siete preguntas fijas (Q1 declara la "promesa" al cliente entre ocho opciones; Q2-Q7 exploran alineación, coordinación, integración, evidencia y resiliencia; "no lo sé" es siempre una respuesta válida, nunca la peor opción). Arroja cinco hallazgos categóricos — uno por dimensión — reordenados según cuál amenaza más directamente la promesa declarada. El resultado macro se ve sin dar ningún dato de contacto; el detalle completo pide correo/nombre/empresa y un consentimiento de uso diagnóstico — ese correo no envía nada por mail, solo desbloquea el detalle en pantalla de inmediato.

### Cuenta completa (`/dashboard`)

- **Eslabones**: declarar cada área, proceso o proveedor externo de la cadena.
- **Conexiones**: declarar la dependencia entre dos eslabones y 5 datos de criticidad (grado de dependencia, impacto, alternativa, tiempo tolerable, tiempo de recuperación), opcionales al guardar.
- **Ciclos de pulso**: el corazón del diagnóstico recurrente. Un administrador abre un ciclo, cada responsable contesta en escala Likert 1-5 ("no sé"/"no aplica" válidos) sobre las conexiones de su eslabón. Al cerrar el ciclo se calcula salud, riesgo, el o los eslabones más débiles (frontera de Pareto), el índice de integración, la cobertura de respuesta, una recomendación priorizada y, si hay más de un ciclo, la tendencia en el tiempo.
- **Cadenas (mapa)**: delimita el alcance de una evaluación concreta (producto/servicio + período), con su propio mapa interactivo de nodos y conexiones — admite varios tipos de flujo simultáneos por conexión (producto/servicio, información, dinero, decisión, devolución).
- **Consultas**: seis preguntas de negocio fijas, respondidas de forma determinista contra los datos reales ya cargados.
- **Métricas** (solo administrador): tiempo real de completar el cuestionario de pulso vs. el objetivo de 5 minutos, y cuántas recomendaciones se marcaron como ejecutadas.
- **KPIs operativos** — 9 módulos independientes (OTIF, Fill Rate, OTIF Proveedor, Stockout, Lead time, Variabilidad de lead time, Tiempo de detección, Tiempo de decisión, Tiempo de recuperación): en todos los casos, un dato de cierre faltante se excluye del cálculo con motivo explícito, nunca se convierte en cero.
- **Cobertura** (importación CSV): el único KPI que se carga por archivo — mapeo de columnas asistido, cálculo de días de cobertura por SKU+ubicación+fecha, con manejo explícito de duplicados y conflictos.

### Módulos internos de plataforma (no para el cliente final)

Curaduría de preguntas sugeridas por los propios usuarios, acceso de investigador a datasets ya anonimizados, y versionado de cuestionarios para no romper la comparabilidad de resultados ya cerrados.

### Seguridad

Aislamiento multi-tenant en dos capas independientes (filtro a nivel de aplicación + RLS de Postgres), autenticación con hash Argon2id y MFA por TOTP para administradores, invitaciones y recuperación de contraseña sin tablas adicionales (JWT firmados de un solo uso), rate limiting nativo en Postgres, y una suite de pruebas de integración dedicada a probar el aislamiento entre empresas con datos reales.

### Lo que todavía no está construido

Market Signals (venta de agregados de mercado anonimizados) está aprobado en el plan de producto pero con 0% de avance real. Tampoco existen todavía integraciones con ERP de terceros, roles más granulares que Administrador/Responsable, recomendaciones basadas en IA, aplicación móvil nativa, ni ningún modelo de cobro.

## 6. Despliegue

En producción desde el 16 de septiembre de 2026: **https://chain-pulse-steel.vercel.app** (Vercel, plan Hobby, auto-despliegue desde `main`).

## 7. Documentación adicional

- [`docs/PROJECT_CHARTER.md`](./docs/PROJECT_CHARTER.md) — Carta Fundacional: propósito, principios no negociables, alcance autorizado y filosofía de desarrollo.
- [`requirements.md`](./requirements.md) — actores, requisitos funcionales/no funcionales, criterios de aceptación.
- [`MVP-DEFINITIVO.md`](./MVP-DEFINITIVO.md) — alcance del MVP completo, incrementos 1 a 7.
- [`PLAN-DE-TRABAJO.md`](./PLAN-DE-TRABAJO.md) — plan de trabajo detallado por incremento.
- [`docs/ADR/`](./docs/ADR/) — decisiones de arquitectura (stack, autenticación, cola de jobs, cifrado R2).
- [`docs/engineering/HISTORIAL-DESARROLLO.md`](./docs/engineering/HISTORIAL-DESARROLLO.md) — bitácora detallada de construcción, sesión por sesión, con bugs reales encontrados y corregidos (el contenido narrativo que antes vivía en este README).
- [`docs/engineering/mandato-integracion-funcional-simplificacion-ux-2026-12-18.md`](./docs/engineering/mandato-integracion-funcional-simplificacion-ux-2026-12-18.md) — mandato de reorganización en 4 módulos (Mi diagnóstico/Mi cadena/Mis indicadores/Mis mejoras). Documentado, pendiente de autorización de implementación.
