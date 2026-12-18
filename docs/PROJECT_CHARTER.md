# Carta Fundacional de ChainPulse

**Estado:** vigente · **Versión:** 1.0 · **Fecha de adopción:** 2026-12-18
**Autoridad:** Alex Santamaría (propietario del proyecto)
**Alcance:** este documento aplica a todo el repositorio ChainPulse — código, documentación,
arquitectura, alcance funcional y decisiones comerciales — y es de consulta obligatoria antes de
cualquier tarea de desarrollo, ya sea ejecutada por una persona o por un agente de IA (Claude,
Codex, o cualquier otro).

Ningún desarrollador ni agente puede modificar unilateralmente los objetivos estratégicos aquí
definidos, ni ampliar el alcance autorizado, sin aprobación expresa del propietario del proyecto.

---

## 1. Propósito fundamental

ChainPulse existe para ayudar a las organizaciones a comprender su cadena de suministro,
identificar sus brechas de coordinación e integración, visualizar sus problemas y tomar mejores
decisiones respaldadas por información.

**La tecnología es el medio, no el propósito.**

## 2. Objetivo estratégico

Construir una plataforma de diagnóstico e inteligencia de cadenas de suministro que sea sencilla
de utilizar, confiable, escalable, segura y económicamente sostenible.

ChainPulse debe mantener **una sola propuesta de valor**, **un modelo de negocio coherente** y
**una estrategia de crecimiento unificada**.

## 3. Principios no negociables

1. Simplicidad para el usuario.
2. Rigurosidad en la metodología.
3. Utilidad práctica de los resultados.
4. Protección de la información.
5. Calidad y confiabilidad de los datos.
6. Sostenibilidad económica.
7. Escalabilidad sin sobreingeniería.
8. Respeto a la arquitectura y alcance aprobados.
9. Mejora continua respaldada por evidencia.
10. Evaluación del impacto financiero de las decisiones.

## 4. Alcance autorizado actualmente

Completar exclusivamente los **Incrementos 1 al 6** del plan original (ver `MVP-DEFINITIVO.md` y
`PLAN-DE-TRABAJO.md`).

Posteriormente, realizar pruebas funcionales, técnicas, de seguridad, rendimiento, experiencia de
usuario y validación con empresas reales.

El **Incremento 7** y su estrategia de monetización futura (Market Signals / Market Directory /
Market Prices / Market Connect — ver `chainpulse/vision-monetizacion-incremento7-2026-12-18.md` y
el documento de referencia `ChainPulse_Market_Intelligence_Estrategia_Monetizacion_Futura.docx` en
el proyecto de Claude) quedan reservados para una segunda etapa, **sujeta a autorización expresa
del propietario del proyecto**. Mientras no se autorice: no escribir código del Incremento 7, no
cambiar arquitectura para anticiparlo, no habilitar nuevos consentimientos comerciales, no iniciar
comercialización alguna.

## 5. Filosofía de desarrollo

No se deben agregar funcionalidades simplemente porque técnicamente sea posible hacerlo.

Antes de proponer cualquier cambio, debe justificarse:

- Qué problema resuelve.
- Qué valor aporta al usuario.
- Cómo fortalece la propuesta de valor.
- Qué complejidad añade.
- Cuál es su impacto tecnológico y financiero.
- Qué evidencia demuestra su necesidad.

**Si una mejora no aporta valor suficiente, no debe incorporarse.**

## 6. Infraestructura y rendimiento

Mantener la infraestructura original mientras sea adecuada para las necesidades reales del
producto. Identificar y medir los cuellos de botella antes de ampliar recursos, contratar
servicios adicionales o modificar la arquitectura. Priorizar optimización, estabilidad, seguridad,
mantenibilidad y control de costos.

Este principio es consistente con la decisión ya tomada de descartar el pivote a arquitectura
Local-First propuesto en las especificaciones V3/V4 — ver
`chainpulse/decision-arquitectura-descartar-local-first-2026-12-18.md`.

## 7. Calidad y control de cambios

No desactivar controles de calidad para acelerar entregas (Husky, lint, typecheck, pruebas de
integración, build).

Toda modificación relevante de arquitectura, metodología, fórmulas, tratamiento de datos o alcance
deberá contar con justificación, evaluación de impacto y aprobación del propietario del proyecto.

## 8. Estrategia de crecimiento

La secuencia estratégica de ChainPulse es:

**Construir → Estabilizar → Validar → Aprender → Ajustar → Escalar → Monetizar.**

La monetización futura deberá fundamentarse en el valor real generado, la confianza de los
usuarios y el tratamiento legítimo y autorizado de la información.

## 9. Persistencia documental

Estos principios se conservan en este documento (`docs/PROJECT_CHARTER.md`), versionado en
GitHub igual que el resto del repositorio. `AGENTS.md` establece la obligación de consultar esta
carta antes de iniciar cualquier tarea de desarrollo, y el `README.md` referencia este documento de
forma visible. Ningún desarrollador o agente puede modificar unilateralmente los objetivos
estratégicos aquí definidos ni ampliar el alcance autorizado de la Sección 4.

---

### Procedencia

Este documento consolida decisiones y criterios ya adoptados a lo largo del desarrollo de
ChainPulse, documentados individualmente en `chainpulse/` (proyecto de Claude) y en este
repositorio. No introduce alcance nuevo ni cambia ninguna decisión previa — es la versión
permanente, dentro del repositorio, de principios que ya regían el trabajo. Entre las fuentes
relevantes:

- `MVP-DEFINITIVO.md`, `PLAN-DE-TRABAJO.md`, `requirements.md` — alcance y requisitos originales.
- `docs/ADR/` — decisiones de arquitectura ya tomadas (0001 a 0006).
- `chainpulse/decision-arquitectura-descartar-local-first-2026-12-18.md` — decisión de mantener la
  arquitectura actual frente a la propuesta Local-First.
- `chainpulse/vision-monetizacion-incremento7-2026-12-18.md` y
  `chainpulse/revision-cumplimiento-documento-market-intelligence-2026-12-18.md` — alcance diferido
  del Incremento 7 y verificación de cumplimiento.
- `docs/engineering/matriz-individual-209-casillas-*.md` (versión vigente más reciente) — estado de
  avance real, auditado con evidencia.

Cualquier cambio a esta carta requiere la misma aprobación expresa que exige la Sección 7 para
cualquier otra modificación relevante de alcance o metodología.
