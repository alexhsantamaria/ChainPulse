import Link from "next/link";
import { requireAdminOrRedirect } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import DeclaracionTiempoDeteccionWizard from "./DeclaracionTiempoDeteccionWizard";

function formatearFecha(fecha: Date): string {
  return fecha.toLocaleDateString("es-PE", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
}

function formatearHoras(valor: number | null): string {
  return valor === null ? "--" : `${valor.toFixed(1)} horas`;
}

export default async function TiempoDeteccionPage() {
  const sesion = await requireAdminOrRedirect();
  const cliente = tenantClient(sesion.empresaId);
  const [cadenas, observaciones] = await Promise.all([
    cliente.cadena.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, nombre: true } }),
    cliente.observacionKpi.findMany({
      where: { definicionKpi: { codigo: "TIEMPO_DETECCION" } },
      orderBy: { periodoInicio: "desc" },
      take: 20,
      include: { cadena: { select: { nombre: true } } },
    }),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href="/dashboard" className="text-sm text-slate-500 underline">← Volver al panel</Link>
        <h1 className="mt-2 text-2xl font-semibold">Tiempo de detección</h1>
        <p className="text-sm text-slate-600">
          Calculá el promedio entre la ocurrencia y la detección de los incidentes registrados durante un período.
          Los incidentes sin fecha de detección se informan como incompletos y nunca se convierten en cero.
        </p>
        <Link href="/dashboard/incidentes" className="mt-2 inline-block text-sm font-medium underline">
          Registrar o consultar incidentes →
        </Link>
      </div>

      {cadenas.length === 0 ? (
        <p className="text-sm text-slate-500">Primero debés crear una cadena.</p>
      ) : (
        <DeclaracionTiempoDeteccionWizard cadenas={cadenas} />
      )}

      <section>
        <h2 className="mb-2 font-medium">Historial reciente</h2>
        {observaciones.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no hay observaciones de Tiempo de detección.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200 rounded border border-slate-200">
            {observaciones.map((observacion) => (
              <li key={observacion.id}>
                <Link
                  href={`/dashboard/kpis/tiempo-deteccion/observaciones/${observacion.id}`}
                  className="flex flex-col gap-1 px-4 py-3 text-sm hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium">{observacion.cadena.nombre}</p>
                    <p className="text-xs text-slate-500">
                      {formatearFecha(observacion.periodoInicio)} – {formatearFecha(observacion.periodoFin)}
                    </p>
                  </div>
                  <span className="self-start rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 sm:self-center">
                    {formatearHoras(observacion.valor)} · Ver detalle →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
