// Componente de presentacion puro -- envuelve la frase literal "Política
// de Privacidad" dentro de un texto de consentimiento con un enlace a
// /politica-privacidad, SIN tocar el texto subyacente.
//
// Los textos de consentimiento (src/infra/public/textoConsentimiento.ts)
// son el texto legal EXACTO aprobado en la revision de Ley 29733 y lo
// que la ruta de desbloqueo persiste tal cual en
// ConsentimientoExpres.textoSnapshot (evidencia legal de lo que el
// visitante realmente leyo) -- este componente solo cambia como se VE
// en pantalla (anadir un enlace clicable), nunca el string que se envia
// al servidor ni el que queda grabado. Si la frase no aparece en el
// texto (como en TEXTO_CONSENTIMIENTO_INVESTIGACION), se devuelve el
// texto tal cual, sin lanzar.
import Link from "next/link";
import type { ReactNode } from "react";

const FRASE_POLITICA_PRIVACIDAD = "Política de Privacidad";

export function textoConEnlacePrivacidad(texto: string): ReactNode {
  const indice = texto.indexOf(FRASE_POLITICA_PRIVACIDAD);
  if (indice === -1) return texto;

  const antes = texto.slice(0, indice);
  const despues = texto.slice(indice + FRASE_POLITICA_PRIVACIDAD.length);

  return (
    <>
      {antes}
      <Link href="/politica-privacidad" className="underline">
        {FRASE_POLITICA_PRIVACIDAD}
      </Link>
      {despues}
    </>
  );
}
