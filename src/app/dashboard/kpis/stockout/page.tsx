// Pagina -- declaracion de observaciones Stockout, nivel 1 (manual, una
// sola observacion) y nivel 2 (pegado tabular). Autorizado por Alex
// 2026-11-28 -- ver docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
// Mismo patron que kpis/lead-time/page.tsx.
//
// Solo ADMINISTRADOR -- mismo criterio que el resto del catalogo:
// requireAdminOrRedirect().
import Link from "next/link";
import { requireAdminOrRedirect } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import DeclaracionStockoutWizard from "./DeclaracionStockoutWizard";

/** periodoInicio/periodoFin son date-only, persistidas a medianoche UTC
 * exacta (ver parsearPeriodoEstrictoUTC() en
 * infra/kpis/stockout/declarar.ts) -- timeZone: "UTC" evita el defecto ya
 * corregido en Fill Rate/OTIF/Lead time (2026-11-16/27): sin esto, en una
 * zona de offset negativo (ej. America/Lima) la medianoche UTC se
 * muestra un dia antes en hora local. */
function formatearFecha(fecha: Date): string {
  return fecha.toLocaleDateString("es-PE", { year: "numeric", month: "short", day: "2-digit", timeZone: "UTC" });
}

function formatearPorcentaje(valor: number | null): string {
  if (valor === null) return "--";
  return `${(valor * 100).toFixed(1)}%`;
}

export default async function DeclaracionStockoutPage() {
  const sesion = await requireAdminOrRedirect();

  const client = tenantClient(sesion.empresaId);
  const [cadenas, observaciones] = await Promise.all([
    client.cadena.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, nombre: true } }),
    client.observacionKpi.findMany({
      where: { definicionKpi: { codigo: "STOCKOUT" } },
      orderBy: { periodoInicio: "desc" },
      take: 20,
      include: { cadena: { select: { nombre: true } } },
    }),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-12">
      <div>
        <Link href="/dashboard" className="text-sm text-slate-500 underline">
          ← Volver al panel
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Declarar Stockout</h1>
        <p className="text-sm text-slate-600">
          Declará una observación de Stockout a mano (una sola observación: SKU, ubicación, fecha de corte y stock
          disponible) o pegando una tabla con varias observaciones -- se calcula en el servidor, usando la zona
          horaria configurada para la cadena (o la del catálogo si la cadena no tiene una propia), y se previsualiza
          antes de confirmar.
        </p>
      </div>

      {cadenas.length === 0 ? (
        <p className="text-sm text-slate-500">
          Todavía no declaraste ninguna cadena.{" "}
          <Link href="/dashboard/cadenas" className="underline">
            Declará una cadena primero
          </Link>
          .
        </p>
      ) : (
        <DeclaracionStockoutWizard cadenas={cadenas} />
      )}

      <div>
        <h2 className="mb-2 font-medium">Historial reciente</h2>
        {observaciones.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no hay ninguna observación Stockout declarada.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200 rounded border border-slate-200">
            {observaciones.map((obs) => (
              <li key={obs.id}>
                <Link
                  href={`/dashboard/kpis/stockout/observaciones/${obs.id}`}
                  className="flex flex-col gap-1 px-4 py-3 text-sm hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium">{obs.cadena.nombre}</p>
                    <p className="text-xs text-slate-500">
                      {formatearFecha(obs.periodoInicio)} – {formatearFecha(obs.periodoFin)} · {obs.fuente}
                    </p>
                  </div>
                  <span className="self-start rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 sm:self-center">
                    Stockout: {formatearPorcentaje(obs.valor)} · Ver detalle →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
