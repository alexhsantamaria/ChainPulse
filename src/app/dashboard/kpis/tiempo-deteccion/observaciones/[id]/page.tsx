import DetalleObservacionKpi from "../../../_compartido/DetalleObservacionKpi";

export default async function DetalleTiempoDeteccionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DetalleObservacionKpi codigo="TIEMPO_DETECCION" id={id} />;
}
