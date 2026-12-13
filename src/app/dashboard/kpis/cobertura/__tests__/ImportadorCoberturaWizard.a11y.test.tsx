// @vitest-environment jsdom
//
// Pruebas de RENDER REAL -- foco y anuncios accesibles agregados a
// ImportadorCoberturaWizard.tsx (incremento de accesibilidad,
// 2026-12-13; ver docs/engineering/auditoria-accesibilidad-wizards-kpi-2026-12-13.md,
// H1). Mismo patron que ConsultasPanel.test.tsx (@testing-library/react +
// jsdom, sin jest-dom). A diferencia de los otros 6 wizards, este tiene
// un paso adicional de interes: el polling real del paso "resultado"
// (ver el useEffect de "paso === resultado" en el componente) -- la
// prueba de "confirmar -> resultado" usa TIEMPOS REALES (sin fake
// timers) para ejercitar ese polling tal cual corre en produccion, por
// eso necesita un timeout de prueba mas largo que el resto.
//
// La garantia PURA de "nunca repite el mismo anuncio" ya esta probada,
// aislada y exhaustiva, en
// _compartido/__tests__/accesibilidadPollingCoberturaKpi.test.ts -- esta
// prueba de integracion solo confirma que el componente real esta bien
// cableado a esa logica (anuncia "" mientras sigue pendiente, anuncia el
// mensaje terminal una sola vez al llegar a el).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ImportadorCoberturaWizard from "../ImportadorCoberturaWizard";

const fetchJsonSeguroMock = vi.fn();
vi.mock("@/infra/http/fetchJsonSeguro", () => ({
  fetchJsonSeguro: (...args: unknown[]) => fetchJsonSeguroMock(...args),
}));

const routerRefreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: routerRefreshMock }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const CADENAS = [{ id: "cadena-1", nombre: "Cadena Uno" }];

function archivoCsvDePrueba(): File {
  return new File(["sku,ubicacion\nSKU-1,LIMA\n"], "archivo.csv", { type: "text/csv" });
}

