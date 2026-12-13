// Region viva compartida para los wizards de captura de KPIs --
// incremento de accesibilidad, 2026-12-13 (ver H1 en
// docs/engineering/auditoria-accesibilidad-wizards-kpi-2026-12-13.md).
// Ronda de correccion posterior (mismo dia): esta region ahora se monta
// UNA SOLA VEZ por wizard, fuera de las ramas condicionales de paso (ver
// EnvolturaAccesiblePasoKpi.tsx), y gana `aria-atomic="true"` mas un
// hijo interno con `key={anuncio.revision}`.
//
// Por que: un lector de pantalla NO vuelve a anunciar un
// role="status"/aria-live cuyo contenido de texto no cambio -- si dos
// anuncios consecutivos tienen el mismo texto (dos errores iguales
// seguidos, por ejemplo), el segundo se perderia en silencio. Forzar el
// remontaje del hijo interno via `key={revision}` produce una mutacion
// de DOM real en cada llamada a `anunciar(...)`, incluso cuando el texto
// es identico al anterior -- eso es lo que el lector de pantalla
// detecta para volver a anunciar. `aria-atomic="true"` asegura que
// anuncie el contenido completo de la region en cada mutacion, no solo
// el diff.
"use client";

import type { AnuncioAccesibleKpi } from "./useAccesibilidadPasoKpi";

export function RegionAnuncioKpi({ anuncio }: { anuncio: AnuncioAccesibleKpi }) {
  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      <span key={anuncio.revision}>{anuncio.texto}</span>
    </div>
  );
}
