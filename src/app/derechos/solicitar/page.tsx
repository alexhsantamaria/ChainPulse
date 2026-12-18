// Pagina -- paso 1 (Server Component): lee el evaluacionId opcional de
// la query string (cuando se llega desde el enlace agregado en
// ResultadoForm.tsx) para prellenar el campo, y delega al componente
// cliente. Mismo patron que evaluacion/[id]/resultado/page.tsx.
import SolicitudDerechosForm from "./SolicitudDerechosForm";

export default async function SolicitudDerechosPage({
  searchParams,
}: {
  searchParams: Promise<{ evaluacionId?: string }>;
}) {
  const { evaluacionId } = await searchParams;
  return <SolicitudDerechosForm evaluacionIdInicial={evaluacionId ?? ""} />;
}
