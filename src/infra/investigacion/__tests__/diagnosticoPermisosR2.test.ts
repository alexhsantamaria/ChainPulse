// Pruebas -- diagnostico de permisos R2 (PR-B, bloqueo 2 de la
// aceptacion operativa del Investigador, 2026-12-11). Usa
// ClienteAlmacenamientoExportacionMemoria (el mismo test double ya
// existente del proyecto, almacenamientoExportacion.ts) para Put/Head/
// Delete, y una fabrica de S3Client FALSA para el GetObject crudo --
// ninguna de estas pruebas abre una conexion real a R2/S3.
import { describe, expect, it, vi } from "vitest";
import {
  esClaveExportacionValida,
  ClienteAlmacenamientoExportacionMemoria,
  type ClienteAlmacenamientoExportacion,
} from "../almacenamientoExportacion";
import {
  diagnosticarPermisosR2,
  generarClaveSinteticaDiagnostico,
  verificarAutorizacionDiagnosticoR2,
  type FabricaClienteS3,
} from "../diagnosticoPermisosR2";

describe("generarClaveSinteticaDiagnostico", () => {
  it("genera una clave valida bajo el prefijo de exportaciones de investigacion", () => {
    const clave = generarClaveSinteticaDiagnostico();
    expect(esClaveExportacionValida(clave)).toBe(true);
    expect(clave).toMatch(/^research\/exports\/diagnosticopermisos\/[a-f0-9]+\.csv$/);
  });

  it("genera una clave distinta en cada llamada (nunca reutiliza la misma clave sintetica)", () => {
    expect(generarClaveSinteticaDiagnostico()).not.toBe(generarClaveSinteticaDiagnostico());
  });
});

describe("verificarAutorizacionDiagnosticoR2", () => {
  it("rechaza sin DIAGNOSTICAR_PERMISOS_R2=1", () => {
    const resultado = verificarAutorizacionDiagnosticoR2({ autorizacion: undefined });
    expect(resultado.autorizado).toBe(false);
    expect(resultado.razon).toMatch(/DIAGNOSTICAR_PERMISOS_R2/);
  });

  it("rechaza cualquier valor que no sea exactamente '1'", () => {
    expect(verificarAutorizacionDiagnosticoR2({ autorizacion: "true" }).autorizado).toBe(false);
    expect(verificarAutorizacionDiagnosticoR2({ autorizacion: "0" }).autorizado).toBe(false);
  });

  it("autoriza con DIAGNOSTICAR_PERMISOS_R2=1", () => {
    expect(verificarAutorizacionDiagnosticoR2({ autorizacion: "1" }).autorizado).toBe(true);
  });
});

function fabricaS3Falsa(send: (comando: unknown) => Promise<unknown>): FabricaClienteS3 {
  return {
    obtenerClienteS3: () => ({ send }) as unknown as import("@aws-sdk/client-s3").S3Client,
    obtenerBucket: () => "bucket-de-prueba",
  };
}

const bodyFalsoOk = { transformToByteArray: async () => new Uint8Array([1, 2, 3]) };

describe("diagnosticarPermisosR2", () => {
  it("reporta OK en las 4 operaciones cuando todo funciona, y limpia al final", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const fabricaS3 = fabricaS3Falsa(async () => ({ Body: bodyFalsoOk }));

    const resultado = await diagnosticarPermisosR2({ cliente, fabricaS3 });

    expect(resultado.put).toEqual({ ok: true });
    expect(resultado.head).toEqual({ ok: true });
    expect(resultado.get).toEqual({ ok: true });
    expect(resultado.delete).toEqual({ ok: true });
    expect(cliente.cantidadObjetos()).toBe(0); // limpiado
  });

  it("si PutObject falla, Head/Get se reportan como 'no se intento' (nunca un falso negativo de permiso)", async () => {
    const cliente: ClienteAlmacenamientoExportacion = {
      subir: vi.fn().mockRejectedValue(new Error("Access Denied")),
      existe: vi.fn(),
      eliminar: vi.fn().mockResolvedValue(undefined),
    };
    const fabricaS3 = fabricaS3Falsa(vi.fn());

    const resultado = await diagnosticarPermisosR2({ cliente, fabricaS3 });

    expect(resultado.put.ok).toBe(false);
    expect(resultado.head.ok).toBe(false);
    expect(resultado.head.ok === false && resultado.head.error).toMatch(/no se intento/);
    expect(resultado.get.ok).toBe(false);
    expect(resultado.get.ok === false && resultado.get.error).toMatch(/no se intento/);
    expect(cliente.existe).not.toHaveBeenCalled(); // nunca se intenta de verdad
    expect(cliente.eliminar).toHaveBeenCalledTimes(1); // la limpieza SIEMPRE se intenta, aunque Put fallara
  });

  it("si GetObject falla pero Put/Head funcionaron, se reporta el fallo real (no 'no se intento')", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const fabricaS3 = fabricaS3Falsa(async () => {
      throw new Error("Access Denied: s3:GetObject");
    });

    const resultado = await diagnosticarPermisosR2({ cliente, fabricaS3 });

    expect(resultado.put).toEqual({ ok: true });
    expect(resultado.head).toEqual({ ok: true });
    expect(resultado.get.ok).toBe(false);
    expect(resultado.get.ok === false && resultado.get.error).toMatch(/Access Denied/);
    expect(resultado.delete).toEqual({ ok: true }); // la limpieza igual corre
  });

  it("limpia en finally incluso si DeleteObject tambien falla -- nunca lanza, reporta el fallo", async () => {
    const cliente: ClienteAlmacenamientoExportacion = {
      subir: vi.fn().mockResolvedValue(undefined),
      existe: vi.fn().mockResolvedValue(true),
      eliminar: vi.fn().mockRejectedValue(new Error("conexion perdida justo al borrar")),
    };
    const fabricaS3 = fabricaS3Falsa(async () => ({ Body: bodyFalsoOk }));

    const resultado = await diagnosticarPermisosR2({ cliente, fabricaS3 });

    expect(resultado.put).toEqual({ ok: true });
    expect(resultado.delete.ok).toBe(false);
    expect(resultado.delete.ok === false && resultado.delete.error).toMatch(/conexion perdida/);
  });

  it("nunca incluye la clave, el contenido del objeto, ni ninguna credencial en los mensajes de error", async () => {
    const cliente = new ClienteAlmacenamientoExportacionMemoria();
    const fabricaS3 = fabricaS3Falsa(async () => {
      throw new Error("Access Denied");
    });
    const resultado = await diagnosticarPermisosR2({ cliente, fabricaS3 });
    const textoCompleto = JSON.stringify(resultado);
    expect(textoCompleto).not.toMatch(/diagnostico,permisos/); // nunca el contenido del objeto sintetico
  });
});
