// Pagina — entrada de /plataforma/investigador (Incremento 6, PR9).
// El guard de rol ya corrio en layout.tsx (segmento padre) -- esta
// pagina no repite ninguna logica de sesion, solo decide el destino por
// defecto dentro del area: la lista de datasets publicados, que es lo
// primero que un investigador necesita ver.
import { redirect } from "next/navigation";

export default function EntradaInvestigadorPage() {
  redirect("/plataforma/investigador/datasets");
}
