// Hook compartido de accesibilidad para los asistentes (wizards) de
// captura de KPIs -- incremento de accesibilidad, 2026-12-13 (ver
// H1 en docs/engineering/auditoria-accesibilidad-wizards-kpi-2026-12-13.md).
// Ronda de correccion posterior (mismo dia): `anuncio` pasa de ser un
// string plano a `{ texto, revision }` -- ver el comentario de
// RegionAnuncioKpi.tsx para el porque (un lector de pantalla no vuelve a
// anunciar un aria-live cuyo texto no cambio; `revision` le da a esa
// region algo que SI cambia siempre, aunque el mensaje se repita).
//
// Resuelve, de forma minima y sin dependencias nuevas, los dos problemas
// de foco/anuncio identificados por la auditoria:
//
//   1. Foco: cada wizard retorna un arbol JSX DISTINTO por paso (tres
//      "if (paso === ...) return (...)" separados, nunca un unico arbol
//      con contenido condicional adentro) -- al cambiar de paso, React
//      desmonta el arbol anterior y monta uno nuevo, y ningun codigo
//      movia el foco al contenido nuevo. Este hook expone `headingRef`:
//      se adjunta como `ref={headingRef} tabIndex={-1}` al encabezado de
//      cada paso "nuevo" (previsualizacion/confirmacion -- el paso
//      inicial no necesita esto, ver mas abajo), y un efecto que llama
//      `headingRef.current.focus()` cada vez que `paso` cambia, EXCEPTO
//      en el primer render: un usuario que recien entra al wizard (paso
//      inicial) no debe perder el foco que ya tenia en la pagina. Este
//      foco al encabezado sigue siendo el mecanismo PRINCIPAL de
//      orientacion al cambiar de paso -- la region viva persistente (ver
//      EnvolturaAccesiblePasoKpi.tsx) es un refuerzo para errores y
//      cambios asincronos que no cruzan un cambio de paso, nunca un
//      reemplazo de la gestion de foco.
//
//   2. Anuncios: expone `anuncio` (el objeto a renderizar dentro de la
//      region viva compartida, ver RegionAnuncioKpi.tsx) y
//      `anunciar(texto)` para fijarlo -- usado en los puntos de error (se
//      mantiene el mismo paso) y de exito/transicion de cada wizard.
//      Cada llamada a `anunciar(...)` incrementa `revision`, incluso si
//      `texto` es identico al anuncio anterior.
//
// Deliberadamente un hook de UI puro: no hace fetch, no construye
// payloads ni decide logica de negocio -- solo foco y texto de anuncio.
"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** Un anuncio accesible con un contador de revision que SIEMPRE
 * incrementa en cada llamada a `anunciar(...)`, incluso cuando `texto`
 * es identico al anuncio anterior -- ver RegionAnuncioKpi.tsx. */
export interface AnuncioAccesibleKpi {
  texto: string;
  revision: number;
}

const ANUNCIO_VACIO: AnuncioAccesibleKpi = { texto: "", revision: 0 };

export interface ResultadoAccesibilidadPasoKpi<T extends HTMLElement> {
  /** Adjuntar como `ref={headingRef} tabIndex={-1}` al encabezado del
   * paso que deba recibir foco al entrar (previsualizacion, confirmacion
   * / resultado -- nunca el paso inicial). */
  headingRef: RefObject<T | null>;
  /** Anuncio actual a mostrar en la region viva compartida
   * (RegionAnuncioKpi, vía EnvolturaAccesiblePasoKpi). `texto` vacio =
   * nada que anunciar todavia. */
  anuncio: AnuncioAccesibleKpi;
  /** Fija el texto de la region viva e incrementa `revision`. Identidad
   * estable entre renders (useCallback) -- seguro de incluir en arreglos
   * de dependencias de otros efectos (p. ej. el polling de Cobertura)
   * sin causar reejecuciones espurias. */
  anunciar: (texto: string) => void;
}

export function useAccesibilidadPasoKpi<T extends HTMLElement = HTMLHeadingElement>(
  paso: string,
): ResultadoAccesibilidadPasoKpi<T> {
  const headingRef = useRef<T | null>(null);
  const [anuncio, setAnuncio] = useState<AnuncioAccesibleKpi>(ANUNCIO_VACIO);
  const esPrimerRenderRef = useRef(true);

  useEffect(() => {
    if (esPrimerRenderRef.current) {
      // Primer render del wizard (paso inicial) -- no robar el foco que
      // el usuario ya tenia en la pagina al entrar.
      esPrimerRenderRef.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [paso]);

  const anunciar = useCallback((texto: string) => {
    setAnuncio((anterior) => ({ texto, revision: anterior.revision + 1 }));
  }, []);

  return { headingRef, anuncio, anunciar };
}
