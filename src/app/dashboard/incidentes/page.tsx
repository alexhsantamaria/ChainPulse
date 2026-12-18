import Link from "next/link";
import { requireAdminOrRedirect } from "@/infra/auth/session";
import { tenantClient } from "@/infra/prisma/tenantClient";
import RegistroIncidenteForm from "./RegistroIncidenteForm";
import FechaLocal from "../_compartido/FechaLocal";

export default async function IncidentesPage() {
  const sesion = await requireAdminOrRedirect();
  const cliente = tenantClient(sesion.empresaId);
  const [cadenas, incidentes] = await Promise.all([
    cliente.cadena.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, nombre: true } }),
    cliente.incidenteOperativo.findMany({
      orderBy: [{ ocurrioEn: "desc" }, { id: "desc" }],
      take: 50,
      include: { cadena: { select: { nombre: true } } },
    }),
  ]);
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-12">
      <div><Link href="/dashboard" className="text-sm underline">← Volver al panel</Link><h1 className="mt-2 text-2xl font-semibold">Incidentes operativos</h1><p className="text-sm text-slate-600">Registro común para los tiempos de detección, decisión y recuperación.</p></div>
      {cadenas.length > 0 ? <RegistroIncidenteForm cadenas={cadenas} /> : <p>Primero debés crear una cadena.</p>}
      <section><h2 className="mb-2 font-medium">Incidentes recientes</h2>{incidentes.length === 0 ? <p className="text-sm text-slate-500">Todavía no hay incidentes.</p> : <ul className="divide-y rounded border">{incidentes.map((incidente) => <li key={incidente.id} className="p-3 text-sm"><strong>{incidente.referencia}</strong> · {incidente.titulo}<div className="text-xs text-slate-500">{incidente.cadena.nombre} · <FechaLocal valor={incidente.ocurrioEn} locale="es-PE" conHora /></div></li>)}</ul>}</section>
    </main>
  );
}
