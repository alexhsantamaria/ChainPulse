// Dominio (PURO -- sin React, sin Prisma) -- formato de una fecha/hora
// REAL: un instante en el que algo ocurrio (un ciclo abierto/cerrado,
// una recomendacion ejecutada, un incidente ocurrido, una pregunta
// sugerida aprobada, un dataset publicado, una cita cualitativa
// revisada...), nunca un periodo calendario date-only (esos deben
// seguir fijados a timeZone: "UTC" directamente en el Componente de
// Servidor que los lee, igual que en
// src/app/dashboard/kpis/fill-rate/page.tsx -- ver el comentario de
// cabecera de esa funcion para el porque de esa otra mitad del patron).
//
// Motivo (S10-09 de la matriz de auditoria,
// docs/engineering/matriz-individual-209-casillas-2026-12-17-v16.md):
// un Componente de Servidor de Next.js ejecuta
// toLocaleDateString/toLocaleString con la zona horaria del HOST que
// corre el servidor, nunca la de quien mira la pagina -- "zona del
// servidor, no la del usuario". Para un instante real (a diferencia de
// un dia calendario ya decidido), lo correcto es dejar que el propio
// Intl del NAVEGADOR resuelva la zona -- por eso estas funciones NUNCA
// fijan timeZone, y solo deben llamarse desde un Componente de Cliente:
// src/app/dashboard/_compartido/FechaLocal.tsx (usado bajo
// src/app/dashboard/) y src/app/plataforma/_compartido/FechaLocal.tsx
// (usado bajo src/app/plataforma/) son wrappers finos "use client"
// sobre estas mismas funciones -- dos componentes porque este repo no
// tiene hoy ningun precedente de compartir un Componente de Cliente
// entre dashboard/ y plataforma/ (cada subarbol mantiene su propio
// _compartido, ver kpis/_compartido vs. plataforma/_mfa), pero la
// LOGICA de formato -- estas funciones -- es una sola.
//
// Dos funciones, no una, porque algunos de los literales corregidos
// (p.ej. "incidente.ocurrioEn" en src/app/dashboard/incidentes/page.tsx,
// "publicadaEn"/"retiradaEn" en
// src/app/plataforma/rf20/cuestionarios/[codigo]/page.tsx) ya mostraban
// HORA ademas de fecha (toLocaleString() sin opciones) -- cambiarlos a
// toLocaleDateString habria sido una regresion silenciosa (perder la
// hora), no solo la correccion de zona horaria que pide S10-09.
//
// Separadas del componente (mismo patron ya usado por
// src/app/dashboard/kpis/_compartido/accionesDecisionKpiUi.ts
// /formatearFechaObjetivo) para poder probarlas con una prueba de
// funcion pura, simulando distintas zonas horarias del proceso de
// prueba via fijarZonaHorariaDePrueba() -- sin jsdom ni renderizar nada
// a DOM.
export function formatearFechaLocal(
  valor: Date | string,
  locale?: string,
  opciones?: Intl.DateTimeFormatOptions,
): string {
  return new Date(valor).toLocaleDateString(locale, opciones);
}

/** Igual que formatearFechaLocal, pero via toLocaleString -- para los
 * literales que ya mostraban hora ademas de fecha (ver nota de arriba). */
export function formatearFechaHoraLocal(
  valor: Date | string,
  locale?: string,
  opciones?: Intl.DateTimeFormatOptions,
): string {
  return new Date(valor).toLocaleString(locale, opciones);
}
