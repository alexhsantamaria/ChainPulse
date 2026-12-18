// Componente -- Incremento 6 (Investigacion/S13, I6-01/I6-02, matriz
// v11): invitacion OPCIONAL posterior al resultado de la evaluacion
// ("hay algo importante sobre tu cadena que ChainPulse no pregunto?").
// Mismo patron EXACTO que TransicionarPreguntaPanel.tsx (P1) para
// accesibilidad: el nodo de la region viva es PERMANENTE (nunca se
// desmonta), tiene tabIndex={-1} para ser enfocable programaticamente
// sin entrar en el orden de tabulacion normal, y un useEffect lo
// enfoca cada vez que cambia el mensaje (exito, error de validacion
// local, o error del servidor) -- un usuario de teclado o lector de
// pantalla siempre llega directo al resultado del envio.
//
// Reutiliza POST /api/question-suggestions TAL CUAL esta hoy (sin
// ningun cambio de contrato, ver auditoria en
// docs/engineering/captura-pregunta-sugerida-post-resultado-2026-12-14.md):
// el payload se construye con construirPayloadPreguntaSugerida
// (./../../../../lib/evaluacionExpres/preguntaSugerida.ts), cuyo tipo
// de retorno viene del MISMO esquema Zod que valida en el servidor --
// no puede incluir estado/curadorId/contextoSnapshot/tenantId ni
// ningun otro campo. evaluacionExpresV2Id NUNCA se muestra como campo
// editable: viaja siempre a partir de la prop evaluacionId (el id de
// la propia pagina de resultado), nunca de un input.
//
// "noValidate" en el <form>: la validacion de "texto" la hace SIEMPRE
// construirPayloadPreguntaSugerida (nunca el navegador) -- asi el
// mensaje de validacion local y el movimiento de foco son siempre los
// mismos, en cualquier navegador y en jsdom.
"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { crearSugerenciaPregunta } from "@/lib/evaluacionExpres/api";
import { etiquetaRazonPreguntaSugerida, mensajeError } from "@/lib/evaluacionExpres/etiquetas";
import {
  construirPayloadPreguntaSugerida,
  LONGITUD_MAXIMA_DECISION_AYUDA,
  LONGITUD_MAXIMA_ROL_SUGERIDO,
  LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA,
  RAZONES_PREGUNTA_SUGERIDA,
  type RazonPreguntaSugerida,
} from "@/lib/evaluacionExpres/preguntaSugerida";

type Mensaje = { tipo: "error" | "info"; texto: string };

// RAZONES_PREGUNTA_SUGERIDA[0] tipa como "RazonPreguntaSugerida | undefined"
// bajo noUncheckedIndexedAccess (acceso por indice a un arreglo, no a una
// tupla de longitud fija). El catalogo viene del propio esquema Zod del
// servidor y nunca esta vacio en tiempo de ejecucion; esta funcion lo deja
// explicito -- con una anotacion de retorno sin "undefined" para que la
// comprobacion de tipos lo confirme en el punto de uso -- y falla
// ruidosamente si algun dia dejara de serlo, en vez de propagar un
// "undefined" silencioso al estado de React.
function primeraRazonPreguntaSugerida(): RazonPreguntaSugerida {
  const [primera] = RAZONES_PREGUNTA_SUGERIDA;
  if (primera === undefined) {
    throw new Error(
      "El catalogo de razones de pregunta sugerida (RAZONES_PREGUNTA_SUGERIDA) esta vacio.",
    );
  }
  return primera;
}
const RAZON_POR_DEFECTO = primeraRazonPreguntaSugerida();

