// Pagina — entrada de /plataforma. Server Component: unica decision es
// "hay sesion de plataforma vigente o no" y, si la hay, "a que area le
// corresponde a ESE rol" -- la misma lectura que requireSesionPlataforma()
// ya hace contra Postgres (via leer_estado_sesion_plataforma()) -- no se
// repite ninguna logica de sesion aca, solo se bifurca el redirect segun
// el resultado.
//
// CORRECCION Incremento 6, PR9: antes de este PR, el redirect con sesion
// vigente era SIEMPRE "/plataforma/rf20/cuestionarios", sin mirar el rol
// -- un defecto comprobable (no solo un nuevo requisito), confirmado
// contra el codigo: un INVESTIGADOR que iniciaba sesion terminaba en la
// pantalla de gobernanza de cuestionarios, que no le sirve de nada y que
// no es su area. Ahora el rol decide el destino; ADMINISTRADOR_PLATAFORMA
// y CURADOR_METODOLOGICO mantienen EXACTAMENTE el mismo destino que ya
// tenian (ningun cambio de comportamiento para ellos).
import { redirect } from "next/navigation";
import { requireSesionPlataforma, type SesionPlataformaValida } from "@/infra/auth/sessionPlataforma";

export default async function EntradaPlataformaPage() {
  // Mismo patron que la version anterior (try/catch SOLO alrededor de la
  // lectura de sesion, nunca envolviendo un redirect()) -- evita a
  // proposito que el throw interno de redirect() (como interrumpe el
  // render de Next.js) quede atrapado por este mismo catch.
  let sesion: SesionPlataformaValida | null = null;
  try {
    sesion = await requireSesionPlataforma();
  } catch {
    sesion = null;
  }
  if (!sesion) redirect("/plataforma/login");
  redirect(sesion.rol === "INVESTIGADOR" ? "/plataforma/investigador" : "/plataforma/rf20/cuestionarios");
}
