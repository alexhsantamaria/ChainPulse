// Pruebas -- sugerirCodigoCualitativo() (I6-24, capa 2 de citas
// cualitativas).
import { describe, expect, it } from "vitest";
import {
  sugerirCodigoCualitativo,
  UMBRAL_SIMILITUD_SUGERENCIA_CODIGO,
  type CitaCodificadaParaSugerencia,
} from "../sugerenciaCodigoCualitativo";

function cita(
  citaId: string,
  texto: string,
  codigoId: string,
): CitaCodificadaParaSugerencia {
  return { citaId, texto, codigoId };
}

describe("sugerirCodigoCualitativo", () => {
  it("devuelve null sin ninguna cita ya codificada", () => {
    expect(sugerirCodigoCualitativo("el proveedor no avisó a tiempo", [])).toBeNull();
  });

  it("devuelve null si el texto nuevo no tiene tokens con señal (todo stopwords o muy corto)", () => {
    const codificadas = [cita("c1", "el proveedor no avisó a tiempo sobre el retraso", "retraso")];

    expect(sugerirCodigoCualitativo("el la de", codificadas)).toBeNull();
  });

  it("sugiere el codigo de la cita mas parecida cuando supera el umbral", () => {
    const codificadas = [
      cita("c1", "el proveedor no avisó a tiempo sobre el retraso en aduanas", "retraso_aduanas"),
      cita("c2", "no tenemos visibilidad de inventario entre almacenes", "falta_visibilidad"),
    ];

    const sugerencia = sugerirCodigoCualitativo(
      "el proveedor avisó tarde del retraso en aduanas otra vez",
      codificadas,
    );

    expect(sugerencia).not.toBeNull();
    expect(sugerencia?.codigoId).toBe("retraso_aduanas");
    expect(sugerencia?.citaIdMasParecida).toBe("c1");
    expect(sugerencia?.similitud).toBeGreaterThanOrEqual(UMBRAL_SIMILITUD_SUGERENCIA_CODIGO);
  });

  it("no sugiere nada si ninguna cita codificada supera el umbral de similitud", () => {
    const codificadas = [cita("c1", "el clima afecto la cosecha este trimestre", "clima")];

    const sugerencia = sugerirCodigoCualitativo(
      "el sistema de facturacion se cayó durante dos horas",
      codificadas,
    );

    expect(sugerencia).toBeNull();
  });

  it("en empate de similitud, se queda con la primera encontrada (determinista)", () => {
    const codificadas = [
      cita("c1", "retraso en aduanas por documentacion incompleta", "codigo_a"),
      cita("c2", "retraso en aduanas por documentacion incompleta", "codigo_b"),
    ];

    const sugerencia = sugerirCodigoCualitativo(
      "retraso en aduanas por documentacion incompleta otra vez",
      codificadas,
    );

    expect(sugerencia?.codigoId).toBe("codigo_a");
  });

  it("mismo input siempre da el mismo resultado (determinista)", () => {
    const codificadas = [cita("c1", "falta de visibilidad entre almacenes y transporte", "falta_visibilidad")];
    const texto = "no hay visibilidad del transporte entre almacenes";

    const primera = sugerirCodigoCualitativo(texto, codificadas);
    const segunda = sugerirCodigoCualitativo(texto, codificadas);

    expect(primera).toEqual(segunda);
  });

  it("ignora diferencias de mayusculas/minusculas y tildes al comparar", () => {
    const codificadas = [cita("c1", "RETRASO en ADUANAS por documentación", "retraso_aduanas")];

    const sugerencia = sugerirCodigoCualitativo("retraso en aduanas por documentacion", codificadas);

    expect(sugerencia?.codigoId).toBe("retraso_aduanas");
  });
});
