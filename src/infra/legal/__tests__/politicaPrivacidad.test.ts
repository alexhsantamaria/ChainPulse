// Fail-closed: datosLegalesCompletos()/politicaPrivacidadListaParaPublicar()
// deben devolver null/false mientras falte CUALQUIERA de los 5 datos
// legales, y devolver los datos/true solo cuando los 5 estan presentes.
// DATOS_LEGALES_PENDIENTES nace en null a proposito (nadie los llena
// todavia) -- estas pruebas simulan que Alex los completa, uno por uno,
// para confirmar que ninguno se puede "saltar".
import { afterEach, describe, expect, it } from "vitest";
import {
  DATOS_LEGALES_PENDIENTES,
  datosLegalesCompletos,
  politicaPrivacidadListaParaPublicar,
} from "../politicaPrivacidad";

type ClavesDatosLegales = keyof typeof DATOS_LEGALES_PENDIENTES;

const DATOS_DE_PRUEBA: Record<ClavesDatosLegales, string> = {
  razonSocial: "ChainPulse SAC",
  ruc: "20123456789",
  domicilioLegal: "Av. Ejemplo 123, Lima, Perú",
  correoContactoPrivacidad: "privacidad@chainpulse.pe",
  estadoInscripcionAnpd: "En trámite desde 2027-01-15",
};

function restablecerAPendiente() {
  for (const clave of Object.keys(DATOS_LEGALES_PENDIENTES) as ClavesDatosLegales[]) {
    DATOS_LEGALES_PENDIENTES[clave] = null;
  }
}

afterEach(() => {
  restablecerAPendiente();
});

describe("datosLegalesCompletos / politicaPrivacidadListaParaPublicar", () => {
  it("con los 5 datos en null (estado real de partida), no esta lista para publicar", () => {
    expect(datosLegalesCompletos()).toBeNull();
    expect(politicaPrivacidadListaParaPublicar()).toBe(false);
  });

  it.each(Object.keys(DATOS_DE_PRUEBA) as ClavesDatosLegales[])(
    "si falta solo '%s', sigue sin estar lista para publicar",
    (claveFaltante) => {
      for (const clave of Object.keys(DATOS_DE_PRUEBA) as ClavesDatosLegales[]) {
        DATOS_LEGALES_PENDIENTES[clave] = clave === claveFaltante ? null : DATOS_DE_PRUEBA[clave];
      }

      expect(datosLegalesCompletos()).toBeNull();
      expect(politicaPrivacidadListaParaPublicar()).toBe(false);
    },
  );

  it("con los 5 datos presentes, esta lista para publicar y los devuelve tipados", () => {
    for (const clave of Object.keys(DATOS_DE_PRUEBA) as ClavesDatosLegales[]) {
      DATOS_LEGALES_PENDIENTES[clave] = DATOS_DE_PRUEBA[clave];
    }

    expect(datosLegalesCompletos()).toEqual(DATOS_DE_PRUEBA);
    expect(politicaPrivacidadListaParaPublicar()).toBe(true);
  });
});
