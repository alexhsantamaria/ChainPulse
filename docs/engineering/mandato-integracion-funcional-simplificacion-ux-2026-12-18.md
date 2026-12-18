# ChainPulse — Mandato de integración funcional y simplificación de la experiencia de usuario (2026-12-18)

**Estado: documentado, NO autorizado para implementación.** Esta especificación constituye, en sus propias palabras (Sección 16), "el diseño objetivo de integración funcional" — su implementación debe aprobarse por separado, después de revisar su compatibilidad con el cierre de los Incrementos 1 al 6, que sigue siendo la prioridad del proyecto. Nada de este documento autoriza, por sí mismo, tocar código, schema o arquitectura.

**Relación con trabajo previo:** la Sección 4.1 ("Construcción guiada") y 4.2-4.3 (vistas intercambiables, semáforo visual) retoman y amplían la propuesta "Modelo operativo integrado y construcción guiada" ya revisada el mismo día contra el código real — ver `chainpulse/revision-compatibilidad-modelo-operativo-integrado-2026-12-18.md` en el proyecto de Claude. Esta revisión sigue vigente: confirma qué ya existe y es reutilizable (`ConexionCadena`+`FlujoConexionCadena` ya soporta múltiples tipos de flujo por conexión, base de las 6 vistas de este mandato), qué existe con un propósito distinto (`HallazgoCadena` actual no es el "hallazgo operativo" que describen las Secciones 3 y 4.6 de este mandato) y qué falta construir desde cero (criticidad por tipo de flujo, entidad de hallazgo operativo, asistente guiado). La Sección 7 de este mandato reafirma la decisión ya registrada de descartar una migración a arquitectura Local-First (ver `chainpulse/decision-arquitectura-descartar-local-first-2026-12-18.md`).

---

## 1. Objetivo principal

ChainPulse debe consolidarse como una plataforma de diagnóstico e inteligencia de cadenas de suministro, sencilla de utilizar, confiable, segura, escalable y económicamente sostenible.

Debemos mantener una sola propuesta de valor, un modelo de negocio coherente y una estrategia de crecimiento unificada.

El usuario debe poder comprender, visualizar, medir y mejorar su cadena de suministro sin enfrentarse a una plataforma compleja ni tener conocimientos técnicos especializados.

## 2. Estructura funcional obligatoria

Mantener los cuatro módulos principales definidos en la especificación V4:

1. Mi diagnóstico.
2. Mi cadena.
3. Mis indicadores.
4. Mis mejoras.

Todas las funcionalidades destinadas al usuario deben organizarse dentro de estos cuatro módulos.

Los incrementos representan etapas de desarrollo del software, no módulos independientes que deban aparecer en el menú del cliente.

No eliminar funcionalidades existentes, fórmulas, cálculos, evidencias, validaciones ni requisitos previamente aprobados por el hecho de reorganizar la interfaz.

## 3. Mi diagnóstico

**Objetivo: ayudar al usuario a comprender qué está fallando en su cadena de suministro.**

Este módulo deberá integrar, según las funcionalidades existentes y el alcance aprobado:

- Evaluación exprés y sus resultados.
- Diagnóstico detallado.
- Pulsos y ciclos de evaluación.
- Evaluaciones por áreas o perspectivas.
- Hallazgos.
- Brechas de coordinación e integración.
- Riesgos y criticidad.
- Evidencias.
- Consultas de diagnóstico.
- Comparación de resultados.
- Priorización de problemas.
- Evolución de las evaluaciones cuando exista información comparable.

El resultado debe ser comprensible tanto para un especialista en SCM como para un gerente general.

Los hallazgos deberán mantener su relación con los nodos, conexiones, indicadores y períodos correspondientes.

No inventar puntuaciones, causas, consecuencias o conclusiones cuando la información sea insuficiente.

## 4. Mi cadena

**Objetivo: visualizar cómo funciona la cadena de suministro y dónde existen oportunidades de mejora.**

Este módulo deberá integrar todas las funcionalidades existentes relacionadas con:

