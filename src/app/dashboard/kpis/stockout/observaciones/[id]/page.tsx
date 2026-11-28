import DetalleObservacionKpi from "../../../_compartido/DetalleObservacionKpi";

export default async function DetalleObservacionStockoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DetalleObservacionKpi codigo="STOCKOUT" id={id} />;
}
