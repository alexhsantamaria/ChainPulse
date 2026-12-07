// Pruebas focalizadas -- retirarDatasetVersion/retirarDatasetVersionBorradorVacio
// (src/infra/investigacion/retiroDataset.ts, PR10). Nunca construye un
// PrismaClient real -- cliente falso minimo, mismo criterio que el resto
// de pruebas de infra/investigacion de este PR. SEGUNDA reescritura:
// alineada con la SEXTA ronda de correccion (2026-12-07, bloqueo P1 de
// concurrencia -- retirarDatasetVersionBorradorVacio() ahora reverifica
// todo DENTRO de su propia transaccion bajo SELECT ... FOR UPDATE, en vez
// de confiar en conteos hechos antes por el llamador).
import { describe, expect, it, vi } from "vitest";
import { retirarDatasetVersion, retirarDatasetVersionBorradorVacio } from "../retiroDataset";

function clienteFalso(count: number) {
  const updateManyMock = vi.fn().mockResolvedValue({ count });
  return { cliente: { datasetVersion: { updateMany: updateManyMock } }, updateManyMock };
}

describe("retirarDatasetVersion", () => {
  it("transiciona PUBLICADO -> RETIRADO, seteando retiradoEn, condicional sobre el estado observado (where estado=PUBLICADO)", async () => {
    const { cliente, updateManyMock } = clienteFalso(1);
    const ahora = new Date("2026-12-07T00:00:00.000Z");

    const resultado = await retirarDatasetVersion(cliente, "ds-1", ahora);

    expect(resultado).toEqual({ retirado: true });
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: "ds-1", estado: "PUBLICADO" },
      data: { estado: "RETIRADO", retiradoEn: ahora },
    });
  });

  it("idempotente: una version ya RETIRADA (0 filas afectadas por la condicion where) es un no-op seguro, nunca un error", async () => {
    const { cliente } = clienteFalso(0);

    const resultado = await retirarDatasetVersion(cliente, "ds-1", new Date());

    expect(resultado).toEqual({ retirado: false });
  });

  it("idempotente tambien si la version no existe o sigue en BORRADOR (misma senal 0 filas, mismo tratamiento no-op)", async () => {
    const { cliente } = clienteFalso(0);

    const resultado = await retirarDatasetVersion(cliente, "ds-inexistente-o-borrador", new Date());

    expect(resultado).toEqual({ retirado: false });
  });

  it("nunca cuenta exito si otra transaccion ya cambio la fila mientras tanto (carrera -- updateMany devuelve count=0)", async () => {
    const { cliente, updateManyMock } = clienteFalso(0);

    const resultado = await retirarDatasetVersion(cliente, "ds-1", new Date());

    expect(resultado.retirado).toBe(false);
    expect(updateManyMock).toHaveBeenCalledTimes(1);
  });
});

// ============================================================
// retirarDatasetVersionBorradorVacio -- reescrita en la SEXTA ronda de
// correccion (2026-12-07, bloqueo P1 de concurrencia): ya NO confia en
// conteos hechos por el llamador antes de abrir la transaccion. Simula
// `SELECT ... FOR UPDATE` (tx.$queryRaw, tagged template -- se invoca
// como funcion con (strings, ...valores), nunca como string plano) +
// reconteo de DatasetContribution/SolicitudExportacionInvestigador DENTRO
// de la "transaccion" (el objeto `tx` falso), todo antes del updateMany
// final.
// ============================================================
interface OpcionesClienteAtomico {
  /** undefined simula que el SELECT ... FOR UPDATE no encontro ninguna fila. */
  fila?: { id: string; estado: string };
  totalContribuciones?: number;
  totalSolicitudes?: number;
  countUpdateMany?: number;
}

function clienteFalsoAtomico(opciones: OpcionesClienteAtomico) {
  const queryRawMock = vi.fn().mockResolvedValue(opciones.fila ? [opciones.fila] : []);
  const countContribucionesMock = vi.fn().mockResolvedValue(opciones.totalContribuciones ?? 0);
  const countSolicitudesMock = vi.fn().mockResolvedValue(opciones.totalSolicitudes ?? 0);
  const updateManyMock = vi.fn().mockResolvedValue({ count: opciones.countUpdateMany ?? 1 });
  // $queryRaw de Prisma se invoca como tagged template -- tx.$queryRaw`SELECT...`
  // se traduce a tx.$queryRaw(stringsArray, ...valores). Un vi.fn() normal
  // acepta esa forma de llamada sin problema (solo le importan los args).
  const tx = {
    $queryRaw: queryRawMock,
    datasetContribution: { count: countContribucionesMock },
    solicitudExportacionInvestigador: { count: countSolicitudesMock },
    datasetVersion: { updateMany: updateManyMock },
  };
  return { tx, queryRawMock, countContribucionesMock, countSolicitudesMock, updateManyMock };
}

