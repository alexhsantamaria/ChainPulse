import DetalleObservacionKpi from "../../../_compartido/DetalleObservacionKpi";

export default async function DetalleObservacionVariabilidadLeadTimePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DetalleObservacionKpi codigo="VARIABILIDAD_LEAD_TIME" id={id} />;
}
