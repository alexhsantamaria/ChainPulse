// Componente (cliente) -- renderiza una fecha/hora REAL (un instante en
// el que algo ocurrio) en la zona horaria del NAVEGADOR de quien mira la
// pagina, no en la del servidor. La logica de formato vive en
// src/domain/fechaLocal.ts (pura, sin React) -- este archivo es solo el
// wrapper "use client" para usarla bajo src/app/dashboard/. El mismo
// wrapper existe por separado en
// src/app/plataforma/_compartido/FechaLocal.tsx porque este repo no
// comparte hoy Componentes de Cliente entre esos dos subarboles de
// src/app (ver comentario de cabecera de src/domain/fechaLocal.ts).
//
// No usar para fechas date-only (periodos, dia calendario ya decidido,
// como periodoInicio/periodoFin) -- esas deben seguir fijadas a
// timeZone: "UTC" directamente en el Componente de Servidor, igual que
// en src/app/dashboard/kpis/fill-rate/page.tsx; este componente es solo
// para instantes reales como abiertoEn/cerradoEn/recomendacionEjecutadaEn/ocurrioEn.
"use client";

import { formatearFechaHoraLocal, formatearFechaLocal } from "@/domain/fechaLocal";

export default function FechaLocal({
  valor,
  locale,
  opciones,
  conHora,
}: {
  valor: Date | string;
  locale?: string;
  opciones?: Intl.DateTimeFormatOptions;
  /** true si el literal original mostraba hora ademas de fecha (toLocaleString en vez de toLocaleDateString). */
  conHora?: boolean;
}) {
  return <>{conHora ? formatearFechaHoraLocal(valor, locale, opciones) : formatearFechaLocal(valor, locale, opciones)}</>;
}
