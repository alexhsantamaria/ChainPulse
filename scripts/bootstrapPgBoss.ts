// Script de un solo uso -- Bloque A del Incremento 2 (PLAN-DE-TRABAJO.md
// Seccion 18.4), extendido en el Incremento 4 (import de CSV) y ahora en
// el cierre del Incremento 6 (bloqueo 1 de la aceptacion operativa del
// Investigador, 2026-12-11). Crea el schema y las tablas propias de
// pg-boss y las 4 colas que la aplicacion espera, y le otorga a
// chainpulse_app (el rol restringido de la aplicacion en tiempo de
// ejecucion, sin permiso de DDL) los permisos de datos que necesita para
// usarlas.
//
// Mismo patron que "npm run prisma:migrate" (SHADOW_DATABASE_URL) y
// prisma/seed.ts (SEED_DATABASE_URL): correr esto con el rol
// neondb_owner, nunca con chainpulse_app, y nunca en cada despliegue.
//
// Uso:
//   npm run jobs:bootstrap
//
// Requiere SEED_DATABASE_URL en .env (el mismo rol neondb_owner que ya usa
// prisma/seed.ts -- ver .env.example).
//
// IMPORTANTE (2026-12-11, diseno revisado del bloqueo 1): este script es
// deliberadamente SOLO diagnostico + bootstrap del caso sano. Si
// "pgboss".version existe pero esta vacia (el estado que una rama Neon
// schema-only deja, confirmado empiricamente contra pg-boss@12.33.0 real
// esta misma ronda -- ver docs/engineering/diseno-pr-a-pr-b-bloqueos-
// aceptacion-investigador-2026-12-11.md, Seccion 4.1/4.2), este script
// NUNCA intenta repararlo -- ni con boss.start() (que, demostrado, no
// repara nada: termina sin lanzar y deja "version" igual de vacia), ni
// con ninguna otra logica de reconstruccion. Falla cerrado y senala el
// runbook y el script separado que SI hace la reparacion destructiva:
//   npx tsx scripts/reconstruirPgBoss.ts
// (ver docs/engineering/runbook-pgboss-rama-neon-desechable.md). Separar
// el camino destructivo de este script es una decision explicita de Alex
// (revision del 2026-12-11): el bootstrap cotidiano nunca debe poder
// borrar nada.
import "./_cargarEnv";
import { PgBoss } from "pg-boss";
import { Client } from "pg";
import {
  PGBOSS_SCHEMA,
  crearColasEsperadas,
  corregirPolicyExclusivaRetroactiva,
  diagnosticarInstalacionPgBoss,
  otorgarGrantsChainpulseApp,
} from "../src/infra/jobs/pgBossBootstrapComun";

async function main() {
  const connectionString = process.env.SEED_DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "SEED_DATABASE_URL no esta configurado (ver .env.example) -- este script necesita el rol neondb_owner, no chainpulse_app.",
    );
  }

  const clienteDiagnostico = new Client({ connectionString });
  await clienteDiagnostico.connect();
  let estado: Awaited<ReturnType<typeof diagnosticarInstalacionPgBoss>>;
  try {
    console.log(`Diagnosticando el estado de instalacion del schema "${PGBOSS_SCHEMA}"...`);
    estado = await diagnosticarInstalacionPgBoss(clienteDiagnostico, PGBOSS_SCHEMA);
  } finally {
    await clienteDiagnostico.end();
  }

  if (estado === "version_vacia") {
    console.error(
      `\nFALLO CERRADO: "${PGBOSS_SCHEMA}".version existe pero esta vacia.\n` +
        `Este es el estado inconsistente tipico de una rama Neon schema-only (el schema\n` +
        `se copio sin datos). boss.start() NO repara este caso -- esta demostrado\n` +
        `empiricamente que termina sin avisar y sin reparar nada. Este script nunca\n` +
        `intenta reconstruir el schema "${PGBOSS_SCHEMA}" por diseno (bloqueo 1, revision\n` +
        `del 2026-12-11): esa operacion es destructiva (DROP SCHEMA ... CASCADE) y vive,\n` +
        `a proposito, en un script separado con doble confirmacion:\n\n` +
        `  npx tsx scripts/reconstruirPgBoss.ts\n\n` +
        `Ver el runbook: docs/engineering/runbook-pgboss-rama-neon-desechable.md\n`,
    );
    process.exit(1);
    return;
  }

  console.log(`Estado de instalacion: "${estado}". Continuando con boss.start()...`);
  const boss = new PgBoss({ connectionString, schema: PGBOSS_SCHEMA });
  boss.on("error", (err) => console.error("[pg-boss]", err));

  console.log(`Creando/actualizando el schema "${PGBOSS_SCHEMA}" con neondb_owner...`);
  await boss.start();

  await crearColasEsperadas(boss);

  await boss.stop({ graceful: false, timeout: 5000 });

  console.log("Otorgando permisos de datos a chainpulse_app sobre el schema pgboss...");
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await otorgarGrantsChainpulseApp(client, PGBOSS_SCHEMA);
    console.log("Corrigiendo retroactivamente la policy de las colas con singletonKey a 'exclusive'...");
    await corregirPolicyExclusivaRetroactiva(client, PGBOSS_SCHEMA);
  } finally {
    await client.end();
  }

  console.log(
    "Listo. chainpulse_app ya puede usar boss.send()/fetch()/complete()/fail() en tiempo de ejecucion. " +
      "boss.createQueue() para una cola nueva sigue exigiendo correr este script de nuevo con neondb_owner.",
  );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
