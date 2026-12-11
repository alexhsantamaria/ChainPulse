// Infraestructura -- Incremento 6 (Investigacion), bloqueo 2 de la
// aceptacion operativa del Investigador (2026-12-11, diseno revisado y
// aprobado). Diagnostico MANUAL de la credencial R2 configurada
// (R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET_NAME)
// contra la necesidad funcional minima de las exportaciones de
// investigacion: Put, lectura (cubre tanto el HeadObject de existe()
// como el GetObject que firma urlDescargaExportacion.ts) y Delete sobre
// una clave sintetica bajo PREFIJO_EXPORTACIONES_INVESTIGACION -- NUNCA
// ListBucket (no hay, en todo el repo, ninguna llamada real a
// ListObjects -- ver auditoria del 2026-12-11).
//
// Ver docs/engineering/contrato-permisos-r2-exportaciones-investigacion.md
// para el contrato completo y el checklist de configuracion de la
// credencial.
//
// Reglas de este diagnostico (todas exigidas por Alex, revision del
// 2026-12-11):
//   - Limpia SIEMPRE en `finally` -- incluso si Put/Head/Get fallan a
//     mitad de camino, nunca deja un objeto sintetico huerfano.
//   - NUNCA imprime ninguna credencial, el contenido del objeto, ni
//     ninguna URL firmada -- el resultado solo dice que operacion
//     funciono o fallo, con el mensaje de error del SDK (que nunca
//     incluye las credenciales en texto plano).
//   - Usa EXCLUSIVAMENTE una clave sintetica bajo
//     PREFIJO_EXPORTACIONES_INVESTIGACION, construida con la MISMA
//     funcion (construirClaveExportacion()) que usa el resto de la
//     aplicacion -- nunca una clave hecha a mano, nunca toca ninguna
//     clave real de una exportacion de un investigador.
//   - Requiere autorizacion explicita en cada ejecucion (ver
//     verificarAutorizacionDiagnosticoR2() y scripts/diagnosticarPermisosR2.ts)
//     -- nunca se cachea ni se asume de una corrida anterior.
import { randomUUID } from "node:crypto";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  ClienteAlmacenamientoExportacionR2,
  construirClaveExportacion,
  contentTypeExportacion,
  type ClienteAlmacenamientoExportacion,
} from "./almacenamientoExportacion";

export type ResultadoOperacionR2 = { readonly ok: true } | { readonly ok: false; readonly error: string };

export interface ResultadoDiagnosticoPermisosR2 {
  readonly clave: string;
  readonly put: ResultadoOperacionR2;
  readonly head: ResultadoOperacionR2;
  readonly get: ResultadoOperacionR2;
  readonly delete: ResultadoOperacionR2;
}

/**
 * Genera una clave sintetica de diagnostico, SIEMPRE bajo
 * PREFIJO_EXPORTACIONES_INVESTIGACION y SIEMPRE valida segun
 * esClaveExportacionValida() -- se construye con construirClaveExportacion(),
 * la MISMA funcion que usa la aplicacion real, nunca una clave hecha a
 * mano. El primer segmento ("diagnosticopermisos") es fijo y
 * reconocible a proposito, para que sea identificable como sintetico si,
 * por error, llegara a aparecer en un log de R2/Cloudflare ajeno a este
 * script.
 */
export function generarClaveSinteticaDiagnostico(): string {
  return construirClaveExportacion("diagnosticopermisos", randomUUID().replace(/-/g, ""), "CSV");
}

function mensajeDeError(error: unknown): string {
  // Los errores del SDK de AWS/R2 (AccessDenied, NoSuchBucket, etc.)
  // nunca incluyen la credencial en su mensaje -- aun asi, se toma
  // deliberadamente SOLO name+message, nunca una serializacion completa
  // del objeto de error (que en teoria podria arrastrar metadata de la
  // request). Mismo criterio que el logger sanitizado del resto del
  // proyecto (src/infra/log.ts).
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return String(error);
}

/** Fabrica del S3Client crudo (SOLO para el GetObject real de este
 * diagnostico -- ClienteAlmacenamientoExportacionR2 no expone un metodo
 * de lectura, ver la cabecera de almacenamientoExportacion.ts). Mismo
 * patron de lectura de variables de entorno que r2.ts/
 * almacenamientoExportacion.ts/urlDescargaExportacion.ts -- cada uno
 * construye su propio cliente S3 a proposito, nunca comparten uno. */
export interface FabricaClienteS3 {
  obtenerClienteS3(): S3Client;
  obtenerBucket(): string;
}