- Cadenas de suministro.
- Nodos.
- Eslabones.
- Áreas.
- Procesos.
- Instalaciones.
- Organizaciones internas y externas.
- Sistemas.
- Responsables de decisiones.
- Conexiones.
- Flujos.
- Dependencias.
- Hallazgos asociados.

### 4.1 Construcción guiada

La experiencia principal propuesta deberá permitir que el usuario construya su cadena respondiendo preguntas sencillas, en lugar de tener que dibujarla manualmente desde un lienzo vacío.

Las preguntas deberán adaptarse al tipo y complejidad de la organización.

Se deberán ofrecer dos modalidades:

- **Modelo básico:** preguntas esenciales, construcción rápida y diagnóstico preliminar.
- **Modelo detallado:** mayor profundidad, información adicional y edición mediante el lienzo existente.

Ambos modelos serán gratuitos y el usuario decidirá hasta dónde desea profundizar.

El modelo detallado deberá reutilizar toda la información del modelo básico, sin solicitar nuevamente datos ya ingresados.

El lienzo actual deberá conservarse como herramienta de edición avanzada, aprovechando el trabajo realizado.

### 4.2 Representaciones gráficas

A partir de un único modelo de datos deberán generarse seis vistas:

1. Modelo operativo general.
2. Flujo de información.
3. Flujo de producto o servicio.
4. Flujo de dinero.
5. Flujo de decisiones.
6. Flujo de devoluciones y logística inversa.

Estas vistas no deben convertirse en módulos independientes ni almacenar copias duplicadas de la cadena.

El usuario podrá seleccionar la perspectiva que desea analizar.

### 4.3 Identificación visual de problemas

Los mapas deberán permitir visualizar, cuando exista información suficiente:

- Cuellos de botella.
- Retrasos.
- Restricciones de capacidad.
- Deficiencias de comunicación.
- Duplicidad de información.
- Reprocesos.
- Dependencias críticas.
- Problemas de coordinación.
- Vulnerabilidades.
- Pérdidas operativas y financieras.

Utilizar una clasificación visual consistente:

- Verde: cumplimiento del criterio evaluado.
- Amarillo: desviación o vulnerabilidad identificada.
- Rojo: brecha crítica según la metodología aprobada.
- Gris: información insuficiente o no evaluada.

Diferenciar la criticidad potencial de una conexión de un problema efectivamente observado.

Cada alerta deberá explicar su causa, fuente de información, fecha y nivel de evidencia disponible.

## 5. Mis indicadores

**Objetivo: medir el desempeño de la cadena y comprender su impacto operacional y financiero.**

Integrar el catálogo de indicadores y motores de cálculo existentes, respetando sus fórmulas, unidades, períodos y reglas de validación.

Organizar conceptualmente los indicadores en:

- Servicio al cliente.
- Inventarios.
- Abastecimiento.
- Eficiencia operativa.
- Productividad.
- Capacidad.
- Transporte y distribución.
- Costos y desempeño financiero.
- Sostenibilidad.

Esta agrupación no autoriza automáticamente la creación de nuevos indicadores.

Los indicadores deberán poder vincularse con la cadena completa, un nodo, un proceso o una conexión, según corresponda.

Reutilizar los datos ingresados en otros módulos cuando sean compatibles con los requisitos de cálculo.

No confundir ausencia de información con valor cero.

No presentar estimaciones financieras como resultados reales.

## 6. Mis mejoras

**Objetivo: transformar los problemas identificados en decisiones y acciones verificables.**

Integrar las funcionalidades existentes relacionadas con recomendaciones, consultas, decisiones y seguimiento de acciones.

Cada acción deberá poder relacionarse con:

- Hallazgo de origen.
- Nodo o conexión afectada.
- Problema identificado.
- Evidencia disponible.
- Acción propuesta.
- Responsable o rol.
- Prioridad.
- Fecha objetivo.
- Estado.
- Indicador asociado.
- Resultado obtenido.
- Impacto financiero, cuando exista información suficiente.

La acción no deberá duplicarse por aparecer en diferentes módulos.

