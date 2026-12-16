// Componente cliente -- RF24/PR-D: formulario publico de solicitud de
// derechos ARCO (retiro de consentimiento / eliminacion de datos de
// contacto). Llama POST /api/public/derechos/solicitar, que SIEMPRE
// responde 200 {ok:true} salvo un error de infraestructura genuino --
// la respuesta mostrada tras un envio exitoso es, a proposito, la MISMA
// frase generica exista o no una coincidencia real (chainpulse/diseno-
// v5-final-consolidado-paquete-rf24-derechos-retiro-2026-10-21.md
// Seccion 3.2/15, anti-enumeracion): este componente nunca debe
// interpretar un ok:true como "encontramos tu evaluacion".
//
// alcanceRetiro es obligatorio para RETIRO_CONSENTIMIENTO/
// RETIRO_Y_ELIMINACION y no aplica para ELIMINACION_CONTACTO -- espejo
// exacto de la validacion del lado servidor (superRefine en
// src/app/api/public/derechos/solicitar/schema.ts), para que el usuario
// vea el campo correcto antes de enviar, no solo tras un 400.
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  solicitarDerechos,
  type AlcanceRetiroDerechos,
  type TipoSolicitudDerechos,
} from "@/lib/derechos/api";

const TIPOS: { valor: TipoSolicitudDerechos; texto: string }[] = [
  { valor: "RETIRO_CONSENTIMIENTO", texto: "Retirar mi consentimiento" },
  { valor: "ELIMINACION_CONTACTO", texto: "Eliminar mis datos de contacto" },
  { valor: "RETIRO_Y_ELIMINACION", texto: "Ambas cosas" },
];

const ALCANCES: { valor: AlcanceRetiroDerechos; texto: string }[] = [
  { valor: "DIAGNOSTICO", texto: "Diagnóstico (acceso público a mi resultado)" },
  { valor: "INVESTIGACION", texto: "Investigación (uso de mis datos para mejorar los algoritmos)" },
  { valor: "AMBAS_FINALIDADES", texto: "Ambas finalidades" },
];

const MENSAJE_GENERICO =
  "Si encontramos una coincidencia, te enviaremos instrucciones por correo para confirmar tu solicitud.";

export default function SolicitudDerechosForm({ evaluacionIdInicial }: { evaluacionIdInicial: string }) {
  const [evaluacionId, setEvaluacionId] = useState(evaluacionIdInicial);
  const [correo, setCorreo] = useState("");
  const [tipo, setTipo] = useState<TipoSolicitudDerechos>("RETIRO_CONSENTIMIENTO");
  const [alcanceRetiro, setAlcanceRetiro] = useState<AlcanceRetiroDerechos>("DIAGNOSTICO");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);
  const enviandoRef = useRef(false);

  const exigeAlcance = tipo !== "ELIMINACION_CONTACTO";

  useEffect(() => {
    if (enviada || error) {
      mensajeRef.current?.focus();
    }
  }, [enviada, error]);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviandoRef.current) return;

    enviandoRef.current = true;
    setEnviando(true);
    setError(null);
    try {
      const resultado = await solicitarDerechos({
        evaluacionId,
        correo,
        tipo,
        alcanceRetiro: exigeAlcance ? alcanceRetiro : undefined,
      });
      if (!resultado.ok) {
        setError(
          resultado.status === 400
            ? "Revisa los datos ingresados e intenta de nuevo."
            : "Hubo un problema al enviar tu solicitud. Intenta de nuevo más tarde.",
        );
        return;
      }
      setEnviada(true);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  if (enviada) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-6 px-4 py-10 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Solicitud recibida</h1>
        <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
          <p role="status" className="text-sm text-emerald-700">
            {MENSAJE_GENERICO}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Ejercer tus derechos sobre tus datos</h1>
        <p className="text-sm text-slate-500">
          Retira tu consentimiento o pide la eliminación de tus datos de contacto. Te enviaremos un enlace
          de confirmación por correo.
        </p>
      </div>
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Id de tu evaluación
          <input
            type="text"
            required
            value={evaluacionId}
            onChange={(e) => setEvaluacionId(e.target.value)}
            placeholder="El id que aparece en el enlace de tu resultado"
            className="rounded border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Correo con el que desbloqueaste tu resultado
          <input
            type="email"
            required
            autoComplete="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          ¿Qué quieres hacer?
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoSolicitudDerechos)}
            className="rounded border border-slate-300 bg-white px-3 py-2"
          >
            {TIPOS.map((opcion) => (
              <option key={opcion.valor} value={opcion.valor}>
                {opcion.texto}
              </option>
            ))}
          </select>
        </label>
        {exigeAlcance && (
          <label className="flex flex-col gap-1 text-sm">
            ¿De qué finalidad?
            <select
              value={alcanceRetiro}
              onChange={(e) => setAlcanceRetiro(e.target.value as AlcanceRetiroDerechos)}
              className="rounded border border-slate-300 bg-white px-3 py-2"
            >
              {ALCANCES.map((opcion) => (
                <option key={opcion.valor} value={opcion.valor}>
                  {opcion.texto}
                </option>
              ))}
            </select>
          </label>
        )}

        <p className="text-xs text-slate-400">
          Puedes leer nuestra{" "}
          <Link href="/politica-privacidad" className="underline">
            Política de Privacidad
          </Link>
          .
        </p>

        <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={enviando}
          className="rounded bg-slate-900 px-4 py-3 text-sm text-white disabled:opacity-50"
        >
          {enviando ? "Enviando..." : "Enviar solicitud"}
        </button>
      </form>
    </main>
  );
}
