// Infraestructura -- logica compartida y testeable de bootstrap/
// reconstruccion de pg-boss (PR-A, bloqueo 1 de la aceptacion operativa
// del Investigador, 2026-12-11). Los scripts de un solo uso
// (scripts/bootstrapPgBoss.ts, scripts/reconstruirPgBoss.ts) son
// wrappers delgados de lo que vive aqui -- mismo criterio ya establecido
// en el proyecto (construccionDatasetJob.ts delega en
// construccionDataset.ts, repararJobAtascado.ts delega en job.ts): la
// logica real es testeable con mocks de PgBoss/pg.Client, sin abrir
// ninguna conexion real.
import { COLA_PURGA_HUELLA_ORIGEN } from "./purgaHuellaOrigenJob";
import { COLA_IMPORTACION_CSV } from "../kpis/cobertura/job";
import { COLA_CONSTRUCCION_DATASET } from "../investigacion/construccionDatasetJob";
import { COLA_GENERACION_EXPORTACION } from "../investigacion/exportacionDatasetJob";
import { COLA_RECOMPUTO_ACCION_PRIORITARIA } from "./recomputoAccionPrioritariaJob";

export const PGBOSS_SCHEMA = "pgboss";

/**
 * Las 4 colas que dependen de singletonKey (deduplicacion creada+activo)
 * y por eso EXIGEN policy:"exclusive" -- "standard" (la default de
 * pg-boss) no tiene ningun indice unico parcial de deduplicacion (ver el
 * comentario historico de este archivo para COLA_IMPORTACION_CSV, y la
 * verificacion empirica de esta misma ronda contra pg-boss@12.33.0 real:
 * node_modules/pg-boss/dist/types.d.ts, QueuePolicy -- "exclusive only
 * allows 1 job to be queued or active"). encolarImportacionCsv(),
 * encolarConstruccionDataset() y encolarGeneracionExportacion() asumen
 * todos, en su propio docstring, que "pg-boss nunca deja dos jobs
 * ACTIVOS con la misma key en la cola al mismo tiempo" -- esa garantia
 * SOLO la da la policy "exclusive", nunca la default.
 */
export const COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE = [
  COLA_IMPORTACION_CSV,
  COLA_CONSTRUCCION_DATASET,
  COLA_GENERACION_EXPORTACION,
  // S8-03 (2026-12-16) -- recomputo de AccionPrioritariaAgregada,
  // deduplicado por singletonKey=cadenaId (ver
  // recomputoAccionPrioritariaJob.ts) -- exige "exclusive" por el mismo
  // motivo documentado arriba para las otras 3.
  COLA_RECOMPUTO_ACCION_PRIORITARIA,
] as const;

/** Las 5 colas que este proyecto espera que existan en el schema
 * "pgboss" en runtime -- usado tanto para crearlas como para verificar
 * que existen tras un bootstrap o una reconstruccion. */
export const TODAS_LAS_COLAS_ESPERADAS = [
  COLA_PURGA_HUELLA_ORIGEN,
  ...COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE,
] as const;

export type EstadoInstalacionPgBoss = "no_instalado" | "instalado_ok" | "version_vacia";

/**
 * Pura -- clasifica el estado de instalacion de pg-boss a partir del
 * conteo de filas de "pgboss".version, sin tocar la red.
 *
 * `filasVersion`:
 *   - null  -> la tabla "version" no existe todavia (primera vez).
 *   - 0     -> la tabla existe pero esta vacia -- el estado inconsistente
 *              confirmado empiricamente en esta ronda (ver el diseno
 *              revisado del 2026-12-11, Seccion 4.1, y
 *              scripts/reconstruirPgBoss.ts): Contractor.start() de
 *              pg-boss NO repara este caso por si solo -- ni crea, ni
 *              migra, termina sin lanzar ningun error y deja "version"
 *              vacia igual. Por eso este caso NUNCA debe continuar hacia
 *              boss.start() en el bootstrap cotidiano -- el camino de
 *              reparacion real vive, deliberadamente, en otro script
 *              (scripts/reconstruirPgBoss.ts), nunca aqui.
 *   - >=1   -> ya esta instalado; pg-boss decide por su cuenta si migrar.
 */
export function clasificarEstadoInstalacionPgBoss(filasVersion: number | null): EstadoInstalacionPgBoss {
  if (filasVersion === null) return "no_instalado";
  if (filasVersion === 0) return "version_vacia";
  return "instalado_ok";
}

/** Cliente minimo que las funciones de este archivo necesitan --
 * subconjunto deliberadamente angosto de pg.Client, para poder pasar un
 * cliente falso en pruebas sin importar "pg" ni abrir ninguna conexion. */
export interface ClientePgConQuery {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}

/**
 * Diagnostica, de solo lectura, el estado de instalacion de pg-boss en
 * `schema` (default "pgboss"). Nunca escribe nada -- como maximo dos
 * SELECT (to_regclass, y count(*) solo si la tabla realmente existe).
 */
