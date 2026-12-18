// Pagina — I6-24/I6-25, capa 5: listado de CitaCualitativa para
// CURADOR_METODOLOGICO. El guard de rol ya corrio en curaduria/layout.tsx
// (mismo criterio que preguntas-sugeridas/page.tsx). Delega el contenido
// interactivo (filtro + paginación + fetch) al componente cliente -- este
// archivo no agrega logica propia.
import ListadoCitasCualitativasCliente from "./ListadoCitasCualitativasCliente";

export default function CitasCualitativasCuradorPage() {
  return <ListadoCitasCualitativasCliente />;
}