describe("retirarDatasetVersionBorradorVacio", () => {
  it("exito: SELECT ... FOR UPDATE encuentra la fila BORRADOR, la reverificacion dentro de la transaccion confirma 0 contribuciones y 0 solicitudes -- transiciona a RETIRADO", async () => {
    const { tx, updateManyMock } = clienteFalsoAtomico({
      fila: { id: "ds-vacia-1", estado: "BORRADOR" },
      totalContribuciones: 0,
      totalSolicitudes: 0,
    });
    const ahora = new Date("2026-12-07T00:00:00.000Z");

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", ahora);

    expect(resultado).toEqual({ retirado: true });
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { id: "ds-vacia-1", estado: "BORRADOR" },
      data: { estado: "RETIRADO", retiradoEn: ahora },
    });
  });

  it("nunca usa la condicion where de retirarDatasetVersion (PUBLICADO) -- son dos transiciones distintas, cada una con su propia precondicion", async () => {
    const { tx, updateManyMock } = clienteFalsoAtomico({ fila: { id: "ds-vacia-1", estado: "BORRADOR" } });
    const ahora = new Date("2026-12-07T00:00:00.000Z");

    await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", ahora);

    expect(updateManyMock).not.toHaveBeenCalledWith({
      where: { id: "ds-vacia-1", estado: "PUBLICADO" },
      data: { estado: "RETIRADO", retiradoEn: ahora },
    });
  });

  it("NO_ENCONTRADA: el SELECT ... FOR UPDATE no encuentra ninguna fila -- nunca reconteo ni updateMany despues de esto", async () => {
    const { tx, countContribucionesMock, countSolicitudesMock, updateManyMock } = clienteFalsoAtomico({});

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-inexistente", new Date());

    expect(resultado).toEqual({ retirado: false, motivo: "NO_ENCONTRADA" });
    expect(countContribucionesMock).not.toHaveBeenCalled();
    expect(countSolicitudesMock).not.toHaveBeenCalled();
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("ESTADO_INESPERADO: la fila bloqueada ya no esta en BORRADOR (p.ej. otra corrida la publico/retiro justo antes de este lock) -- nunca reconteo ni updateMany despues de esto", async () => {
    const { tx, countContribucionesMock, countSolicitudesMock, updateManyMock } = clienteFalsoAtomico({
      fila: { id: "ds-1", estado: "PUBLICADO" },
    });

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-1", new Date());

    expect(resultado).toEqual({ retirado: false, motivo: "ESTADO_INESPERADO" });
    expect(countContribucionesMock).not.toHaveBeenCalled();
    expect(countSolicitudesMock).not.toHaveBeenCalled();
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("CONTRIBUCIONES_PRESENTES (bloqueo de concurrencia, SEXTA ronda -- el caso central del interleaving): el chequeo externo del llamador pudo haber visto 0 contribuciones, pero la reverificacion de ESTA funcion -- ya con la fila bloqueada por FOR UPDATE -- encuentra 1: una contribucion se inserto en la ventana entre ese chequeo externo y este retiro (el job de construccion real corriendo concurrentemente). Falla cerrado -- NUNCA transiciona, el updateMany final jamas se invoca", async () => {
    const { tx, updateManyMock } = clienteFalsoAtomico({
      fila: { id: "ds-vacia-1", estado: "BORRADOR" },
      totalContribuciones: 1,
      totalSolicitudes: 0,
    });

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", new Date());

    expect(resultado).toEqual({ retirado: false, motivo: "CONTRIBUCIONES_PRESENTES" });
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("SOLICITUDES_PRESENTES (mismo bloqueo de concurrencia, caso equivalente con una solicitud en vez de una contribucion): 0 contribuciones pero 1 solicitud aparecida en la misma ventana -- falla cerrado igual, el updateMany final jamas se invoca", async () => {
    const { tx, updateManyMock } = clienteFalsoAtomico({
      fila: { id: "ds-vacia-1", estado: "BORRADOR" },
      totalContribuciones: 0,
      totalSolicitudes: 1,
    });

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", new Date());

    expect(resultado).toEqual({ retirado: false, motivo: "SOLICITUDES_PRESENTES" });
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("CARRERA_PERDIDA: la reverificacion completa pasa (BORRADOR, 0 contribuciones, 0 solicitudes) pero el updateMany final afecta 0 filas -- defensa en profundidad, nunca se asume exito sin que el conteo afectado lo confirme", async () => {
    const { tx } = clienteFalsoAtomico({
      fila: { id: "ds-vacia-1", estado: "BORRADOR" },
      totalContribuciones: 0,
      totalSolicitudes: 0,
      countUpdateMany: 0,
    });

    const resultado = await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", new Date());

    expect(resultado).toEqual({ retirado: false, motivo: "CARRERA_PERDIDA" });
  });

  it("reconteo de contribuciones/solicitudes usa siempre el datasetVersionId exacto, nunca un filtro mas amplio", async () => {
    const { tx, countContribucionesMock, countSolicitudesMock } = clienteFalsoAtomico({
      fila: { id: "ds-vacia-1", estado: "BORRADOR" },
    });

    await retirarDatasetVersionBorradorVacio(tx, "ds-vacia-1", new Date());

    expect(countContribucionesMock).toHaveBeenCalledWith({ where: { datasetVersionId: "ds-vacia-1" } });
    expect(countSolicitudesMock).toHaveBeenCalledWith({ where: { datasetVersionId: "ds-vacia-1" } });
  });
});
