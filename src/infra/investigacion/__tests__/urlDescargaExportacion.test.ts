import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import {
  CACHE_CONTROL_DESCARGA,
  FirmadorUrlDescargaExportacionR2,
  VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS,
} from "../urlDescargaExportacion";

describe("FirmadorUrlDescargaExportacionR2", () => {
  beforeEach(() => {
    process.env.R2_ACCOUNT_ID = "account-test";
    process.env.R2_ACCESS_KEY_ID = "access-test";
    process.env.R2_SECRET_ACCESS_KEY = "secret-test";
    process.env.R2_BUCKET_NAME = "bucket-test";
  });

  afterEach(() => {
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET_NAME;
  });

  it.each([
    ["CSV" as const, "research/exports/dataset1/solicitud1.csv", "text/csv; charset=utf-8", "chainpulse-investigacion.csv"],
    ["JSON" as const, "research/exports/dataset1/solicitud1.json", "application/json; charset=utf-8", "chainpulse-investigacion.json"],
  ])("firma GET privado para %s por no mas de cinco minutos", async (formato, clave, contentType, nombre) => {
    const firmar = vi.fn().mockResolvedValue("https://r2.example.test/url-firmada");
    const resultado = await new FirmadorUrlDescargaExportacionR2(firmar).firmarDescarga({
      clave,
      formato,
      vigenciaSegundos: 240,
    });

    expect(resultado).toBe("https://r2.example.test/url-firmada");
    expect(firmar).toHaveBeenCalledTimes(1);
    const llamada = firmar.mock.calls[0];
    expect(llamada).toBeDefined();
    const [, comando, opciones] = llamada!;
    expect(comando).toBeInstanceOf(GetObjectCommand);
    expect(comando.input).toEqual({
      Bucket: "bucket-test",
      Key: clave,
      ResponseContentDisposition: `attachment; filename="${nombre}"`,
      ResponseCacheControl: CACHE_CONTROL_DESCARGA,
      ResponseContentType: contentType,
    });
    expect(opciones).toEqual({ expiresIn: 240 });
    expect(VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS).toBe(300);
  });

  it("rechaza una clave fuera del prefijo antes de firmar", async () => {
    const firmar = vi.fn();
    await expect(
      new FirmadorUrlDescargaExportacionR2(firmar).firmarDescarga({
        clave: "public/archivo.csv",
        formato: "CSV",
        vigenciaSegundos: 300,
      }),
    ).rejects.toThrow("Clave de exportacion no autorizada");
    expect(firmar).not.toHaveBeenCalled();
  });

  it.each([0, 301, 1.5])("rechaza vigencia fuera de 1..300 segundos: %s", async (vigenciaSegundos) => {
    const firmar = vi.fn();
    await expect(
      new FirmadorUrlDescargaExportacionR2(firmar).firmarDescarga({
        clave: "research/exports/dataset1/solicitud1.csv",
        formato: "CSV",
        vigenciaSegundos,
      }),
    ).rejects.toThrow("Vigencia de URL de descarga fuera del rango autorizado");
    expect(firmar).not.toHaveBeenCalled();
  });
});
