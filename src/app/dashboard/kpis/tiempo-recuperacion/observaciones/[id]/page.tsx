import DetalleObservacionKpi from "../../../_compartido/DetalleObservacionKpi";

export default async function DetalleTiempoRecuperacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DetalleObservacionKpi codigo="TIEMPO_RECUPERACION" id={id} />;
}
