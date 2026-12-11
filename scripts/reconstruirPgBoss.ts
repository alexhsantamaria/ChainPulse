// Script de un solo uso, DESTRUCTIVO -- separado a proposito de
// scripts/bootstrapPgBoss.ts (decision explicita de Alex, revision del
// 2026-12-11, bloqueo 1 de la aceptacion operativa del Investigador).
//
// Repara el unico estado que scripts/bootstrapPgBoss.ts detecta pero
// nunca intenta arreglar: "pgboss".version existe pero esta vacia (el
// estado que deja una rama Neon schema-only -- el schema se copio sin
// datos). Demostrado empiricamente (ver docs/engineering/diseno-pr-a-
// pr-b-bloqueos-aceptacion-investigador-2026-12-11.md, Seccion 4.1/4.2,
// contra Postgres local desechable + pg-boss@12.33.0 real) que
// boss.start() NO repara este caso -- ni crea, ni migra, termina sin
// avisar. La UNICA reparacion que funciono en esa demostracion fue:
//
//   DROP SCHEMA "pgboss" CASCADE;
//   -- seguido de un boss.start() con opciones por defecto (crea todo de
//   -- nuevo desde cero).
//
// Esto DESTRUYE cualquier job/cola/dato existente en el schema "pgboss".
// Aceptable UNICAMENTE en una rama Neon desechable sin trafico real.
// PROHIBIDO ABSOLUTO en produccion -- no existe, a proposito, ninguna
// variable de entorno que lo permita.
//
// Uso:
//   RECONSTRUIR_PGBOSS_INTENCION=1 RECONSTRUIR_PGBOSS_EN=<hostname-exacto> \
//     npx tsx scripts/reconstruirPgBoss.ts
//
// Las dos variables son obligatorias:
//   - RECONSTRUIR_PGBOSS_INTENCION=1       declara la intencion explicita.
//   - RECONSTRUIR_PGBOSS_EN=<hostname>     debe ser EXACTAMENTE (no un
//     fragmento, no un substring) el hostname que esta en SEED_DATABASE_URL.
//     Esto es la verificacion fuerte del destino: copiar y pegar el
//     hostname real es obligatorio, nunca basta con adivinar o truncar.
//
// Este script NUNCA debe:
//   - correr desde CI, un git hook, un pipeline de despliegue, ni ser
//     invocado automaticamente por la aplicacion (ningun Route Handler,
//     ningun cron, ningun otro script lo importa ni lo ejecuta);
//   - imprimir la cadena de conexion completa ni ninguna credencial --
//     solo el hostname (ya de por si no sensible: es lo que el operador
//     tiene que confirmar) y conteos agregados;
//   - ejecutarse sin que las dos variables de entorno de arriba coincidan
//     exactamente.
//
// Ver el runbook completo: docs/engineering/runbook-pgboss-rama-neon-desechable.md
import "./_cargarEnv";
import { PgBoss } from "pg-boss";
import { Client } from "pg";
import {
  PGBOSS_SCHEMA,
  crearColasEsperadas,
  corregirPolicyExclusivaRetroactiva,
  extraerHostDeConnectionString,
  otorgarGrantsChainpulseApp,
  verificarAutorizacionReconstruccion,
  verificarReconstruccionPgBoss,
} from "../src/infra/jobs/pgBossBootstrapComun";

