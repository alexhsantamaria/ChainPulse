// Wrapper compartido persistente para cada rama del wizard --
// ronda de correccion de accesibilidad, 2026-12-13 (sigue a H1 en
// docs/engineering/auditoria-accesibilidad-wizards-kpi-2026-12-13.md).
//
// Cada wizard retorna un unico arbol JSX: esta envoltura como primer
// elemento (hermano estable, SIEMPRE presente, nunca dentro de una rama
// condicional de "paso"), seguida del contenido propio del paso actual
// como `children`. Como React identifica los nodos de un fragmento por
// posicion, la `RegionAnuncioKpi` que esta envoltura monta en esa
// primera posicion NUNCA se desmonta ni se remonta cuando `children`
// cambia por completo de un paso a otro -- es el mismo nodo DOM antes y
// despues del cambio de paso, condicion necesaria para que un lector de
// pantalla la trate como la misma region viva en vez de una region
// nueva que tendria que "descubrir".
//
// El foco al encabezado de cada paso nuevo (ver useAccesibilidadPasoKpi.ts)
// sigue siendo el mecanismo PRINCIPAL de orientacion al cambiar de paso;
// esta region viva persistente es el mecanismo complementario para
// errores y cambios asincronos que no cruzan un cambio de paso (p. ej.
// el polling del paso "resultado" de ImportadorCoberturaWizard.tsx).
"use client";

import type { ReactNode } from "react";
import { RegionAnuncioKpi } from "./RegionAnuncioKpi";
import type { AnuncioAccesibleKpi } from "./useAccesibilidadPasoKpi";

export function EnvolturaAccesiblePasoKpi({
  anuncio,
  children,
}: {
  anuncio: AnuncioAccesibleKpi;
  children: ReactNode;
}) {
  return (
    <>
      <RegionAnuncioKpi anuncio={anuncio} />
      {children}
    </>
  );
}
