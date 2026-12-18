// RF24 -- hash del correo entrante para crear_solicitud_derechos, PR-B.
//
// DEBE coincidir byte-a-byte con la normalizacion que hace la propia
// funcion SQL (prisma/migrations/20261022100000_rf24_funciones_
// controladas/migration.sql, funcion 1):
//
//   encode(sha256(convert_to(lower(trim(correo)), 'UTF8')), 'hex')
//
// -- lower()+trim() en Postgres (locale "C" para este proyecto, igual
// que JS toLowerCase()/trim() para el rango ASCII que cubre un correo
// valido), convert_to(..., 'UTF8') antes de hashear (Postgres puede
// correr con otro server_encoding; UTF8 explicito evita cualquier
// divergencia con Buffer.from(str, "utf8") del lado de Node). Nunca se
// envia el correo en claro a la funcion -- solo este hash (v5 Seccion 3,
// "nunca una segunda copia del correo").
import { createHash } from "node:crypto";

export function hashCorreoParaSolicitudDerechos(correo: string): string {
  const normalizado = correo.toLowerCase().trim();
  return createHash("sha256").update(normalizado, "utf8").digest("hex");
}