El usuario deberá poder comprender qué problema intenta resolver, cómo ejecutará la mejora y cómo comprobará posteriormente su resultado.

Mantener separadas las recomendaciones, las acciones elegidas, las acciones ejecutadas y los resultados verificados.

## 7. Modelo único de datos

Los cuatro módulos deberán trabajar sobre una misma representación lógica de la cadena de suministro.

Reutilizar las entidades, relaciones y motores existentes siempre que sean compatibles.

El modelo deberá mantener referencias consistentes entre:

- Cadenas.
- Nodos.
- Conexiones.
- Tipos de flujo.
- Evaluaciones.
- Hallazgos.
- Indicadores.
- Recomendaciones.
- Acciones.
- Resultados.

Ejemplo:

Una brecha de información identificada en Mi diagnóstico debe poder visualizarse en Mi cadena, relacionarse con indicadores de desempeño en Mis indicadores y convertirse en una acción dentro de Mis mejoras.

No debemos pedir al usuario que ingrese cuatro veces la misma información.

Las modificaciones deberán mantener la integridad de las referencias, el aislamiento entre organizaciones y la trazabilidad histórica.

La reorganización funcional no autoriza por sí misma un cambio del modelo de persistencia, una migración a arquitectura Local-First ni la creación de nuevas tablas o servicios.

## 8. Experiencia pública y acceso

La evaluación exprés deberá continuar como experiencia pública, permitiendo conocer sus resultados sin exigir registro cuando así lo establece el diseño aprobado.

El acceso a los cuatro módulos del espacio de trabajo se realizará mediante registro, respetando las decisiones de producto autorizadas.

Las funcionalidades permanecerán gratuitas durante esta etapa, sujetas a la capacidad operativa disponible.

No implementar pagos, suscripciones, bloqueos comerciales ni mecanismos para obligar al usuario a entregar información innecesaria.

Mantener las reglas de privacidad, almacenamiento, consentimiento y acceso vigentes. Cualquier modificación de estas reglas deberá aprobarse por separado.

## 9. Administración e investigación

Las funcionalidades administrativas y de investigación del Incremento 6 deberán permanecer como espacios internos restringidos.

No deben convertirse en módulos visibles para el cliente.

Conservar:

- Administración de usuarios y permisos.
- Gestión metodológica.
- Catálogos.
- Versiones.
- Consentimientos.
- Investigación autorizada.
- Reglas de anonimización.
- Auditoría y trazabilidad.
- Controles de calidad de los datos.

La información privada de las organizaciones no deberá utilizarse para investigación, publicación o comercialización fuera del alcance autorizado.

## 10. Incrementos futuros

El Incremento 7, ChainPulse Market Intelligence, queda reservado para una futura fase comercial:

- Market Signals.
- Market Directory.
- Market Prices.
- Market Connect.

El Incremento 8, ChainPulse Knowledge Hub, queda reservado para una futura fase de posicionamiento y conocimiento:

- Papers.
- Investigaciones.
- Artículos.
- Entrevistas.
- Casos de estudio.
- Guías.
- Informes especializados.

Por el momento, estos incrementos deberán permanecer únicamente documentados. No se autoriza su construcción ni modificaciones preventivas de infraestructura para soportarlos.

## 11. Matriz de correspondencia obligatoria

Antes de modificar el software, realizar un inventario completo del proyecto actual y elaborar una matriz que incluya:

- Incremento y requisito original.
- Funcionalidad existente.
- Estado real de implementación.
- Pantalla, ruta o componente.
- Archivos y motores relacionados.
- Entidades de datos y dependencias.
- Módulo de destino.
- Decisión de conservar, reutilizar, reorganizar o ajustar.
- Justificación del cambio.
- Impacto técnico y funcional.
- Riesgos.
- Pruebas necesarias.
- Necesidad de aprobación previa.

Ninguna funcionalidad deberá quedar sin clasificación.

Identificar expresamente los requisitos pendientes de los Incrementos 1 al 6. No declarar un requisito completado simplemente porque su pantalla cambió de ubicación.

## 12. Simplificación de la experiencia de usuario

