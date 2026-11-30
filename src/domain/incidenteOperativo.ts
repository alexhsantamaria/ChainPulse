export const MAX_REFERENCIA_INCIDENTE = 120;
export const MAX_TITULO_INCIDENTE = 240;

export interface EntradaIncidenteOperativo {
  cadenaId: string;
  referencia: string;
  titulo: string;
  ocurrioEn: string | Date;
  interrumpioEn?: string | Date | null;
  detectadoEn?: string | Date | null;
  decididoEn?: string | Date | null;
  recuperadoEn?: string | Date | null;
}

export interface IncidenteOperativoValidado {
  cadenaId: string;
  referencia: string;
  referenciaClave: string;
  titulo: string;
  ocurrioEn: Date;
  interrumpioEn: Date | null;
  detectadoEn: Date | null;
  decididoEn: Date | null;
  recuperadoEn: Date | null;
}

export type ResultadoValidarIncidenteOperativo =
  | { ok: true; datos: IncidenteOperativoValidado }
  | { ok: false; error: "DATOS_INVALIDOS" | "LINEA_TEMPORAL_INVALIDA" };

export function normalizarReferenciaIncidente(referencia: string): string {
  return referencia.trim().replace(/\s+/g, " ").toLowerCase();
}

function fechaOpcional(valor: string | Date | null | undefined): Date | null | undefined {
  if (valor === null || valor === undefined || valor === "") return null;
  const fecha = valor instanceof Date ? new Date(valor.getTime()) : new Date(valor);
  return Number.isFinite(fecha.getTime()) ? fecha : undefined;
}

export function validarIncidenteOperativo(entrada: unknown): ResultadoValidarIncidenteOperativo {
  if (typeof entrada !== "object" || entrada === null || Array.isArray(entrada)) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const candidato = entrada as Partial<EntradaIncidenteOperativo>;
  if (
    typeof candidato.cadenaId !== "string" ||
    typeof candidato.referencia !== "string" ||
    typeof candidato.titulo !== "string" ||
    !(typeof candidato.ocurrioEn === "string" || candidato.ocurrioEn instanceof Date)
  ) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const fechasOpcionales = [candidato.interrumpioEn, candidato.detectadoEn, candidato.decididoEn, candidato.recuperadoEn];
  if (fechasOpcionales.some((valor) => valor !== null && valor !== undefined && typeof valor !== "string" && !(valor instanceof Date))) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }
  const entradaValidada = candidato as EntradaIncidenteOperativo;
  const cadenaId = entradaValidada.cadenaId.trim();
  const referencia = entradaValidada.referencia.trim().replace(/\s+/g, " ");
  const titulo = entradaValidada.titulo.trim().replace(/\s+/g, " ");
  if (
    !cadenaId ||
    !referencia ||
    referencia.length > MAX_REFERENCIA_INCIDENTE ||
    !titulo ||
    titulo.length > MAX_TITULO_INCIDENTE
  ) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  const ocurrioEn = fechaOpcional(entradaValidada.ocurrioEn);
  const interrumpioEn = fechaOpcional(entradaValidada.interrumpioEn);
  const detectadoEn = fechaOpcional(entradaValidada.detectadoEn);
  const decididoEn = fechaOpcional(entradaValidada.decididoEn);
  const recuperadoEn = fechaOpcional(entradaValidada.recuperadoEn);
  if (!ocurrioEn || interrumpioEn === undefined || detectadoEn === undefined || decididoEn === undefined || recuperadoEn === undefined) {
    return { ok: false, error: "DATOS_INVALIDOS" };
  }

  if (
    (interrumpioEn && interrumpioEn < ocurrioEn) ||
    (detectadoEn && detectadoEn < ocurrioEn) ||
    (decididoEn && (!detectadoEn || decididoEn < detectadoEn)) ||
    (recuperadoEn && (!interrumpioEn || recuperadoEn < interrumpioEn))
  ) {
    return { ok: false, error: "LINEA_TEMPORAL_INVALIDA" };
  }

  return {
    ok: true,
    datos: {
      cadenaId,
      referencia,
      referenciaClave: normalizarReferenciaIncidente(referencia),
      titulo,
      ocurrioEn,
      interrumpioEn,
      detectadoEn,
      decididoEn,
      recuperadoEn,
    },
  };
}