async function main() {
  const connectionString = process.env.SEED_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "SEED_DATABASE_URL no esta configurado (ver .env.example) -- este script necesita el rol neondb_owner, no chainpulse_app.",
    );
  }

  const hostReal = extraerHostDeConnectionString(connectionString);

  const autorizacion = verificarAutorizacionReconstruccion({
    intencion: process.env.RECONSTRUIR_PGBOSS_INTENCION,
    hostConfirmado: process.env.RECONSTRUIR_PGBOSS_EN,
    hostReal,
  });

  if (!autorizacion.autorizado) {
    console.error(
      `\nABORTADO -- autorizacion de reconstruccion insuficiente.\n` +
        `Host real (extraido de SEED_DATABASE_URL): "${hostReal}"\n` +
        `Motivo: ${autorizacion.razon}\n\n` +
        `Para autorizar esta operacion DESTRUCTIVA, correr con:\n` +
        `  RECONSTRUIR_PGBOSS_INTENCION=1 RECONSTRUIR_PGBOSS_EN=${hostReal} npx tsx scripts/reconstruirPgBoss.ts\n\n` +
        `Solo en una rama Neon desechable. Nunca en produccion.\n`,
    );
    process.exit(1);
    return;
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    // Conteos agregados PREVIOS al DROP -- unicamente hostname + numeros,
    // nunca payloads ni credenciales, para que el operador pueda juzgar
    // el impacto antes de que sea irreversible.
    const { rows: filasJobs } = await client.query<{ total: string }>(
      `SELECT count(*)::int as total FROM "${PGBOSS_SCHEMA}".job`,
    );
    const { rows: filasColas } = await client.query<{ total: string }>(
      `SELECT count(*)::int as total FROM "${PGBOSS_SCHEMA}".queue`,
    );
    const totalJobs = filasJobs[0] ? Number(filasJobs[0].total) : "desconocido";
    const totalColas = filasColas[0] ? Number(filasColas[0].total) : "desconocido";

    console.warn(
      `\n¡ADVERTENCIA! Esto va a borrar TODO el schema "${PGBOSS_SCHEMA}" (DROP SCHEMA ... CASCADE) y\n` +
        `recrearlo desde cero. Todo lo que haya ahi se PIERDE -- no hay forma de deshacerlo.\n\n` +
        `  Host:                "${hostReal}"\n` +
        `  Jobs existentes:      ${totalJobs}\n` +
        `  Colas existentes:     ${totalColas}\n\n` +
        `Autorizacion confirmada (RECONSTRUIR_PGBOSS_EN coincide exactamente con el host). Procediendo...\n`,
    );

    console.log(`Ejecutando DROP SCHEMA "${PGBOSS_SCHEMA}" CASCADE...`);
    await client.query(`DROP SCHEMA IF EXISTS "${PGBOSS_SCHEMA}" CASCADE`);
  } catch (err) {
    await client.end();
    throw err;
  }
  await client.end();

  console.log(`Recreando el schema "${PGBOSS_SCHEMA}" desde cero con opciones por defecto (boss.start())...`);
  const boss = new PgBoss({ connectionString, schema: PGBOSS_SCHEMA });
  boss.on("error", (err) => console.error("[pg-boss]", err));
  await boss.start();
  await crearColasEsperadas(boss);
  await boss.stop({ graceful: false, timeout: 5000 });

  const clienteGrants = new Client({ connectionString });
  await clienteGrants.connect();
  try {
    console.log("Otorgando permisos de datos a chainpulse_app sobre el schema pgboss reconstruido...");
    await otorgarGrantsChainpulseApp(clienteGrants, PGBOSS_SCHEMA);
    await corregirPolicyExclusivaRetroactiva(clienteGrants, PGBOSS_SCHEMA);
  } finally {
    await clienteGrants.end();
  }

  console.log("Verificando obligatoriamente el resultado de la reconstruccion...");
  const clienteVerificacion = new Client({ connectionString });
  await clienteVerificacion.connect();
  let resultado: Awaited<ReturnType<typeof verificarReconstruccionPgBoss>>;
  try {
    resultado = await verificarReconstruccionPgBoss(
      clienteVerificacion,
      () =>
        new PgBoss({
          connectionString,
          schema: PGBOSS_SCHEMA,
          createSchema: false,
          migrate: false,
        }),
      PGBOSS_SCHEMA,
    );
  } finally {
    await clienteVerificacion.end();
  }

  if (!resultado.ok) {
    console.error(
      `\nFALLO: la reconstruccion no paso la verificacion obligatoria. El schema puede haber quedado en un\n` +
        `estado parcial -- no se reporta exito.\n\nFallos encontrados:\n` +
        resultado.fallos.map((f) => `  - ${f}`).join("\n") +
        "\n",
    );
    process.exit(1);
    return;
  }

  console.log(
    "\nReconstruccion verificada con exito: \"pgboss\".version tiene una fila valida, las 4 colas existen, " +
      "las 3 colas con singletonKey tienen policy='exclusive', chainpulse_app tiene sus grants, y una instancia " +
      "de runtime (createSchema:false, migrate:false) arranca sin lanzar.\n",
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
