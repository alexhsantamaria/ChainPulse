// Infraestructura — instancia de PgBoss para el runtime de jobs en segundo
// plano (ADR-0004, Bloque A del Incremento 2: Vercel Cron/GitHub Actions
// invocan /api/internal/jobs/run, que hace boss.fetch() + complete()/fail()
// — nunca boss.work(), nunca un proceso persistente, coherente con Vercel
// serverless). No confundir con src/infra/prisma/client.ts: PgBoss
// administra su propio pool de conexiones "pg", no reutiliza el adapter de
// Prisma.
import { PgBoss } from "pg-boss";
import { logError } from "../log";
import { normalizarSslPostgres } from "../prisma/normalizarSsl";

const MENSAJE_PGBOSS_REQUIERE_MIGRACIONES = "pg-boss database requires migrations";

/**
 * Traduce el error "pg-boss database requires migrations" (lanzado por
 * Contractor.check() -- node_modules/pg-boss/dist/contractor.js -- cuando
 * "pgboss".version no coincide con la version esperada, incluido el caso
 * version vacia que deja una rama Neon schema-only) en un error accionable
 * que senala el runbook, preservando la causa original via `cause`.
 * Bloqueo 1 de la aceptacion operativa del Investigador, 2026-12-11.
 *
 * Cualquier OTRO error de start() (p.ej. no se pudo conectar) se devuelve
 * SIN TOCAR -- misma instancia, mismo mensaje -- este cambio nunca oculta
 * ni reinterpreta un fallo real de conexion/arranque.
 */
export function traducirErrorStartPgBoss(err: unknown): Error {
  const mensaje = err instanceof Error ? err.message : String(err);
  if (mensaje.includes(MENSAJE_PGBOSS_REQUIERE_MIGRACIONES)) {
    return new Error(
      'El schema "pgboss" esta en un estado inconsistente (version vacia o desactualizada) -- ' +
        "boss.start() en modo runtime (createSchema:false, migrate:false) nunca repara esto por si solo " +
        "(demostrado empiricamente, ver el diseno del 2026-12-11). Ver el runbook: " +
        "docs/engineering/runbook-pgboss-rama-neon-desechable.md -- la reparacion (destructiva, DROP SCHEMA " +
        "... CASCADE) vive a proposito en scripts/reconstruirPgBoss.ts, SOLO para una rama Neon desechable, " +
        "nunca para produccion.",
      { cause: err },
    );
  }
  return err instanceof Error ? err : new Error(mensaje);
}


const globalForBoss = globalThis as unknown as { pgBoss?: PgBoss };

/**
 * Devuelve una instancia de PgBoss ya iniciada. createSchema/migrate en
 * false a proposito: chainpulse_app (el rol restringido de la aplicacion en
 * tiempo de ejecucion) no tiene permiso de DDL, mismo criterio que el resto
 * del proyecto (ver .env.example, prisma/rls.sql). El schema "pgboss" y la
 * cola de purga se crean UNA SOLA VEZ con el rol neondb_owner via
 * `npm run jobs:bootstrap` (scripts/bootstrapPgBoss.ts) — nunca en cada
 * invocacion de esta funcion.
 */
export async function obtenerBoss(): Promise<PgBoss> {
  if (!globalForBoss.pgBoss) {
    const boss = new PgBoss({
      connectionString: normalizarSslPostgres(process.env.DATABASE_URL),
      schema: "pgboss",
      supervise: false, // sin temporizadores de mantenimiento en un proceso serverless de vida corta
      schedule: false, // el disparo es externo (Vercel Cron/GitHub Actions), no el scheduler interno de pg-boss
      createSchema: false,
      migrate: false,
    });

    // Listener de "error" ANTES de start() -- hallazgo de la revision de
    // solo lectura del 2026-10-01: PgBoss extiende EventEmitter, y
    // Manager#start() arma un queueCacheInterval que corre de forma
    // INCONDICIONAL (no depende de la opcion "supervise" de arriba -- ver
    // node_modules/pg-boss/dist/manager.js, metodo start()). Si esa
    // comprobacion periodica falla (p.ej. un timeout de conexion contra
    // Neon), onCacheQueues() emite "error" en la instancia -- y sin ningun
    // oyente, Node trata ese "error" como una excepcion no capturada. Esto
    // es exactamente el unhandledRejection intermitente que se veia en
    // Manager.onCacheQueues durante las corridas de integracion.
    //
    // IMPORTANTE -- esto NO corrige la causa raiz de ese error (por que el
    // timeout de conexion ocurre), ni cambia ningun timeout, politica de
    // reintento, la opcion "supervise" ni ningun estado de job: solo evita
    // que un error ya emitido se propague como excepcion no capturada,
    // registrandolo con el mismo logger sanitizado que usa el resto del
    // proyecto (src/infra/log.ts -- nunca expone DATABASE_URL ni ningun
    // otro secreto, solo contexto + mensaje + stack). Mismo patron que ya
    // usa scripts/bootstrapPgBoss.ts para su propia instancia de un solo
    // uso (boss.on("error", ...)), aplicado aca a la instancia compartida.
    //
    // Guard de listenerCount -- defensivo, no solo por este bloque (que ya
    // corre una sola vez por el "if" de arriba): evita que una futura
    // modificacion de este archivo, o una reconstruccion del modulo en
    // pruebas, termine agregando el mismo listener mas de una vez sobre la
    // misma instancia.
    if (boss.listenerCount("error") === 0) {
      boss.on("error", (err) => {
        logError("infra/jobs/pgBoss", err);
      });
    }

    globalForBoss.pgBoss = boss;
  }
  const boss = globalForBoss.pgBoss;
  // Un fallo real de start() (p.ej. no puede conectar en absoluto) sigue
  // propagandose tal cual -- traducirErrorStartPgBoss() solo reescribe el
  // mensaje cuando es especificamente "pg-boss database requires
  // migrations" (bloqueo 1, 2026-12-11), para cualquier otro error
  // devuelve la misma instancia sin modificarla.
  try {
    await boss.start(); // idempotente: si ya esta iniciada, no repite trabajo contra la base.
  } catch (err) {
    throw traducirErrorStartPgBoss(err);
  }
  return boss;
}

/**
 * Cierra la instancia compartida. Solo para scripts de un solo uso
 * (bootstrap, tests) — nunca dentro del Route Handler serverless, donde
 * cerrar la conexion en cada invocacion anularia el propósito de reusar el
 * pool entre invocaciones calientes.
 */
export async function cerrarBoss(): Promise<void> {
  if (globalForBoss.pgBoss) {
    await globalForBoss.pgBoss.stop({ graceful: false, timeout: 5000 });
    globalForBoss.pgBoss = undefined;
  }
}