El usuario debe encontrar únicamente cuatro módulos principales dentro de su espacio de trabajo.

Las funcionalidades adicionales deberán organizarse mediante pestañas, filtros, secciones desplegables o acciones contextuales, según corresponda.

Evitar:

- Menús redundantes.
- Formularios extensos.
- Pantallas duplicadas.
- Indicadores innecesarios.
- Terminología técnica difícil de comprender.
- Información visual excesiva.
- Solicitud repetida de datos.
- Configuraciones obligatorias que retrasen la entrega de valor.

Mostrar primero los resultados esenciales y permitir que el usuario profundice voluntariamente.

Los cambios deberán validarse con usuarios reales, no únicamente desde la perspectiva del desarrollador.

## 13. Arquitectura infraestructura y rendimiento

Mantener inicialmente la infraestructura y el stack tecnológico existentes.

Priorizar:

- Reutilización de componentes.
- Optimización de consultas.
- Reducción de cargas innecesarias.
- Renderizado eficiente de mapas.
- Seguridad y aislamiento.
- Mantenibilidad.
- Control de deuda técnica.
- Control de costos.
- Capacidad de crecimiento.

No contratar infraestructura adicional ni incorporar nuevas dependencias sin justificar la necesidad mediante mediciones.

Antes de proponer una modificación arquitectónica, presentar el problema identificado, su evidencia, alternativas, esfuerzo, riesgos y costos.

## 14. Pruebas y criterios de aceptación

La reorganización deberá comprobar que:

1. Las funcionalidades originales continúan operativas.
2. Los cuatro módulos son accesibles y comprensibles.
3. Los resultados y fórmulas no han cambiado sin autorización.
4. Los mapas existentes no pierden información.
5. Las diferentes vistas utilizan la misma fuente de datos.
6. Los hallazgos, indicadores y acciones mantienen sus relaciones.
7. No existen duplicidades de información.
8. El modelo detallado reutiliza los datos del modelo básico.
9. Los colores y alertas responden a criterios verificables.
10. Se mantienen los permisos y controles de privacidad.
11. No se producen regresiones significativas de rendimiento.
12. La experiencia funciona correctamente en los dispositivos aprobados.
13. Los controles de lint, typecheck, build y pruebas automatizadas funcionan correctamente.
14. Existe un procedimiento de reversión ante problemas.
15. Se mantienen la trazabilidad y el historial del proyecto.

Utilizar el diagnóstico empresarial generado hoy como caso de referencia, con datos autorizados o sintéticos, para comprobar que los hallazgos relevantes pueden representarse dentro de la nueva organización funcional.

## 15. Entregables previos a la implementación

Antes de comenzar cualquier modificación, presentar:

1. Inventario completo de funcionalidades.
2. Matriz de transición hacia los cuatro módulos.
3. Propuesta visual de navegación.
4. Diseño de la experiencia básica y detallada de Mi cadena.
5. Diagrama de integración de los cuatro módulos.
6. Evaluación del modelo de datos existente.
7. Análisis de impacto tecnológico y financiero.
8. Requisitos originales pendientes.
9. Plan de implementación por etapas.
10. Plan de pruebas, riesgos y reversión.
11. Estimación de esfuerzo y dependencias.
12. Identificación de todas las decisiones que requieren autorización.

## 16. Documentación permanente y control de alcance

Guardar esta especificación en el repositorio, dentro del documento de gobierno del producto o de la carta fundacional correspondiente.

Mantener una referencia visible desde AGENTS.md y README.md, respetando las instrucciones y documentación existentes.

No modificar unilateralmente los objetivos estratégicos, la metodología, las fórmulas, la arquitectura o el alcance aprobado.

Esta especificación constituye el diseño objetivo de integración funcional. La implementación deberá aprobarse después de revisar su compatibilidad con el cierre de los Incrementos 1 al 6.

La prioridad continúa siendo terminar, estabilizar y validar el producto base.

No buscamos agregar funcionalidades innecesarias. Buscamos aprovechar correctamente lo que ya hemos construido y ofrecer al usuario una experiencia considerablemente más sencilla.
