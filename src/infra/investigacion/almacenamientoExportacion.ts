// Infraestructura -- Incremento 6 (Investigacion), PR7: cliente de
// almacenamiento DEDICADO para exportaciones de investigacion. NUNCA
// importa ni modifica src/infra/storage/r2.ts (ClienteAlmacenamientoR2,
// Incremento 4 Bloque B) -- ese cliente fija deliberadamente
// ContentType="application/octet-stream" (el objeto es siempre
// ciphertext, ver ADR-0006) y expone un contrato (ClienteAlmacenamiento)
// pensado para contenido cifrado. Las exportaciones de investigacion son
// datos YA ANONIMIZADOS (k>=umbral, re-evaluados en el momento de
// generar, ver exportacionDataset.ts) y necesitan su propio Content-Type
// (text/csv o application/json) -- mezclar los dos usos en una misma
// clase habria obligado a debilitar o ramificar el contrato ya revisado
// de Incremento 4. Este archivo construye su PROPIO cliente S3
// (mismas credenciales R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/
// R2_SECRET_ACCESS_KEY/R2_BUCKET_NAME que r2.ts, mismo SDK ya
// dependencia del proyecto) en vez de reutilizar la clase de r2.ts.
//
// Ver ADR-0006, adenda PR7: estos objetos SI pueden guardarse sin el
// cifrado de aplicacion del Incremento 4 (son datos ya anonimizados,
// k-anonimato>=20 re-validado antes de generarlos) pero SOLO bajo el
// prefijo privado "research/exports/", nunca con ACL publica, nunca
// listado publico, escritura exclusivamente servidor->R2.
//
// La escritura y el mantenimiento permanecen en este archivo. La firma
// temporal de lectura vive separada en urlDescargaExportacion.ts (PR8),
// para que este contrato no gane accidentalmente una operacion de lectura.
import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";

/** Prefijo canonico UNICO bajo el que puede existir un objeto de
 * exportacion de investigacion -- cualquier clave fuera de este prefijo
 * se rechaza antes de tocar la red (defensa en profundidad, igual
 * criterio que construirClaveObjetoCifrado() de almacenamiento.ts). */
export const PREFIJO_EXPORTACIONES_INVESTIGACION = "research/exports/";

const PATRON_CLAVE_EXPORTACION_VALIDA = /^research\/exports\/[A-Za-z0-9]+\/[A-Za-z0-9]+\.(csv|json)$/;

/**
 * true si `clave` es una clave de objeto canonica y segura bajo el
 * prefijo de exportaciones de investigacion:
 * research/exports/{datasetVersionId}/{solicitudId}.{csv|json} -- nunca
 * "..", nunca barra invertida, nunca clave absoluta (empieza con "/"),
 * nunca caracteres de control, nunca un prefijo ajeno. Pura, sin red.
 */
export function esClaveExportacionValida(clave: string): boolean {
  if (typeof clave !== "string" || clave.length === 0) return false;
  if (clave.includes("..")) return false;
  if (clave.includes("\\")) return false;
  if (clave.startsWith("/")) return false;
  // Deteccion deliberada de caracteres de control (0x00-0x1F, 0x7F) en una clave de objeto -- nunca deberian aparecer ahi (la regla no-control-regex no esta activa en este proyecto para este patron).
  if (/[\x00-\x1f\x7f]/.test(clave)) return false;
  if (!clave.startsWith(PREFIJO_EXPORTACIONES_INVESTIGACION)) return false;
  return PATRON_CLAVE_EXPORTACION_VALIDA.test(clave);
}

const PATRON_ID_SEGURO = /^[A-Za-z0-9]+$/;

/**
 * Construye la clave determinista y canonica de un objeto de
 * exportacion. `datasetVersionId`/`solicitudId` son cuid() (Prisma,
 * alfanumericos) -- se validan igual por defensa en profundidad, nunca
 * se confia en el tipo declarado del llamador. Lanza si cualquiera de
 * los dos trae un caracter fuera de [A-Za-z0-9] (nunca construye una
 * clave con un ID sospechoso).
 */
export function construirClaveExportacion(
  datasetVersionId: string,
  solicitudId: string,
  formato: "CSV" | "JSON",
): string {
  if (!PATRON_ID_SEGURO.test(datasetVersionId) || !PATRON_ID_SEGURO.test(solicitudId)) {
    throw new Error("ID invalido para clave de objeto de exportacion de investigacion");
  }
  const extension = formato === "CSV" ? "csv" : "json";
  const clave = `${PREFIJO_EXPORTACIONES_INVESTIGACION}${datasetVersionId}/${solicitudId}.${extension}`;
  // Defensa en profundidad -- si lo construido aqui mismo no pasara su
  // propia validacion, es un error de programacion, nunca se devuelve.
  if (!esClaveExportacionValida(clave)) {
    throw new Error("Clave de exportacion construida invalida -- no deberia ocurrir");
  }
  return clave;
}

export function contentTypeExportacion(formato: "CSV" | "JSON"): string {
  return formato === "CSV" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8";
}

/** Interfaz inyectable -- permite probar exportacionDatasetJob.ts sin
 * red real (ClienteAlmacenamientoExportacionMemoria) y usar R2 real solo
 * en produccion (ClienteAlmacenamientoExportacionR2). */
