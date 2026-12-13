// Pagina — P1 (flujo seguro de PreguntaSugerida): listado para
// CURADOR_METODOLOGICO. El guard de rol ya corrio en curaduria/layout.tsx
// (mismo criterio que investigador/datasets/page.tsx). Delega el
// contenido interactivo (filtro + paginación + fetch) al componente
// cliente -- este archivo no agrega logica propia.
import ListadoPreguntasSugeridasCliente from "./ListadoPreguntasSugeridasCliente";

export default function PreguntasSugeridasCuradorPage() {
  return <ListadoPreguntasSugeridasCliente />;
}
