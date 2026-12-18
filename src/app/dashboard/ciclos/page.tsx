// Pagina — lista los ciclos de pulso, permite abrir/cerrar/responder
// (RF5-RF7) y muestra el historico de ciclos anteriores con su indice de
// integracion y la tendencia entre ciclos (RF9).
import Link from "next/link";
import { requireSessionOrRedirect } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import AbrirCicloBoton from "./AbrirCicloBoton";
import CerrarCicloBoton from "./CerrarCicloBoton";
import FechaLocal from "../_compartido/FechaLocal";

export default async function CiclosPage() {
  // Mecanismo de revocacion de sesiones (Alex, 2026-10-03,
  // diagnostico-eliminacion-cuenta-prueba.md Seccion 8): requireSessionOrRedirect()
  // reemplaza el auth() + chequeo manual de antes -- misma redireccion a
  // /login, ahora con la verificacion de sesion vigente incluida.
  const sesion = await requireSessionOrRedirect();

  // RF9 -- el include de resultadoCiclo funciona bajo tenantClient()
  // porque CicloPulso (el modelo de la consulta) esta tenant-scoped: fija
  // app.tenant_id en la misma transaccion, y resultados_ciclo tiene su
  // propia politica RLS que filtra por ese mismo valor via ciclos_pulso
  // (prisma/rls.sql) -- no hace falta una consulta ni un set_config
  // manual aparte, a diferencia de infra/ciclos/resultados.ts.
  const ciclos = await tenantClient(sesion.empresaId).cicloPulso.findMany({
    orderBy: { abiertoEn: "desc" },
    take: 50,
    select: {
      id: true,
      estado: true,
      abiertoEn: true,
      coberturaRespuesta: true,
      resultadoCiclo: { select: { indiceIntegracion: true, ruleVersion: true } },
    },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
  const hayCicloAbierto = ciclos.some((c: any) => c.estado === "ABIERTO");

  // Tendencia del indice de integracion entre ciclos cerrados, mas viejo
  // primero (orden inverso al de la lista, que muestra el mas reciente
  // arriba) -- solo presentacion, no un calculo nuevo. Se corta en el
  // ruleVersion del ciclo cerrado mas reciente: si el motor se recalibra,
  // un indice calculado con reglas viejas no es comparable con uno nuevo
  // (mismo criterio que la tendencia de salud de cada conexion, ver
  // src/infra/ciclos/resultados.ts).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
  const ultimoConResultado = ciclos.find((c: any) => c.resultadoCiclo);
  const ruleVersionVigente = ultimoConResultado?.resultadoCiclo?.ruleVersion as string | undefined;
  const tendenciaIndice = [...ciclos]
    .reverse()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
    .filter((c: any) => c.resultadoCiclo?.ruleVersion === ruleVersionVigente)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
    .map((c: any) => c.resultadoCiclo.indiceIntegracion as number);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href="/dashboard" className="text-sm text-slate-500 underline">
          ← Volver al panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Ciclos de pulso</h1>
        <p className="text-sm text-slate-600">
          Cada ciclo envía el cuestionario a los responsables de las conexiones completas y calcula
          salud, criticidad y riesgo reales al cerrarse.
        </p>
      </div>

      {sesion.rol === "ADMINISTRADOR" && !hayCicloAbierto && <AbrirCicloBoton />}

      {tendenciaIndice.length > 1 && (
        <div className="rounded border border-slate-200 p-4">
          <p className="text-sm text-slate-500">Tendencia del índice de integración</p>
          <p className="mt-1 text-lg font-medium">{tendenciaIndice.map((v) => v.toFixed(0)).join(" → ")}</p>
        </div>
      )}

      {ciclos.length > 0 ? (
        <ul className="flex flex-col divide-y divide-slate-200 rounded border border-slate-200">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003) */}
          {ciclos.map((ciclo: any) => (
            <li key={ciclo.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-sm">
                  {/* S10-09 -- abiertoEn es un instante real (@default(now())
                      en prisma/schema.prisma), no un periodo calendario:
                      FechaLocal (Componente de Cliente) lo traduce a la
                      zona del navegador de quien mira, en vez de a la
                      zona del servidor. */}
                  Ciclo del <FechaLocal valor={ciclo.abiertoEn} locale="es-AR" />
                  {" — "}
                  <span className={ciclo.estado === "ABIERTO" ? "text-amber-600" : "text-slate-500"}>
                    {ciclo.estado === "ABIERTO" ? "abierto" : "cerrado"}
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {ciclo.coberturaRespuesta != null && `Cobertura: ${ciclo.coberturaRespuesta.toFixed(0)}%`}
                  {ciclo.coberturaRespuesta != null && ciclo.resultadoCiclo && " · "}
                  {ciclo.resultadoCiclo &&
                    `Índice de integración: ${ciclo.resultadoCiclo.indiceIntegracion.toFixed(0)}`}
                </p>
                {ciclo.estado === "CERRADO" && ciclo.coberturaRespuesta === 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    Sin respuestas válidas: por eso la cobertura y el índice son 0.
                  </p>
                )}
              </div>
              <span className="flex items-center gap-3">
                {ciclo.estado === "ABIERTO" && sesion.rol === "RESPONSABLE" && sesion.eslabonId && (
                  <Link
                    href={`/dashboard/ciclos/${ciclo.id}/responder`}
                    className="text-xs text-slate-500 underline hover:text-slate-700"
                  >
                    Responder cuestionario
                  </Link>
                )}
                {ciclo.estado === "ABIERTO" && sesion.rol === "ADMINISTRADOR" && (
                  <CerrarCicloBoton cicloId={ciclo.id} />
                )}
                {ciclo.estado === "CERRADO" && (
                  <Link
                    href={`/dashboard/ciclos/${ciclo.id}`}
                    className="text-xs text-slate-500 underline hover:text-slate-700"
                  >
                    Ver resultados
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">Todavía no se abrió ningún ciclo de pulso.</p>
      )}
    </main>
  );
}
