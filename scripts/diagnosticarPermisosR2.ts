// Script de un solo uso, MANUAL -- bloqueo 2 de la aceptacion operativa
// del Investigador (2026-12-11, diseno revisado y aprobado). Diagnostica
// si la credencial R2 configurada (R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/
// R2_SECRET_ACCESS_KEY/R2_BUCKET_NAME) tiene el permiso minimo necesario
// para las exportaciones de investigacion: Put, lectura (HEAD + GET) y
// Delete sobre una clave SINTETICA bajo "research/exports/" -- nunca
// ListBucket, nunca toca ninguna clave real.
//
// Uso:
//   DIAGNOSTICAR_PERMISOS_R2=1 npx tsx scripts/diagnosticarPermisosR2.ts
//
// La autorizacion se exige en CADA ejecucion -- nunca se asume de una
// corrida anterior. Nunca imprime ninguna credencial, el contenido del
// objeto sintetico, ni ninguna URL firmada.
//
// Ver el contrato completo y el checklist de configuracion de la
// credencial: docs/engineering/contrato-permisos-r2-exportaciones-investigacion.md
import "./_cargarEnv";
import { diagnosticarPermisosR2, verificarAutorizacionDiagnosticoR2 } from "../src/infra/investigacion/diagnosticoPermisosR2";

async function main() {
  const autorizacion = verificarAutorizacionDiagnosticoR2({ autorizacion: process.env.DIAGNOSTICAR_PERMISOS_R2 });
  if (!autorizacion.autorizado) {
    console.error(
      `\nABORTADO -- ${autorizacion.razon}\n\n` +
        `Para autorizar esta corrida (sube, lee y borra UNA clave sintetica real en el bucket R2 configurado):\n` +
        `  DIAGNOSTICAR_PERMISOS_R2=1 npx tsx scripts/diagnosticarPermisosR2.ts\n`,
    );
    process.exit(1);
    return;
  }

  console.log(
    'Diagnosticando los permisos de la credencial R2 configurada (Put, HEAD, GET, Delete) sobre una clave sintetica bajo "research/exports/"...',
  );
  console.log("(Nunca se imprime ninguna credencial, el contenido del objeto, ni ninguna URL firmada.)\n");

  const resultado = await diagnosticarPermisosR2();

  console.log(`Clave sintetica usada (ya eliminada): ${resultado.clave}`);
  const operaciones: Array<[string, (typeof resultado)["put"]]> = [
    ["PutObject", resultado.put],
    ["HeadObject (cubre existe())", resultado.head],
    ["GetObject (cubre la descarga firmada de urlDescargaExportacion.ts)", resultado.get],
    ["DeleteObject (limpieza)", resultado.delete],
  ];
  for (const [nombre, op] of operaciones) {
    console.log(op.ok ? `  OK    -- ${nombre}` : `  FALLO -- ${nombre}: ${op.error}`);
  }

  const faltantes = operaciones.filter(([, op]) => !op.ok).map(([nombre]) => nombre);
  if (faltantes.length > 0) {
    console.error(
      `\nLa credencial R2 configurada NO tiene el permiso minimo necesario (falta: ${faltantes.join(", ")}).\n` +
        "Ver docs/engineering/contrato-permisos-r2-exportaciones-investigacion.md para la politica minima requerida.\n",
    );
    process.exit(1);
    return;
  }

  console.log("\nLa credencial R2 configurada cumple el contrato minimo (Put, lectura via HEAD/GET, Delete).");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
