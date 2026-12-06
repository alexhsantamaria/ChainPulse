// Infraestructura -- Incremento 6, PR8: URL GET firmada y efimera para
// un objeto privado de exportacion. La URL se construye en memoria y
// nunca se persiste.
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { contentTypeExportacion, esClaveExportacionValida } from "./almacenamientoExportacion";

export const VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS = 300;
export const CACHE_CONTROL_DESCARGA = "private, no-store";

type Firmar = typeof getSignedUrl;

function leerVariableObligatoria(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env`);
  return valor;
}

export class FirmadorUrlDescargaExportacionR2 {
  private cliente: S3Client | undefined;
  private bucket: string | undefined;

  constructor(private readonly firmar: Firmar = getSignedUrl) {}

  private obtenerCliente(): S3Client {
    if (!this.cliente) {
      const accountId = leerVariableObligatoria("R2_ACCOUNT_ID");
      this.cliente = new S3Client({
        region: "auto",
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: leerVariableObligatoria("R2_ACCESS_KEY_ID"),
          secretAccessKey: leerVariableObligatoria("R2_SECRET_ACCESS_KEY"),
        },
      });
    }
    return this.cliente;
  }

  private obtenerBucket(): string {
    if (!this.bucket) this.bucket = leerVariableObligatoria("R2_BUCKET_NAME");
    return this.bucket;
  }

  async firmarDescarga(params: {
    clave: string;
    formato: "CSV" | "JSON";
    vigenciaSegundos: number;
  }): Promise<string> {
    if (!esClaveExportacionValida(params.clave)) {
      throw new Error("Clave de exportacion no autorizada para descarga");
    }
    if (
      !Number.isInteger(params.vigenciaSegundos) ||
      params.vigenciaSegundos < 1 ||
      params.vigenciaSegundos > VIGENCIA_MAXIMA_URL_DESCARGA_SEGUNDOS
    ) {
      throw new Error("Vigencia de URL de descarga fuera del rango autorizado");
    }
    const extension = params.formato === "CSV" ? "csv" : "json";
    const comando = new GetObjectCommand({
      Bucket: this.obtenerBucket(),
      Key: params.clave,
      ResponseContentDisposition: `attachment; filename="chainpulse-investigacion.${extension}"`,
      ResponseCacheControl: CACHE_CONTROL_DESCARGA,
      ResponseContentType: contentTypeExportacion(params.formato),
    });
    return this.firmar(this.obtenerCliente(), comando, { expiresIn: params.vigenciaSegundos });
  }
}
