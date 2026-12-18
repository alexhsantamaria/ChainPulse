// Pruebas -- redactarTextoCita() (I6-25, capa 2 de citas cualitativas).
import { describe, expect, it } from "vitest";
import { MARCADOR_REDACCION_CITA, redactarTextoCita } from "../redaccionCitas";

describe("redactarTextoCita", () => {
  it("tacha un valor identificable literal sin importar mayusculas/minusculas", () => {
    const resultado = redactarTextoCita(
      "El problema empezo cuando ACME Logistica cambio de proveedor.",
      ["acme logistica"],
    );

    expect(resultado.textoRedactado).toBe(
      `El problema empezo cuando ${MARCADOR_REDACCION_CITA} cambio de proveedor.`,
    );
    expect(resultado.coincidencias).toBe(1);
  });

  it("tacha valores mas largos antes que los mas cortos para no dejar un resto sin tachar", () => {
    const resultado = redactarTextoCita("Hablamos con Juan Perez de la empresa.", [
      "Juan",
      "Juan Perez",
    ]);

    expect(resultado.textoRedactado).toBe(`Hablamos con ${MARCADOR_REDACCION_CITA} de la empresa.`);
    expect(resultado.coincidencias).toBe(1);
  });

  it("tacha multiples apariciones del mismo valor", () => {
    const resultado = redactarTextoCita("Proveedor X fallo. Proveedor X no avisó.", ["Proveedor X"]);

    expect(resultado.textoRedactado).toBe(
      `${MARCADOR_REDACCION_CITA} fallo. ${MARCADOR_REDACCION_CITA} no avisó.`,
    );
    expect(resultado.coincidencias).toBe(2);
  });

  it("tacha un email aunque no este en la lista de valores conocidos", () => {
    const resultado = redactarTextoCita("Escribile a juan.perez@ejemplo.com para mas detalle.", []);

    expect(resultado.textoRedactado).toBe(`Escribile a ${MARCADOR_REDACCION_CITA} para mas detalle.`);
    expect(resultado.coincidencias).toBe(1);
  });

  it("tacha una URL", () => {
    const resultado = redactarTextoCita("Ver https://ejemplo.com/incidente-123 para el detalle.", []);

    expect(resultado.textoRedactado).toBe(`Ver ${MARCADOR_REDACCION_CITA} para el detalle.`);
  });

  it("tacha un telefono con separadores visuales", () => {
    const resultado = redactarTextoCita("Llamanos al 987-654-321 si pasa de nuevo.", []);

    expect(resultado.textoRedactado).toBe(`Llamanos al ${MARCADOR_REDACCION_CITA} si pasa de nuevo.`);
  });

  it("tacha un telefono con prefijo internacional sin separador despues del +", () => {
    const resultado = redactarTextoCita("Contacto: +51987654321", []);

    expect(resultado.textoRedactado).toBe(`Contacto: ${MARCADOR_REDACCION_CITA}`);
  });

  it("NO tacha una cantidad en texto plano sin separadores ni signo +", () => {
    // Limitacion documentada a proposito: nunca confundir una cifra del
    // negocio (unidades, montos) con un telefono solo porque tiene
    // muchos digitos seguidos.
    const resultado = redactarTextoCita("Procesamos 1200000 unidades el trimestre pasado.", []);

    expect(resultado.textoRedactado).toBe("Procesamos 1200000 unidades el trimestre pasado.");
    expect(resultado.coincidencias).toBe(0);
  });

  it("no tacha nada si no hay valores identificables ni patrones genericos", () => {
    const resultado = redactarTextoCita("El proveedor no avisó con anticipación suficiente.", []);

    expect(resultado.textoRedactado).toBe("El proveedor no avisó con anticipación suficiente.");
    expect(resultado.coincidencias).toBe(0);
  });

  it("ignora valores identificables vacios o solo espacios", () => {
    const resultado = redactarTextoCita("Texto normal sin nada que tachar.", ["", "   "]);

    expect(resultado.textoRedactado).toBe("Texto normal sin nada que tachar.");
    expect(resultado.coincidencias).toBe(0);
  });

  it("combina valores conocidos y patrones genericos en el mismo texto", () => {
    const resultado = redactarTextoCita(
      "ACME Corp nos escribio a soporte@acme.com reclamando el pedido.",
      ["ACME Corp"],
    );

    expect(resultado.textoRedactado).toBe(
      `${MARCADOR_REDACCION_CITA} nos escribio a ${MARCADOR_REDACCION_CITA} reclamando el pedido.`,
    );
    expect(resultado.coincidencias).toBe(2);
  });
});