function subirArchivo() {
  const { container } = render(<ImportadorCoberturaWizard cadenas={CADENAS} />);
  fireEvent.change(screen.getByLabelText(/Archivo \(\.csv/), { target: { files: [archivoCsvDePrueba()] } });
  // jsdom nunca marca como valido un <input type="file" required> aunque
  // se le asignen archivos via fireEvent.change (su validity.valueMissing
  // queda en true sin importar input.files.length -- limitacion conocida
  // de jsdom, no del componente). Un fireEvent.click sobre el boton de
  // submit dispara la validacion nativa de restricciones del formulario
  // ANTES del evento "submit", y esa validacion lo bloquea sin que
  // handleSubir llegue a ejecutarse nunca. Se dispara "submit"
  // directamente sobre el <form>, evitando ese paso de validacion nativa
  // (en un navegador real, con un archivo efectivamente seleccionado, el
  // campo SI es valido y el click funciona sin este rodeo).
  const form = container.querySelector("form");
  if (form) fireEvent.submit(form);
  else fireEvent.click(screen.getByRole("button", { name: "Subir y continuar" }));
}

describe("ImportadorCoberturaWizard -- accesibilidad (foco + anuncios)", () => {
  it("error al subir -- aparece en la region viva, sin cambiar de paso", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({ ok: false, error: "MAPEO_INVALIDO" });

    await subirArchivo();

    const region = await screen.findByRole("status");
    await waitFor(() =>
      expect(region.textContent).toBe(
        "El mapeo de columnas no coincide con el archivo. Revisá que cada campo apunte a una columna real.",
      ),
    );
    // Sigue en el paso "subir" -- el boton de subida sigue presente.
    expect(screen.getByRole("button", { name: "Subir y continuar" })).toBeTruthy();
  });

  it("subida con éxito -- el foco llega al encabezado del paso 2 ('Revisar mapeo, estrategia y contexto de consumo')", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({
      ok: true,
      importId: "imp-1",
      encabezados: ["sku", "ubicacion"],
      mapeoPropuesto: {
        sku: "sku",
        ubicacion: "ubicacion",
        fechaCorte: null,
        inventarioDisponible: null,
        unidadInventario: null,
        consumoDiarioEsperado: null,
        unidadConsumoDiario: null,
      },
      columnasSospechosasDeConsumo: [],
      filasDetectadas: 1,
      muestra: [],
    });

    await subirArchivo();

    const encabezado = await screen.findByRole("heading", { name: /2\. Revisar mapeo/ });
    expect(document.activeElement).toBe(encabezado);
  });

  it(
    "confirmar -> resultado: el foco llega al encabezado 'Resultado de la importación', el polling NO anuncia nada " +
      "mientras la importación sigue pendiente, y anuncia el mensaje terminal una sola vez al llegar a 'CONFIRMADA'",
    async () => {
      // 1) Subir.
      fetchJsonSeguroMock.mockResolvedValueOnce({
        ok: true,
        importId: "imp-1",
        encabezados: ["sku"],
        mapeoPropuesto: {
          sku: "sku",
          ubicacion: null,
          fechaCorte: null,
          inventarioDisponible: null,
          unidadInventario: null,
          consumoDiarioEsperado: null,
          unidadConsumoDiario: null,
        },
        columnasSospechosasDeConsumo: [],
        filasDetectadas: 1,
        muestra: [],
      });
      // 2) Ver vista previa (CARGA_PARCIAL -- candidatasRetiro vacio, no
      // bloquea "puedeConfirmar").
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, candidatasRetiro: [], retiroHash: null });
      // 3) Confirmar (soloVistaPrevia:false).
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, importId: "imp-1", yaConfirmada: false });
      // 4-5) Dos polls "todavia pendiente" -- NUNCA deben anunciar nada.
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, importId: "imp-1", estado: "PENDIENTE_REVISION" });
      fetchJsonSeguroMock.mockResolvedValueOnce({ ok: true, importId: "imp-1", estado: "PENDIENTE_REVISION" });
      // 6) Poll terminal -- CONFIRMADA con procesadaEn -- anuncia UNA vez.
      fetchJsonSeguroMock.mockResolvedValueOnce({
        ok: true,
        importId: "imp-1",
        estado: "CONFIRMADA",
        procesadaEn: "2026-12-13T00:00:00.000Z",
        filasDetectadas: 1,
        filasConError: 0,
      });

      await subirArchivo();
      await screen.findByRole("heading", { name: /2\. Revisar mapeo/ });

      fireEvent.change(screen.getByLabelText(/Fuente del consumo/), { target: { value: "ERP diciembre 2026" } });
      fireEvent.change(screen.getByLabelText(/Período de referencia -- inicio/), { target: { value: "2026-12-01" } });
      fireEvent.change(screen.getByLabelText(/Período de referencia -- fin/), { target: { value: "2026-12-31" } });
      fireEvent.click(screen.getByRole("button", { name: "Ver vista previa" }));

      const botonConfirmar = await screen.findByRole("button", { name: "3. Confirmar importación" });
      fireEvent.click(botonConfirmar);

      const encabezadoResultado = await screen.findByRole("heading", { name: "Resultado de la importación" });
      await waitFor(() => {
        expect(document.activeElement).toBe(encabezadoResultado);
      });

      // En cuanto el PRIMER poll "pendiente" se resolvio (4ta llamada
      // total), la region viva sigue vacia -- "pendiente" nunca anuncia
      // nada.
      await waitFor(() => expect(fetchJsonSeguroMock).toHaveBeenCalledTimes(4));
      expect(screen.getByRole("status").textContent).toBe("");

      // Tras el SEGUNDO poll "pendiente" (5ta llamada), sigue sin
      // anunciar nada -- el polling repetido mientras sigue pendiente
      // nunca produce un anuncio (lo que H1/la auditoria pidio evitar).
      await waitFor(() => expect(fetchJsonSeguroMock).toHaveBeenCalledTimes(5), { timeout: 6000 });
      expect(screen.getByRole("status").textContent).toBe("");

      // Al llegar al poll terminal (6ta llamada), anuncia el mensaje de
      // éxito -- UNA sola vez.
      await waitFor(
        () => expect(screen.getByRole("status").textContent).toBe("Importación procesada correctamente."),
        { timeout: 6000 },
      );
      expect(fetchJsonSeguroMock).toHaveBeenCalledTimes(6);
    },
    20000,
  );

  it("la región viva (role=status) es el MISMO nodo DOM antes y después de pasar de 'subir' a 'revisar'", async () => {
    fetchJsonSeguroMock.mockResolvedValueOnce({
      ok: true,
      importId: "imp-1",
      encabezados: ["sku", "ubicacion"],
      mapeoPropuesto: {
        sku: "sku",
        ubicacion: "ubicacion",
        fechaCorte: null,
        inventarioDisponible: null,
        unidadInventario: null,
        consumoDiarioEsperado: null,
        unidadConsumoDiario: null,
      },
      columnasSospechosasDeConsumo: [],
      filasDetectadas: 1,
      muestra: [],
    });

    const { container } = render(<ImportadorCoberturaWizard cadenas={CADENAS} />);
    const regionAntes = screen.getByRole("status");

    fireEvent.change(screen.getByLabelText(/Archivo \(\.csv/), { target: { files: [archivoCsvDePrueba()] } });
    // Mismo rodeo que en subirArchivo() -- ver su comentario sobre la
    // limitacion de jsdom con <input type="file" required>.
    const form = container.querySelector("form");
    if (form) fireEvent.submit(form);
    else fireEvent.click(screen.getByRole("button", { name: "Subir y continuar" }));

    await screen.findByRole("heading", { name: /2\. Revisar mapeo/ });

    expect(screen.getByRole("status")).toBe(regionAntes);
  });
});
