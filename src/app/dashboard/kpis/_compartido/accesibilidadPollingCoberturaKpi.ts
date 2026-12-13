// Helpers puros para decidir CUANDO anunciar (region viva) un cambio de
// fase durante el polling del paso "resultado" de
// ImportadorCoberturaWizard.tsx -- incremento de accesibilidad,
// 2026-12-13.
//
// El polling original (ver el useEffect de "paso === resultado" en ese
// archivo) consulta el estado real de la importacion cada 2.5 segundos
// hasta que el job termina (CONFIRMADA con procesadaEn, o ERROR) o se
// alcanza un tope de intentos. Anunciar el estado en CADA respuesta del
// polling generaria un anuncio repetido cada 2.5 segundos mientras la
// importacion sigue pendiente -- exactamente lo que se pidio evitar.
//
// calcularFaseResultadoImportacionCobertura reduce la respuesta completa
// de la API a solo 3 fases posibles, y debeAnunciarNuevaFase compara la
// ultima fase anunciada contra la actual para anunciar unicamente al
// llegar a un estado TERMINAL (error u ok), una sola vez -- nunca
// mientras sigue "pendiente", y nunca dos veces para el mismo estado
// terminal.
//
// Deliberadamente puros y sin fetch/temporizadores/estado de React --
// se prueban aislados, sin montar el componente ni simular el paso del
// tiempo.

export type FaseResultadoImportacionCobertura = "pendiente" | "error" | "ok";

interface EstadoImportacionParaFase {
  estado?: "PENDIENTE_REVISION" | "CONFIRMADA" | "DESCARTADA" | "ERROR";
  procesadaEn?: string | null;
}

export function calcularFaseResultadoImportacionCobertura(
  estado: EstadoImportacionParaFase | null | undefined,
): FaseResultadoImportacionCobertura {
  if (!estado) return "pendiente";
  if (estado.estado === "ERROR") return "error";
  if (estado.estado === "CONFIRMADA" && !!estado.procesadaEn) return "ok";
  return "pendiente";
}

export function debeAnunciarNuevaFase(
  faseAnterior: FaseResultadoImportacionCobertura | null,
  faseActual: FaseResultadoImportacionCobertura,
): boolean {
  // Solo se anuncia al llegar a un estado terminal, y solo la primera vez
  // que se detecta ese estado -- nunca se repite el mismo anuncio en
  // cada poll mientras sigue "pendiente", ni se vuelve a anunciar el
  // mismo estado terminal si por alguna razon el efecto se reejecuta.
  return faseActual !== "pendiente" && faseAnterior !== faseActual;
}

export function mensajeAnuncioFaseResultadoImportacionCobertura(
  fase: FaseResultadoImportacionCobertura,
): string {
  if (fase === "error") return "La importación terminó en error.";
  if (fase === "ok") return "Importación procesada correctamente.";
  return "";
}
