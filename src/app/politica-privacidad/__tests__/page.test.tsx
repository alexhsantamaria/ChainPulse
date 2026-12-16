// @vitest-environment jsdom
//
// La pagina publica NUNCA debe mostrar el texto legal con datos
// faltantes -- mientras DATOS_LEGALES_PENDIENTES tenga algun campo en
// null (el estado real de partida), solo debe verse el aviso neutro de
// "en preparacion". Solo con los 5 datos completos debe verse el texto
// legal real, con esos datos insertados.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DATOS_LEGALES_PENDIENTES } from "@/infra/legal/politicaPrivacidad";
import PoliticaPrivacidadPage from "../page";

type ClavesDatosLegales = keyof typeof DATOS_LEGALES_PENDIENTES;

function restablecerAPendiente() {
  for (const clave of Object.keys(DATOS_LEGALES_PENDIENTES) as ClavesDatosLegales[]) {
    DATOS_LEGALES_PENDIENTES[clave] = null;
  }
}

afterEach(() => {
  cleanup();
  restablecerAPendiente();
});

describe("PoliticaPrivacidadPage", () => {
  it("con datos legales pendientes (estado real de partida), muestra el aviso neutro, nunca texto con huecos", () => {
    render(<PoliticaPrivacidadPage />);

    expect(screen.getByText(/terminando de publicar/i)).toBeTruthy();
    expect(screen.queryByText(/derechos ARCO/i)).toBeNull();
    expect(screen.queryByText("null")).toBeNull();
  });

  it("con los 5 datos legales completos, publica el texto real con esos datos insertados", () => {
    DATOS_LEGALES_PENDIENTES.razonSocial = "ChainPulse SAC";
    DATOS_LEGALES_PENDIENTES.ruc = "20123456789";
    DATOS_LEGALES_PENDIENTES.domicilioLegal = "Av. Ejemplo 123, Lima, Perú";
    DATOS_LEGALES_PENDIENTES.correoContactoPrivacidad = "privacidad@chainpulse.pe";
    DATOS_LEGALES_PENDIENTES.estadoInscripcionAnpd = "En trámite desde 2027-01-15";

    render(<PoliticaPrivacidadPage />);

    expect(screen.getByText(/ChainPulse SAC/)).toBeTruthy();
    expect(screen.getByText(/derechos ARCO/i)).toBeTruthy();
    expect(screen.queryByText(/terminando de publicar/i)).toBeNull();
    expect(screen.getAllByText("privacidad@chainpulse.pe").length).toBeGreaterThan(0);
  });
});
