// Pagina -- RF24 (derechos ARCO / Ley 29733), PR-D: confirma una
// SolicitudDerechos por el token recibido en el correo. El enlace de
// PR-B termina en #token=..., nunca ?token=... (un fragmento de URL
// nunca viaja al servidor en la peticion de carga ni en el encabezado
// Referer -- chainpulse/diseno-v5-final-consolidado-paquete-rf24-
// derechos-retiro-2026-10-21.md Seccion 4). "referrer: no-referrer" aca
// es la capa adicional sin costo que pide esa misma seccion, por si esta
// pagina llega a enlazar a algo.
import type { Metadata } from "next";
import ConfirmarDerechosForm from "./ConfirmarDerechosForm";

export const metadata: Metadata = {
  title: "Confirmar solicitud — ChainPulse",
  referrer: "no-referrer",
};

export default function ConfirmarDerechosPage() {
  return <ConfirmarDerechosForm />;
}
