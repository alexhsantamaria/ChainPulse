// Componente (cliente) -- version de
// src/app/dashboard/_compartido/FechaLocal.tsx para usar bajo
// src/app/plataforma/ (ver el comentario de ese archivo y de
// src/domain/fechaLocal.ts para el porque de los dos wrappers en vez de
// uno compartido entre ambos subarboles). Misma logica, mismo motivo
// (S10-09): renderiza una fecha/hora REAL en la zona del NAVEGADOR de
// quien mira, no la del servidor.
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
