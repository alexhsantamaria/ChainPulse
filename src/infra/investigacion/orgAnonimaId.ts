// Infraestructura — Incremento 6 (Investigacion), PR3 (job de construccion
// de DatasetVersion). Hash HMAC irreversible de un identificador de
// organizacion para k-anonimato (ver el comentario de
// DatasetContribution.orgAnonimaId en prisma/schema.prisma: "Hash HMAC
// irreversible (secreto de servidor) -- del empresaId real en origen=
// CUENTA_COMPLETA, o de un identificador estable por evaluacion en
// origen=EVALUACION_ANONIMA").
//
// Mismo patron que hashHuellaOrigen() (src/infra/rateLimit/huella.ts):
// createHmac con un secreto obligatorio de solo-servidor, nunca un hash
// sin salto/secreto (séria reversible por fuerza bruta contra el espacio
// de ids, que para cuids/UUIDs no es practico de romper por fuerza bruta,
// pero el criterio del proyecto es no confiar en la "dificultad" de un
// hash sin llave -- ver SEGURIDAD-credenciales.md). Deliberadamente un
// secreto PROPIO (INVESTIGACION_ORG_HMAC_SECRET), nunca reutiliza
// HUELLA_ORIGEN_SALT ni ningun otro secreto existente -- mismo criterio
// que AUTH_PLATAFORMA_SECRET ("nunca reutilizar AUTH_SECRET/
// NEXTAUTH_SECRET").
import { createHmac } from "node:crypto";

// Prefijo de dominio -- mismo motivo que "consulta-autenticada:v1:" en
// codificarHuellaConsultaAutenticada(): evita que un valor crudo de este
// origen pueda colisionar con un valor crudo de otro uso futuro del mismo
// secreto, y versiona el formato por si cambia mas adelante.
const PREFIJO_EVALUACION_ANONIMA = "investigacion:org-anonima:evaluacion-expres-v2:v1";
const PREFIJO_CUENTA_COMPLETA = "investigacion:org-anonima:empresa:v1";

function calcularHmac(valorCrudo: string): string {
  const secreto = process.env.INVESTIGACION_ORG_HMAC_SECRET;
  if (!secreto) {
    throw new Error(
      "INVESTIGACION_ORG_HMAC_SECRET no esta configurado (ver .env.example / SEGURIDAD-credenciales.md). " +
        "Sin este secreto, orgAnonimaId no se puede calcular -- nunca se cae a un hash sin llave.",
    );
  }
  return createHmac("sha256", secreto).update(valorCrudo).digest("hex");
}

/**
 * orgAnonimaId para origen=EVALUACION_ANONIMA -- ese flujo no tiene
 * organizacion real (es publico/anonimo), asi que cada EvaluacionExpresV2
 * cuenta como "una organizacion" propia para el umbral de k-anonimato
 * (ver el comentario del enum OrigenDatasetContribution). Determinista:
 * el mismo evaluacionExpresV2Id siempre produce el mismo orgAnonimaId
 * (necesario para que dos corridas del job, o una recomputacion
 * completa, cuenten la MISMA evaluacion como la MISMA organizacion
 * anonima, sin volver a contarla dos veces con hashes distintos).
 * Irreversible: no existe forma de recuperar evaluacionExpresV2Id a
 * partir del hash sin el secreto de servidor.
 */
export function calcularOrgAnonimaIdEvaluacionAnonima(evaluacionExpresV2Id: string): string {
  return calcularHmac(`${PREFIJO_EVALUACION_ANONIMA}:${evaluacionExpresV2Id}`);
}

/**
 * orgAnonimaId para origen=CUENTA_COMPLETA. Primer uso real: I6-15
 * (src/infra/investigacion/mapaConexionesAgregado.ts), que hashea el
 * empresaId devuelto por la funcion SQL SECURITY DEFINER
 * obtener_pares_mapa_para_investigacion -- esa funcion nunca devuelve
 * filas hasta que exista el consentimiento amplio de investigacion
 * agregada (ver cabecera de mapaConexionesAgregado.ts), asi que en la
 * practica esta funcion sigue sin producir datos reales hasta entonces,
 * pero ya esta conectada, no solo declarada.
 */
export function calcularOrgAnonimaIdCuentaCompleta(empresaId: string): string {
  return calcularHmac(`${PREFIJO_CUENTA_COMPLETA}:${empresaId}`);
}