function leerVariableObligatoria(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en .env`);
  return valor;
}

export function fabricaClienteS3RealDesdeEnv(): FabricaClienteS3 {
  let cliente: S3Client | undefined;
  let bucket: string | undefined;
  return {
    obtenerClienteS3(): S3Client {
      if (!cliente) {
        const accountId = leerVariableObligatoria("R2_ACCOUNT_ID");
        cliente = new S3Client({
          region: "auto",
          endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
          credentials: {
            accessKeyId: leerVariableObligatoria("R2_ACCESS_KEY_ID"),
            secretAccessKey: leerVariableObligatoria("R2_SECRET_ACCESS_KEY"),
          },
        });
      }
      return cliente;
    },
    obtenerBucket(): string {
      if (!bucket) bucket = leerVariableObligatoria("R2_BUCKET_NAME");
      return bucket;
    },
  };
}

/**
 * Ejecuta el diagnostico real: Put -> (si Put funciono) Head + Get ->
 * Delete, siempre en `finally`. Inyectable en pruebas (cliente/fabricaS3
 * falsos) -- sin opciones, usa la credencial real configurada por
 * variables de entorno.
 *
 * HEAD y GET solo se intentan si el PUT funciono -- si el objeto nunca
 * llego a existir, un 404 de HEAD/GET seria un FALSO NEGATIVO de
 * permisos (fallaria por "no existe", no por "sin permiso"). En ese
 * caso se reportan explicitamente como "no se intento", nunca como un
 * fallo de permiso inventado.
 */
export async function diagnosticarPermisosR2(opciones?: {
  readonly cliente?: ClienteAlmacenamientoExportacion;
  readonly fabricaS3?: FabricaClienteS3;
}): Promise<ResultadoDiagnosticoPermisosR2> {
  const cliente = opciones?.cliente ?? new ClienteAlmacenamientoExportacionR2();
  const fabricaS3 = opciones?.fabricaS3 ?? fabricaClienteS3RealDesdeEnv();
  const clave = generarClaveSinteticaDiagnostico();
  const contentType = contentTypeExportacion("CSV");
  const contenidoSintetico = Buffer.from("diagnostico,permisos\r\nsintetico,true\r\n", "utf8");

  const noSeIntento: ResultadoOperacionR2 = { ok: false, error: "no se intento (el PUT previo no funciono)" };
  let put: ResultadoOperacionR2 = { ok: false, error: "no se intento" };
  let head: ResultadoOperacionR2 = noSeIntento;
  let get: ResultadoOperacionR2 = noSeIntento;
  let eliminarResultado: ResultadoOperacionR2 = { ok: false, error: "no se intento" };

  try {
    try {
      await cliente.subir(clave, contenidoSintetico, contentType);
      put = { ok: true };
    } catch (error) {
      put = { ok: false, error: mensajeDeError(error) };
    }

    if (put.ok) {
      try {
        const existeObjeto = await cliente.existe(clave);
        head = existeObjeto
          ? { ok: true }
          : { ok: false, error: "HeadObject respondio 404 justo despues de un PutObject exitoso (inesperado)" };
      } catch (error) {
        head = { ok: false, error: mensajeDeError(error) };
      }

      try {
        const respuesta = await fabricaS3
          .obtenerClienteS3()
          .send(new GetObjectCommand({ Bucket: fabricaS3.obtenerBucket(), Key: clave }));
        // Se consume el body para que la operacion cuente como
        // completa de verdad (no solo que el SDK devolvio un stream) --
        // el contenido nunca se expone, se descarta de inmediato.
        await respuesta.Body?.transformToByteArray();
        get = { ok: true };
      } catch (error) {
        get = { ok: false, error: mensajeDeError(error) };
      }
    }
  } finally {
    try {
      await cliente.eliminar(clave);
      eliminarResultado = { ok: true };
    } catch (error) {
      eliminarResultado = { ok: false, error: mensajeDeError(error) };
    }
  }

  return { clave, put, head, get, delete: eliminarResultado };
}

export interface AutorizacionDiagnosticoR2 {
  readonly autorizado: boolean;
  readonly razon?: string;
}

/**
 * Pura -- exige DIAGNOSTICAR_PERMISOS_R2=1 en CADA ejecucion (nunca se
 * cachea ni se recuerda de una corrida anterior: cada invocacion del
 * script lee esta variable de su propio entorno de proceso, que no
 * persiste entre corridas separadas por diseno).
 */
export function verificarAutorizacionDiagnosticoR2(opciones: { readonly autorizacion: string | undefined }): AutorizacionDiagnosticoR2 {
  if (opciones.autorizacion !== "1") {
    return {
      autorizado: false,
      razon:
        "Falta DIAGNOSTICAR_PERMISOS_R2=1 (autorizacion explicita, requerida en cada ejecucion -- este diagnostico " +
        "sube, lee y borra un objeto real en el bucket R2 configurado).",
    };
  }
  return { autorizado: true };
}