export default function FormularioPreguntaSugerida({ evaluacionId }: { evaluacionId: string }) {
  const [texto, setTexto] = useState("");
  const [razon, setRazon] = useState<RazonPreguntaSugerida>(RAZON_POR_DEFECTO);
  const [rolSugerido, setRolSugerido] = useState("");
  const [decisionAyuda, setDecisionAyuda] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const mensajeRef = useRef<HTMLDivElement | null>(null);
  // Candado sincronico ademas del estado "enviando": el estado se
  // actualiza por setState (puede no reflejarse en el DOM antes de que
  // llegue un segundo clic de la MISMA interaccion), pero esta ref
  // cambia al instante -- dos clics rapidos sobre el mismo envio nunca
  // disparan 2 solicitudes.
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (mensaje) {
      mensajeRef.current?.focus();
    }
  }, [mensaje]);

  function reiniciar() {
    setTexto("");
    setRazon(RAZON_POR_DEFECTO);
    setRolSugerido("");
    setDecisionAyuda("");
    setMensaje(null);
    setEnviada(false);
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviandoRef.current) return;

    const payload = construirPayloadPreguntaSugerida({
      texto,
      razon,
      rolSugerido,
      decisionAyuda,
      evaluacionExpresV2Id: evaluacionId,
    });
    if (!payload) {
      setMensaje({ tipo: "error", texto: "Escribe tu pregunta antes de enviarla." });
      return;
    }

    enviandoRef.current = true;
    setEnviando(true);
    setMensaje(null);
    try {
      const resultado = await crearSugerenciaPregunta(payload);
      if (!resultado.ok) {
        setMensaje({ tipo: "error", texto: mensajeError(resultado.error) });
        return;
      }
      setEnviada(true);
      setMensaje({
        tipo: "info",
        texto: "¡Gracias! Registramos tu sugerencia; no cambia tu cuestionario ni tu resultado actual.",
      });
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <section
      aria-labelledby="pregunta-sugerida-titulo"
      className="flex flex-col gap-4 rounded border border-slate-200 p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="pregunta-sugerida-titulo" className="text-base font-semibold text-slate-900">
          ¿Hay algo importante sobre tu cadena que ChainPulse no preguntó?
        </h2>
        <p className="text-xs text-slate-500">
          Es opcional. Usamos estas sugerencias para mejorar las preguntas futuras; nunca
          cambian tu cuestionario ni tu resultado actual.
        </p>
      </div>

      {enviada ? (
        <button
          type="button"
          onClick={reiniciar}
          className="self-start rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
        >
          Sugerir otra pregunta
        </button>
      ) : (
        <form onSubmit={enviar} noValidate className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="pregunta-sugerida-texto">Tu pregunta (obligatorio)</label>
            <textarea
              id="pregunta-sugerida-texto"
              disabled={enviando}
              value={texto}
              onChange={(e) => setTexto(e.target.value.slice(0, LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA))}
              maxLength={LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA}
              aria-describedby="pregunta-sugerida-texto-contador"
              className="min-h-[4rem] rounded border border-slate-300 px-3 py-2 disabled:opacity-50"
            />
            <span id="pregunta-sugerida-texto-contador" className="text-xs text-slate-600">
              {texto.length}/{LONGITUD_MAXIMA_TEXTO_PREGUNTA_SUGERIDA}
            </span>
          </div>

          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="pregunta-sugerida-razon">¿Por qué es importante?</label>
            <select
              id="pregunta-sugerida-razon"
              disabled={enviando}
              value={razon}
              onChange={(e) => setRazon(e.target.value as RazonPreguntaSugerida)}
              className="rounded border border-slate-300 px-2 py-2 disabled:opacity-50"
            >
              {RAZONES_PREGUNTA_SUGERIDA.map((valor) => (
                <option key={valor} value={valor}>
                  {etiquetaRazonPreguntaSugerida(valor)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="pregunta-sugerida-rol">¿Quién debería responderla? (opcional)</label>
            <input
              id="pregunta-sugerida-rol"
              type="text"
              disabled={enviando}
              value={rolSugerido}
              onChange={(e) => setRolSugerido(e.target.value.slice(0, LONGITUD_MAXIMA_ROL_SUGERIDO))}
              maxLength={LONGITUD_MAXIMA_ROL_SUGERIDO}
              className="rounded border border-slate-300 px-3 py-2 disabled:opacity-50"
            />
          </div>

          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="pregunta-sugerida-decision">¿Qué decisión ayudaría a tomar? (opcional)</label>
            <textarea
              id="pregunta-sugerida-decision"
              disabled={enviando}
              value={decisionAyuda}
              onChange={(e) => setDecisionAyuda(e.target.value.slice(0, LONGITUD_MAXIMA_DECISION_AYUDA))}
              maxLength={LONGITUD_MAXIMA_DECISION_AYUDA}
              className="min-h-[3rem] rounded border border-slate-300 px-3 py-2 disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={enviando}
            className="self-start rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
          >
            {enviando ? "Enviando..." : "Enviar sugerencia"}
          </button>
        </form>
      )}

      <div ref={mensajeRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="focus:outline-none">
        {mensaje && (
          <p
            role={mensaje.tipo === "error" ? "alert" : "status"}
            className={mensaje.tipo === "error" ? "text-sm text-red-600" : "text-sm text-emerald-700"}
          >
            {mensaje.texto}
          </p>
        )}
      </div>
    </section>
  );
}
