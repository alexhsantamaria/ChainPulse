// Infraestructura — helpers de sesion/rol compartidos por las rutas API
// (Ronda 5 de revision, R5-12: el chequeo `if (!session?.user?.empresaId)
// ...` y, en 5 rutas mas, el de rol ADMINISTRADOR, estaban copiados
// literalmente en cada route.ts -- ya causo una inconsistencia real
// (src/app/api/mfa/activar/route.ts verificaba `session?.user?.email` en
// vez de `empresaId`, ver R5-9). Estos dos helpers son el unico lugar que
// arma la respuesta 401/403, para que una futura ruta no pueda repetir el
// mismo desvio por accidente.
//
// Mecanismo acotado de revocacion de sesiones (Alex, 2026-10-03,
// diagnostico-eliminacion-cuenta-prueba.md Seccion 8) -- PREPARADO PARA
// REVISION, no aplicado todavia (la migracion que agrega la columna que
// esto necesita esta preparada, no ejecutada contra ninguna base real).
// requireSession()/requireAdmin() ahora, ademas de decodificar el JWT,
// verifican contra la base que el usuario siga existiendo y que su
// sessionVersion siga coincidiendo (verificarSesionVigente(), fail-closed
// -- ver el comentario de ese archivo). Se agregan tambien
// requireSessionOrRedirect()/requireAdminOrRedirect(): la misma
// verificacion para Server Components (paginas), que no pueden usar
// NextResponse (necesitan redirect()) -- cierra la brecha de los 13
// page.tsx que llamaban auth() directamente y quedaban fuera de
// requireSession()/requireAdmin().
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { verificarSesionVigente } from "./sessionVerification";

export interface SesionValida {
  usuarioId: string;
  empresaId: string;
  email: string;
  nombre: string | null | undefined;
  rol: "ADMINISTRADOR" | "RESPONSABLE";
  eslabonId: string | null | undefined;
  // RF24/PR-D (chainpulse/diseno-v5-final-consolidado-paquete-rf24-
  // derechos-retiro-2026-10-21.md Seccion 11): requireAdminConMfa() lo
  // necesita para la tercera comprobacion explicita que esa ruta exige
  // (sesion + rol ADMINISTRADOR + MFA, las tres por separado). No es un
  // campo requerido para requireSession()/requireAdmin() -- su ausencia
  // (JWT viejo, fixture de prueba) nunca invalida esas dos, solo se
  // propaga tal cual (default false, fail-closed) para quien la use.
  mfaHabilitado: boolean;
}

export type ResultadoSesion = { sesion: SesionValida } | { respuesta: NextResponse };

const SIN_SESION = () => NextResponse.json({ ok: false, error: "NO_SESION" }, { status: 401 });
const NO_AUTORIZADO = () => NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 403 });

function aSesionValida(user: {
  id?: string;
  empresaId?: string;
  email?: string | null;
  name?: string | null;
  rol?: string;
  eslabonId?: string | null;
  mfaHabilitado?: boolean;
}): SesionValida | null {
  if (!user.id || !user.empresaId || !user.email || !user.rol) return null;
  if (user.rol !== "ADMINISTRADOR" && user.rol !== "RESPONSABLE") return null;
  return {
    usuarioId: user.id,
    empresaId: user.empresaId,
    email: user.email,
    nombre: user.name,
    rol: user.rol,
    eslabonId: user.eslabonId,
    // Passthrough, no gate: ver comentario de SesionValida.mfaHabilitado.
    mfaHabilitado: user.mfaHabilitado ?? false,
  };
}

/** Exige una sesion valida (cualquier rol). Usar en toda ruta que no sea publica. */
export async function requireSession(): Promise<ResultadoSesion> {
  const session = await auth();
  const sesion = session?.user ? aSesionValida(session.user) : null;
  if (!sesion) return { respuesta: SIN_SESION() };

  // No distingue al cliente el motivo (eliminada/revocada/error de
  // verificacion) -- mismo criterio de no-enumeracion que el resto de
  // este modulo (ver R5-2 en auth.ts): siempre el mismo 401 generico.
  const resultado = await verificarSesionVigente(
    sesion.usuarioId,
    sesion.empresaId,
    session!.user.sessionVersion,
  );
  if (!resultado.vigente) return { respuesta: SIN_SESION() };

  return { sesion };
}

/** Exige una sesion valida Y rol ADMINISTRADOR. Usar en las acciones que RF exige solo para administradores (abrir/cerrar ciclo, invitar, marcar recomendacion ejecutada). */
export async function requireAdmin(): Promise<ResultadoSesion> {
  const resultado = await requireSession();
  if ("respuesta" in resultado) return resultado;
  if (resultado.sesion.rol !== "ADMINISTRADOR") return { respuesta: NO_AUTORIZADO() };
  return resultado;
}

/**
 * Exige sesion valida Y rol ADMINISTRADOR Y MFA habilitado -- las tres
 * comprobaciones explicitas que RF24/PR-D exige para
 * src/app/api/admin/derechos/procesar-manual/route.ts (chainpulse/
 * diseno-v5-final-consolidado-paquete-rf24-derechos-retiro-2026-10-21.md
 * Seccion 11): "middleware.ts no cubre /api/admin/..., asi que depende
 * enteramente de su propia verificacion". Centralizado aca (mismo
 * criterio R5-12 que requireAdmin()) en vez de repetido a mano en la
 * ruta, pero la ruta lo invoca explicitamente -- nunca por herencia del
 * middleware. Mismo 403 NO_AUTORIZADO que el rechazo por rol: ninguna
 * de las dos causas necesita distinguirse para un ADMINISTRADOR ya
 * autenticado (no es un contexto de anti-enumeracion publica).
 */
export async function requireAdminConMfa(): Promise<ResultadoSesion> {
  const resultado = await requireAdmin();
  if ("respuesta" in resultado) return resultado;
  if (!resultado.sesion.mfaHabilitado) return { respuesta: NO_AUTORIZADO() };
  return resultado;
}

/**
 * Equivalente a requireSession() para Server Components (paginas): no
 * puede devolver NextResponse (un Server Component necesita redirect()),
 * asi que hace la misma validacion y, si falla, redirige directamente en
 * vez de devolver un resultado para que el caller decida -- mismo patron
 * que los 13 page.tsx ya usaban a mano con auth() + redirect("/login"),
 * ahora centralizado y con la verificacion de sesion vigente incluida.
 */
export async function requireSessionOrRedirect(rutaSinSesion = "/login"): Promise<SesionValida> {
  const session = await auth();
  const sesion = session?.user ? aSesionValida(session.user) : null;
  if (!sesion) redirect(rutaSinSesion);

  const resultado = await verificarSesionVigente(
    sesion.usuarioId,
    sesion.empresaId,
    session!.user.sessionVersion,
  );
  if (!resultado.vigente) redirect(rutaSinSesion);

  return sesion;
}

/** Equivalente a requireAdmin() para Server Components -- ver requireSessionOrRedirect(). */
export async function requireAdminOrRedirect(
  rutaNoAutorizado = "/dashboard",
  rutaSinSesion = "/login",
): Promise<SesionValida> {
  const sesion = await requireSessionOrRedirect(rutaSinSesion);
  if (sesion.rol !== "ADMINISTRADOR") redirect(rutaNoAutorizado);
  return sesion;
}