export interface ClienteAlmacenamientoExportacion {
  subir(clave: string, contenido: Buffer, contentType: string): Promise<void>;
  existe(clave: string): Promise<boolean>;
  eliminar(clave: string): Promise<void>;
}

function asegurarClaveValida(clave: string): void {
  if (!esClaveExportacionValida(clave)) {
    throw new Error(
      `Clave de objeto fuera del prefijo autorizado de exportaciones de investigacion: "${clave}"`,
    );
  }
}

function formatoDesdeExtensionDeClave(clave: string): "CSV" | "JSON" | null {
  if (clave.endsWith(".csv")) return "CSV";
  if (clave.endsWith(".json")) return "JSON";
  return null;
}

/** CORRECCION (ronda de revision de Alex, 2026-12-06): "el cliente R2
 * debe validar que el Content-Type coincida con la extension de la
 * clave; no confiar ciegamente en un string entregado por el llamador."
 * Se deriva el Content-Type ESPERADO a partir de la extension de la
 * propia clave (nunca al reves) y se rechaza cualquier subida cuyo
 * contentType no coincida EXACTAMENTE -- defensa en profundidad: aunque
 * hoy el unico llamador real (generacionExportacion.ts) siempre pasa
 * contentTypeExportacion(formato) ya correcto, este chequeo evita que un
 * futuro llamador (o un error de programacion) suba, por ejemplo, un
 * CSV con Content-Type application/json o viceversa. */
function asegurarContentTypeValido(clave: string, contentType: string): void {
  const formato = formatoDesdeExtensionDeClave(clave);
  const esperado = formato ? contentTypeExportacion(formato) : null;
  if (!esperado || contentType !== esperado) {
    throw new Error(
      `Content-Type "${contentType}" no coincide con la extension de la clave de exportacion (se esperaba "${esperado ?? "(extension desconocida)"}")`,
    );
  }
}

/** Implementacion en memoria -- para pruebas, nunca para produccion
 * (mismo criterio que ClienteAlmacenamientoMemoria de
 * src/infra/storage/almacenamientoMemoria.ts, pero con su propio
 * contrato: subir() recibe contentType explicito). */
export class ClienteAlmacenamientoExportacionMemoria implements ClienteAlmacenamientoExportacion {
  private readonly objetos = new Map<string, { contenido: Buffer; contentType: string }>();

  async subir(clave: string, contenido: Buffer, contentType: string): Promise<void> {
    asegurarClaveValida(clave);
    asegurarContentTypeValido(clave, contentType);
    this.objetos.set(clave, { contenido: Buffer.from(contenido), contentType });
  }

  async existe(clave: string): Promise<boolean> {
    asegurarClaveValida(clave);
    return this.objetos.has(clave);
  }

  async eliminar(clave: string): Promise<void> {
    asegurarClaveValida(clave);
    this.objetos.delete(clave);
  }

  /** Solo para pruebas. */
  leerParaPrueba(clave: string): { contenido: Buffer; contentType: string } | undefined {
    return this.objetos.get(clave);
  }

  /** Solo para pruebas. */
  cantidadObjetos(): number {
    return this.objetos.size;
  }
}

function leerVariableObligatoria(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta ${nombre} en .env`);
  }
  return valor;
}

/** Implementacion real contra Cloudflare R2 -- mismas variables de
 * entorno que ClienteAlmacenamientoR2 (r2.ts), cliente S3 propio
 * (nunca reutiliza esa clase, ver cabecera del archivo). Solo probable
 * con credenciales reales (mismo criterio "Windows-only" que
 * test:integration de Neon, ya establecido en el proyecto). */
export class ClienteAlmacenamientoExportacionR2 implements ClienteAlmacenamientoExportacion {
  private cliente: S3Client | undefined;
  private bucket: string | undefined;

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
    if (!this.bucket) {
      this.bucket = leerVariableObligatoria("R2_BUCKET_NAME");
    }
    return this.bucket;
  }

  async subir(clave: string, contenido: Buffer, contentType: string): Promise<void> {
    asegurarClaveValida(clave);
    asegurarContentTypeValido(clave, contentType);
    // Objeto privado por defecto en R2/S3 -- nunca se pasa ACL
    // "public-read" ni ningun otro valor de ACL. Metadata minima:
    // deliberadamente SIN campo Metadata (nunca PII ni secretos, la
    // forma mas segura de "minima" es no declarar ninguna). Subida
    // idempotente: PutObject a la misma clave siempre sobrescribe --
    // mismo comportamiento nativo de S3/R2, nunca se simula un upsert
    // manual.
    await this.obtenerCliente().send(
      new PutObjectCommand({ Bucket: this.obtenerBucket(), Key: clave, Body: contenido, ContentType: contentType }),
    );
  }

  async existe(clave: string): Promise<boolean> {
    asegurarClaveValida(clave);
    try {
      await this.obtenerCliente().send(new HeadObjectCommand({ Bucket: this.obtenerBucket(), Key: clave }));
      return true;
    } catch (error) {
      const codigo = (error as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (codigo === "NotFound" || status === 404) {
        return false;
      }
      throw error;
    }
  }

  async eliminar(clave: string): Promise<void> {
    asegurarClaveValida(clave);
    await this.obtenerCliente().send(new DeleteObjectCommand({ Bucket: this.obtenerBucket(), Key: clave }));
  }
}
