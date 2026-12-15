// Pruebas -- publicarPreguntaSugeridaComoBorrador() (I6-04, Opcion A).
// Mockea las tres piezas ya probadas por su cuenta
// (obtenerPreguntaSugeridaCuradorPorId, listarVersionesPorCodigo,
// corregirCuestionarioVersion/crearPreguntaVersion) -- esta suite solo
// verifica la ORQUESTACION: que validaciones ocurren en que orden, que
// version se elige como origen, y que la PreguntaVersion nueva queda
// con el shape fail-closed documentado (esNoPuntuable=true,
// opciones=[]).
import { beforeEach, describe, expect, it, vi } from "vitest";

const obtenerMock = vi.fn();
vi.mock("../curaduriaPreguntaSugerida", () => ({
  obtenerPreguntaSugeridaCuradorPorId: (...args: unknown[]) => obtenerMock(...args),
}));

const listarVersionesMock = vi.fn();
vi.mock("../../rf20/consultas", () => ({
  listarVersionesPorCodigo: (...args: unknown[]) => listarVersionesMock(...args),
}));

const corregirMock = vi.fn();
const crearPreguntaMock = vi.fn();
vi.mock("../../rf20/gobernanzaVersiones", () => ({
  corregirCuestionarioVersion: (...args: unknown[]) => corregirMock(...args),
  crearPreguntaVersion: (...args: unknown[]) => crearPreguntaMock(...args),
}));

function clienteFalso(totalCopiadas: number) {
  return { preguntaVersion: { count: vi.fn().mockResolvedValue(totalCopiadas) } } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("publicarPreguntaSugeridaComoBorrador", () => {
  it("1. sugerencia inexistente -- PREGUNTA_SUGERIDA_INEXISTENTE, nunca ramifica nada", async () => {
    obtenerMock.mockResolvedValue(null);
    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");

    const resultado = await publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", clienteFalso(0));

    expect(resultado).toEqual({ ok: false, motivo: "PREGUNTA_SUGERIDA_INEXISTENTE" });
    expect(listarVersionesMock).not.toHaveBeenCalled();
    expect(corregirMock).not.toHaveBeenCalled();
  });

  it("2. sugerencia en un estado distinto de APROBADA -- rechazada, nunca ramifica nada", async () => {
    obtenerMock.mockResolvedValue({ id: "preg-1", texto: "x", estado: "CANDIDATA" });
    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");

    const resultado = await publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", clienteFalso(0));

    expect(resultado).toEqual({ ok: false, motivo: "PREGUNTA_SUGERIDA_NO_APROBADA" });
    expect(listarVersionesMock).not.toHaveBeenCalled();
    expect(corregirMock).not.toHaveBeenCalled();
  });

  it("3. cuestionario sin ninguna version -- CUESTIONARIO_INEXISTENTE", async () => {
    obtenerMock.mockResolvedValue({ id: "preg-1", texto: "x", estado: "APROBADA" });
    listarVersionesMock.mockResolvedValue([]);
    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");

    const resultado = await publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", clienteFalso(0));

    expect(resultado).toEqual({ ok: false, motivo: "CUESTIONARIO_INEXISTENTE" });
    expect(corregirMock).not.toHaveBeenCalled();
  });

  it("4. prefiere ramificar desde la version PUBLICADA, no desde la mas reciente, cuando ambas existen", async () => {
    obtenerMock.mockResolvedValue({ id: "preg-1", texto: "¿Pregunta?", estado: "APROBADA" });
    listarVersionesMock.mockResolvedValue([
      { id: "v-borrador-3", numero: 3, estado: "BORRADOR", totalPreguntas: 8 },
      { id: "v-publicada-2", numero: 2, estado: "PUBLICADA", totalPreguntas: 8 },
    ]);
    corregirMock.mockResolvedValue({ id: "v-nueva-4", numero: 4 });
    crearPreguntaMock.mockResolvedValue({ ok: true, id: "pv-nueva" });
    const cliente = clienteFalso(8);
    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");

    const resultado = await publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", cliente);

    expect(corregirMock).toHaveBeenCalledWith("v-publicada-2", "curador-1", cliente);
    expect(resultado).toEqual({ ok: true, versionId: "v-nueva-4", numeroVersion: 4, preguntaVersionId: "pv-nueva" });
  });

  it("5. ramifica desde la mas reciente cuando todavia no hay ninguna PUBLICADA (bootstrap)", async () => {
    obtenerMock.mockResolvedValue({ id: "preg-1", texto: "¿Pregunta?", estado: "APROBADA" });
    listarVersionesMock.mockResolvedValue([{ id: "v-borrador-1", numero: 1, estado: "BORRADOR", totalPreguntas: 7 }]);
    corregirMock.mockResolvedValue({ id: "v-nueva-2", numero: 2 });
    crearPreguntaMock.mockResolvedValue({ ok: true, id: "pv-nueva" });

    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");
    const resultado = await publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", clienteFalso(7));

    expect(corregirMock).toHaveBeenCalledWith("v-borrador-1", "curador-1", expect.anything());
    expect(resultado).toEqual({ ok: true, versionId: "v-nueva-2", numeroVersion: 2, preguntaVersionId: "pv-nueva" });
  });

  it("6. codigo deriva del id de la sugerencia, orden es totalCopiadas+1, esNoPuntuable=true y opciones=[] siempre", async () => {
    obtenerMock.mockResolvedValue({ id: "clxxxxxxxxABCDEFGHIJ", texto: "¿Y los proveedores de nivel 2?", estado: "APROBADA" });
    listarVersionesMock.mockResolvedValue([{ id: "v-pub", numero: 5, estado: "PUBLICADA", totalPreguntas: 8 }]);
    corregirMock.mockResolvedValue({ id: "v-nueva", numero: 6 });
    crearPreguntaMock.mockResolvedValue({ ok: true, id: "pv-1" });

    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");
    await publicarPreguntaSugeridaComoBorrador("clxxxxxxxxABCDEFGHIJ", "curador-1", clienteFalso(8));

    expect(crearPreguntaMock).toHaveBeenCalledWith(
      expect.objectContaining({
        versionId: "v-nueva",
        codigo: "SUG-ABCDEFGHIJ",
        orden: 9,
        texto: "¿Y los proveedores de nivel 2?",
        esNoPuntuable: true,
        opciones: [],
      }),
      expect.anything(),
    );
  });

  it("7. crear_pregunta_version rechazada (no deberia pasar nunca) -- lanza, nunca silencia el error", async () => {
    obtenerMock.mockResolvedValue({ id: "preg-1", texto: "x", estado: "APROBADA" });
    listarVersionesMock.mockResolvedValue([{ id: "v-pub", numero: 1, estado: "PUBLICADA", totalPreguntas: 7 }]);
    corregirMock.mockResolvedValue({ id: "v-nueva", numero: 2 });
    crearPreguntaMock.mockResolvedValue({ ok: false, motivo: "VERSION_NO_ES_BORRADOR", id: "" });

    const { publicarPreguntaSugeridaComoBorrador } = await import("../publicarPreguntaSugeridaComoBorrador");
    await expect(
      publicarPreguntaSugeridaComoBorrador("preg-1", "curador-1", clienteFalso(7)),
    ).rejects.toThrow("RF20_CREAR_PREGUNTA_SUGERIDA_RECHAZADA:VERSION_NO_ES_BORRADOR");
  });
});