export async function diagnosticarInstalacionPgBoss(
  client: ClientePgConQuery,
  schema: string = PGBOSS_SCHEMA,
): Promise<EstadoInstalacionPgBoss> {
  const existeTabla = await client.query<{ existe: string | null }>(`SELECT to_regclass($1) as existe`, [
    `"${schema}".version`,
  ]);
  if (!existeTabla.rows[0] || existeTabla.rows[0].existe === null) {
    return clasificarEstadoInstalacionPgBoss(null);
  }
  const conteo = await client.query<{ total: number }>(`SELECT count(*)::int as total FROM "${schema}".version`);
  const total = conteo.rows[0] ? Number(conteo.rows[0].total) : 0;
  return clasificarEstadoInstalacionPgBoss(total);
}

/** Subconjunto de PgBoss que `crearColasEsperadas` necesita, para poder
 * pasarle una instancia falsa en pruebas sin construir un PgBoss real. */
export interface BossConCreateQueue {
  // Promise<void> -- coincide exactamente con la firma real de PgBoss
  // (node_modules/pg-boss/dist/index.d.ts: createQueue(...): Promise<void>).
  createQueue(name: string, options?: { policy?: string }): Promise<void>;
}

/**
 * Crea las 5 colas esperadas con su policy correcta -- compartido entre
 * el bootstrap cotidiano y el script de reconstruccion, para que ambos
 * nunca puedan divergir sobre cuales colas existen o que policy les
 * corresponde a cada una.
 */
export async function crearColasEsperadas(boss: BossConCreateQueue): Promise<void> {
  console.log(`Creando la cola "${COLA_PURGA_HUELLA_ORIGEN}" (policy=standard, usa singletonSeconds, no singletonKey)...`);
  await boss.createQueue(COLA_PURGA_HUELLA_ORIGEN);
  for (const cola of COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE) {
    console.log(`Creando la cola "${cola}" (policy=exclusive -- usa singletonKey, exige esta policy)...`);
    await boss.createQueue(cola, { policy: "exclusive" });
  }
}

/**
 * Correccion retroactiva de policy -- ver el comentario historico
 * original de este script para COLA_IMPORTACION_CSV: boss.createQueue()
 * es "INSERT ... ON CONFLICT DO NOTHING" (node_modules/pg-boss/dist/
 * plans.js), asi que si una cola YA existia con otra policy,
 * createQueue() no la corrige -- es un no-op silencioso. Este UPDATE si
 * la corrige. Idempotente: no-op si las 4 colas ya estan en "exclusive".
 */
export async function corregirPolicyExclusivaRetroactiva(
  client: ClientePgConQuery,
  schema: string = PGBOSS_SCHEMA,
): Promise<void> {
  await client.query(
    `UPDATE "${schema}".queue SET policy = 'exclusive', updated_on = now()
     WHERE name = ANY($1) AND policy IS DISTINCT FROM 'exclusive'`,
    [[...COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE]],
  );
}

/**
 * Otorga a chainpulse_app los permisos de datos sobre `schema` -- mismas
 * 4 sentencias que este script ya ejecutaba, ahora compartidas con el
 * script de reconstruccion (que, al hacer DROP SCHEMA ... CASCADE,
 * tambien borra estos grants y necesita volver a otorgarlos despues).
 */
