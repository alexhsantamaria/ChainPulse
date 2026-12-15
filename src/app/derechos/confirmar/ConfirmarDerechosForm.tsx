// Componente cliente -- RF24/PR-D. Lee el token del FRAGMENTO de la URL
// (window.location.hash), nunca de un query param ni del servidor (el
// fragmento no viaja en la peticion de carga de la pagina). Lo limpia de
// la URL visible de inmediato con history.replaceState, exista o no
// token, para que no quede legible en el historial del navegador tras la
// primera carga (v5 Seccion 4). Envia el token por POST en el body JSON
// (nunca por GET/query string) a /api/public/derechos/confirmar.
//
// Mismo patron de foco/aria-live que FormularioPreguntaSugerida.tsx: un
// nodo de region viva permanente, enfocado por efecto cada vez que
// cambia el mensaje, para que un usuario de teclado o lector de pantalla
// llegue directo al resultado.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { confirmarDerechos } from "@/lib/derechos/api";

type Fase = "confirmando" | "sin_token" | "listo" | "error";

export default function ConfirmarDerechosForm() {
  const [fase, setFase] = useState<Fase>("confirmando");
  const mensajeRef = useRef<HTMLDivElement | null>(null);
  const yaEjecutado = useRef(false);

  useEffect(() => {
    if (yaEjecutado.current) return;
    yaEjecutado.current = true;

    const hashCrudo = window.location.hash;
    const parametros = new URLSearchParams(hashCrudo.startsWith("#") ? hashCrudo.slice(1) : hashCrudo);
    const token = parametros.get("token");

    // Limpia el fragmento de la URL visible de inmediato -- exista o no
    // token, nunca debe quedar ahi tras la primera carga (v5 Seccion 4).
    window.history.replaceState(null, "", window.location.pathname);

    if (!token) {
      setFase("sin_token");
      return;
    }

    confirmarDerechos(token).then((resultado) => {
      setFase(resultado.ok ? "listo" : "error");
    });
  }, []);

  useEffect(() => {
    if (fase !== "confirmando") {
      mensajeRef.current?.focus();
    }
  }, [fase]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <h1 className="text-xl font-semibold text-slate-900">Confirmar solicitud</h1>
      <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
        {fase === "confirmando" && <p className="text-sm text-slate-500">Confirmando...</p>}
        {fase === "sin_token" && (
          <p role="alert" className="text-sm text-red-600">
            No encontramos un token en este enlace. Verifica que copiaste el enlace completo del correo.
          </p>
        )}
        {fase === "listo" && (
          <p role="status" className="text-sm text-emerald-700">
            Si tu solicitud era válida, ya quedó procesada. No necesitas hacer nada más.
          </p>
        )}
        {fase === "error" && (
          <p role="alert" className="text-sm text-red-600">
            Hubo un problema al procesar tu solicitud. Intenta de nuevo más tarde.
          </p>
        )}
      </div>
      <Link href="/" className="text-sm text-slate-500 underline">
        Volver al inicio
      </Link>
    </main>
  );
}