export async function otorgarGrantsChainpulseApp(
  client: ClientePgConQuery,
  schema: string = PGBOSS_SCHEMA,
): Promise<void> {
  await client.query(`GRANT USAGE ON SCHEMA "${schema}" TO chainpulse_app`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "${schema}" TO chainpulse_app`);
  await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA "${schema}" TO chainpulse_app`);
  await client.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA "${schema}" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO chainpulse_app`,
  );
}

export interface AutorizacionReconstruccion {
  readonly autorizado: boolean;
  readonly razon?: string;
}

/**
 * Pura -- implementa la doble confirmacion exigida por Alex (revision
 * del 2026-12-11) para el camino destructivo (DROP SCHEMA ... CASCADE).
 * Nunca basta con una variable generica "=1": se exige ademas que quien
 * corre el script escriba el hostname EXACTO (no un substring, no una
 * coincidencia parcial) de la base a la que SEED_DATABASE_URL apunta --
 * para que ejecutar esto contra la base equivocada por inercia sea
 * deliberadamente dificil.
 */
export function verificarAutorizacionReconstruccion(opciones: {
  readonly intencion: string | undefined;
  readonly hostConfirmado: string | undefined;
  readonly hostReal: string;
}): AutorizacionReconstruccion {
  if (opciones.intencion !== "1") {
    return {
      autorizado: false,
      razon: "Falta RECONSTRUIR_PGBOSS_INTENCION=1 (declaracion explicita de intencion).",
    };
  }
  if (!opciones.hostConfirmado) {
    return {
      autorizado: false,
      razon: "Falta RECONSTRUIR_PGBOSS_EN=<hostname-exacto> (debe ser EXACTAMENTE igual al host real, no un fragmento).",
    };
  }
  if (opciones.hostConfirmado !== opciones.hostReal) {
    return {
      autorizado: false,
      razon:
        `RECONSTRUIR_PGBOSS_EN="${opciones.hostConfirmado}" no coincide EXACTAMENTE con el host real ` +
        `"${opciones.hostReal}" -- esta es la verificacion fuerte del destino: nunca se acepta un substring ` +
        `ni una coincidencia parcial, solo una igualdad exacta de cadena.`,
    };
  }
  return { autorizado: true };
}

/** Extrae el hostname de una cadena de conexion Postgres, sin exponer
 * credenciales en ningun log. Lanza si la cadena no es una URL valida. */
export function extraerHostDeConnectionString(connectionString: string): string {
  return new URL(connectionString).hostname;
}

export interface ResultadoVerificacionReconstruccion {
  readonly ok: boolean;
  readonly fallos: readonly string[];
}

/** Subconjunto de PgBoss que la verificacion final necesita para
 * confirmar que el modo runtime arranca -- nunca el PgBoss completo. */
export interface BossRuntimeVerificable {
  // Promise<unknown> -- la firma real de PgBoss es start(): Promise<this>
  // (se devuelve a si misma para encadenar); a esta funcion no le importa
  // el valor resuelto, solo que no lance.
  start(): Promise<unknown>;
  stop(options?: { graceful?: boolean; timeout?: number }): Promise<void>;
}

export type FabricaBossRuntime = () => BossRuntimeVerificable;

/**
 * Verificacion final OBLIGATORIA tras una reconstruccion -- nunca se
 * reporta exito solo porque ninguna llamada lanzo una excepcion (ese fue
 * exactamente el error de diseno que la demostracion empirica de esta
 * ronda encontro en boss.start() normal contra el estado roto: termina
 * sin lanzar y sin haber reparado nada). Revisa, en orden, y ACUMULA
 * todos los fallos en vez de cortar en el primero -- para que el reporte
 * final diga exactamente que fallo, no solo que algo fallo.
 *
 * Verifica, en este orden:
 *   1. "pgboss".version tiene exactamente 1 fila.
 *   2. Las 5 colas esperadas existen.
 *   3. Las 4 colas que usan singletonKey tienen policy='exclusive'.
 *   4. chainpulse_app tiene al menos un grant SELECT sobre el schema.
 *   5. Una instancia de runtime (createSchema:false, migrate:false,
 *      igual que obtenerBoss()) arranca sin lanzar "pg-boss database
 *      requires migrations" ni ningun otro error.
 */
export async function verificarReconstruccionPgBoss(
  client: ClientePgConQuery,
  crearBossRuntime: FabricaBossRuntime,
  schema: string = PGBOSS_SCHEMA,
): Promise<ResultadoVerificacionReconstruccion> {
  const fallos: string[] = [];

  const version = await client.query<{ total: number }>(`SELECT count(*)::int as total FROM "${schema}".version`);
  const totalVersion = version.rows[0] ? Number(version.rows[0].total) : 0;
  if (totalVersion !== 1) {
    fallos.push(`"${schema}".version tiene ${totalVersion} fila(s) (se esperaba exactamente 1).`);
  }

  const colas = await client.query<{ name: string }>(`SELECT name FROM "${schema}".queue WHERE name = ANY($1)`, [
    [...TODAS_LAS_COLAS_ESPERADAS],
  ]);
  const nombresEncontrados = new Set(colas.rows.map((fila) => fila.name));
  for (const esperada of TODAS_LAS_COLAS_ESPERADAS) {
    if (!nombresEncontrados.has(esperada)) {
      fallos.push(`La cola "${esperada}" no existe tras la reconstruccion.`);
    }
  }

  const policies = await client.query<{ name: string; policy: string }>(
    `SELECT name, policy FROM "${schema}".queue WHERE name = ANY($1)`,
    [[...COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE]],
  );
  const policyPorNombre = new Map(policies.rows.map((fila) => [fila.name, fila.policy]));
  for (const cola of COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE) {
    const policyActual = policyPorNombre.get(cola);
    if (policyActual !== "exclusive") {
      fallos.push(`La cola "${cola}" no tiene policy='exclusive' (tiene "${policyActual ?? "(ausente)"}").`);
    }
  }

  const grants = await client.query<{ total: number }>(
    `SELECT count(*)::int as total FROM information_schema.role_table_grants
     WHERE table_schema = $1 AND grantee = 'chainpulse_app' AND privilege_type = 'SELECT'`,
    [schema],
  );
  const totalGrants = grants.rows[0] ? Number(grants.rows[0].total) : 0;
  if (totalGrants === 0) {
    fallos.push(`chainpulse_app no tiene ningun grant SELECT sobre el schema "${schema}" tras la reconstruccion.`);
  }

  try {
    const bossRuntime = crearBossRuntime();
    await bossRuntime.start();
    await bossRuntime.stop({ graceful: false, timeout: 5000 });
  } catch (error) {
    fallos.push(
      `La instancia de runtime (createSchema:false, migrate:false) lanzo al arrancar: ${(error as Error).message}`,
    );
  }

  return { ok: fallos.length === 0, fallos };
}
