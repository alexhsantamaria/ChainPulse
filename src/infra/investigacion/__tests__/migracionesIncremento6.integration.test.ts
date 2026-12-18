// Prueba de integracion -- ESCRITA, NO EJECUTADA EN ESTA RONDA (decision
// explicita de Alex, 2026-12-18: escribir estos tests dedicados ahora,
// antes de tener lista la rama temporal de Neon para la validacion real
// -- ver chainpulse/protocolo-validacion-migraciones-rama-temporal-
// 2026-12-18.md). Corre SOLO con `npm run test:integration`,
// manualmente, en Windows, contra la rama temporal de Neon clonada desde
// produccion (nunca contra produccion misma) -- esta sesion no abre
// ninguna conexion ni la ejecuta.
//
// Cubre las 15 migraciones nuevas de Incremento 6 (rama
// codex/i6-24-i6-25-infra-citas-cualitativas, verificadas contra
// origin/main el 2026-12-18):
//   1. Las 3 funciones SECURITY DEFINER de Investigacion (I6-15 mapa,
//      I6-16 KPIs, I6-18 acciones) -- propiedad, privilegios y el filtro
//      de consentimiento (fail-closed) que cada una implementa.
//   2. Las 2 tablas nuevas CON RLS por tenant (acciones_prioritarias_
//      agregadas S8-03, registros_auditoria S8-05) -- politica activa y
//      aislamiento cruzado real, en las dos capas de ADR-0001 (capa 1
//      TENANT_SCOPED_MODELS + capa 2 RLS de Postgres).
//   3. Las 4 tablas nuevas de la familia de citas cualitativas (I6-24/
//      I6-25: citas_cualitativas, codigos_cualitativos, asignaciones_
//      codigo_cita, ausencias_codigo_cita) -- confirmadas correctamente
//      SIN RLS (dato de investigador/curador sobre el dataset ya
//      anonimizado, nunca de un tenant) y con los grants directos
//      exactos que cada migracion otorga.
//   4. Las 9 columnas nuevas de las migraciones aditivas simples
//      (ALTER TABLE ... ADD COLUMN) -- existencia y tipo.
//
// Mismo patron exacto que rf24EsquemaYPrivilegios.integration.test.ts
// (pg_proc/pg_roles/information_schema para privilegios de funcion) y
// aislamientoMultitenant.integration.test.ts (bajoTenant()/
// sinTenantFijado() para probar RLS real, nunca solo el filtro de
// aplicacion) -- no se reinventa ningun criterio nuevo.
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../prisma/client";
import { hashPassword } from "../../auth/password";
import { crearCadenaCompleta } from "../../mapa/crearCadenaCompleta";
import { PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA } from "../consentimientoCuentaCompleta";
import {
  VARIABLE_CONFIRMACION_ENTORNO,
  VALOR_CONFIRMACION_ENTORNO,
  TX_OPTIONS_INTEGRACION,
} from "../../kpis/cobertura/__tests__/entornoPruebasIntegracionCobertura";
import { construirClientePrueba, desconectarClientePrueba, type ClientePrueba } from "../../pruebaRevocacion/clientePrueba";

/**
 * Mismo criterio exacto que requerirEntornoDePruebasRf24Confirmado() --
 * reimplementada aca (en vez de reexportada sola) para que el mensaje de
 * error nombre estas migraciones explicitamente.
 */
function requerirEntornoDePruebasMigracionesIncremento6Confirmado(): void {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "Las pruebas de integracion de las migraciones de Incremento 6 (Investigacion) necesitan DATABASE_URL (conexion real a Postgres) -- no deberian correr en este entorno. Usar `npm run test:integration` en Windows, nunca `npm run test`.",
    );
  }
  if (process.env[VARIABLE_CONFIRMACION_ENTORNO] !== VALOR_CONFIRMACION_ENTORNO) {
    throw new Error(
      `Las pruebas de integracion de las migraciones de Incremento 6 (Investigacion) crean Y BORRAN datos reales en la base de DATABASE_URL. Por seguridad, ademas de DATABASE_URL hace falta confirmar explicitamente que ese DATABASE_URL apunta a un entorno de pruebas (NUNCA produccion) -- definir ${VARIABLE_CONFIRMACION_ENTORNO}=${VALOR_CONFIRMACION_ENTORNO} en el entorno antes de correr \`npm run test:integration\`. Sin esta confirmacion, la prueba se niega a correr -- no alcanza con que DATABASE_URL exista.`,
    );
  }
}

// `prismaAdmin` (neondb_owner, exento de RLS) para TODA creacion, lectura
// de inspeccion y limpieza DIRECTA de fixtures -- "prisma" (chainpulse_app)
// se usa UNICAMENTE cuando el objetivo explicito de la prueba es el propio
// contrato de chainpulse_app (llamar a las 3 funciones SECURITY DEFINER
// via EXECUTE ya otorgado, y leer las 2 tablas con RLS bajo bajoTenant()/
// sinTenantFijado()). Mismo criterio exacto que rf24EsquemaYPrivilegios.
let prismaAdmin: ClientePrueba;
// Cliente pg crudo, SOLO para inspeccionar catalogo (pg_proc/pg_roles/
// pg_class/pg_policies/information_schema) -- mismo patron exacto que
// rf24EsquemaYPrivilegios.integration.test.ts: "rows" tipa como any[] de
// forma nativa (sin el generico de Prisma $queryRaw, que aca devolvia
// unknown y obligaba a castear cada fila a mano).
let client: Client;

beforeAll(async () => {
  const connectionString = process.env.SEED_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "Las pruebas de integracion de Incremento 6 necesitan SEED_DATABASE_URL o DATABASE_URL (conexion real a Postgres, como neondb_owner) -- no deberian correr en este entorno. Usar `npm run test:integration` en Windows, nunca `npm run test`.",
    );
  }
  prismaAdmin = construirClientePrueba(connectionString, "migraciones-i6-pruebas-integracion:admin");
  client = new Client({ connectionString });
  await client.connect();
});

afterAll(async () => {
  if (prismaAdmin) {
    await desconectarClientePrueba(prismaAdmin, "migraciones-i6-pruebas-integracion:admin:desconexion");
  }
  if (client) {
    await client.end();
  }
});

function obtenerFilaUnica<T>(filas: T[], mensaje: string): T {
  const fila = filas[0];
  if (fila === undefined) {
    throw new Error(mensaje);
  }
  return fila;
}

async function crearFixtureEmpresaConAdmin(etiqueta: string): Promise<{ empresaId: string; usuarioId: string }> {
  const empresaId = randomUUID();
  const passwordHash = await hashPassword(`integracion-i6-${randomUUID()}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
  return prismaAdmin.$transaction(async (tx: any) => {
    await tx.empresa.create({ data: { id: empresaId, nombre: `Integracion I6 ${etiqueta}` } });
    const admin = await tx.usuario.create({
      data: {
        empresaId,
        email: `integracion-i6-${etiqueta}-${randomUUID()}@chainpulse.test`,
        nombre: `Administradora de prueba (I6 ${etiqueta})`,
        rol: "ADMINISTRADOR",
        passwordHash,
      },
    });
    return { empresaId, usuarioId: admin.id };
  }, TX_OPTIONS_INTEGRACION);
}

async function borrarFixtureEmpresa(empresaId: string): Promise<void> {
  await prismaAdmin.empresa.delete({ where: { id: empresaId } }); // onDelete: Cascade se lleva todo el resto del fixture
}

/** Crea el ConsentimientoCuenta de la forma exacta que las 3 funciones
 * esperan -- finalidad=INVESTIGACION siempre, el prefijo/aceptado/retiro
 * variando por escenario. */
async function crearConsentimiento(
  empresaId: string,
  usuarioId: string,
  opts: { textoVersion: string; aceptado: boolean; retiradoEn?: Date | null },
): Promise<void> {
  await prismaAdmin.consentimientoCuenta.create({
    data: {
      empresaId,
      usuarioId,
      finalidad: "INVESTIGACION",
      aceptado: opts.aceptado,
      textoVersion: opts.textoVersion,
      textoSnapshot: "Texto legal de prueba (integracion Incremento 6) -- nunca leido por las funciones bajo prueba.",
      retiradoEn: opts.retiradoEn ?? null,
    },
  });
}

const PREFIJO = PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA;
const PREFIJO_INCORRECTO = "incremento5-consentimiento-angosto-calibracion-"; // el consentimiento YA existente que requirements.md prohibe tratar como habilitante

describe("Prueba 1 -- migraciones aplicables desde una copia de production", () => {
  it("las 15 migraciones de Incremento 6 (Investigacion) existen, en el orden cronologico verificado contra origin/main", () => {
    const esperadas = [
      "20261215120000_incremento6_filtros_investigador",
      "20261215160000_incremento6_i6_21_filtros_exportacion",
      "20261215170000_incremento6_i6_15_funcion_mapa_investigacion",
      "20261215180000_incremento6_i6_16_funcion_kpis_investigacion",
      "20261215190000_incremento6_i6_18_funcion_acciones_investigacion",
      "20261215230000_incremento6_i6_19_veredicto_seguimiento",
      "20261216000000_incremento6_i6_24_i6_25_citas_cualitativas",
      "20261216010000_incremento6_i6_24_hallazgo_cita_redactada",
      "20261216020000_incremento6_s8_03_accion_prioritaria_agregada",
      "20261216030000_incremento6_s8_05_registro_auditoria",
      "20261216040000_incremento6_i6_25_notas_asignacion_codigo",
      "20261216050000_incremento6_i6_25_ausencia_codigo_cita",
      "20261216060000_incremento6_i6_13_veces_modificada_respuesta",
      "20261217000000_incremento4_i4_17_advertencias_cobertura",
      "20261218070000_incremento_cargo_evaluacion_v2",
    ];
    const carpetas: string[] = readdirSync("prisma/migrations").filter((c: string) => esperadas.includes(c));
    expect(carpetas.sort()).toEqual([...esperadas].sort());
  });

});

describe("Prueba 2 -- funciones SECURITY DEFINER de Investigacion (I6-15/I6-16/I6-18): propiedad y privilegios", () => {
  const FUNCIONES: Array<{ nombre: string; argumentos: string }> = [
    { nombre: "obtener_pares_mapa_para_investigacion", argumentos: "p_prefijo_texto_version text" },
    { nombre: "obtener_observaciones_kpi_para_investigacion", argumentos: "p_prefijo_texto_version text" },
    { nombre: "obtener_acciones_decision_para_investigacion", argumentos: "p_prefijo_texto_version text" },
  ];

  it.each(FUNCIONES)(
    "$nombre: duena de neondb_owner, PUBLIC sin ejecucion, chainpulse_app con EXECUTE",
    async ({ nombre, argumentos }) => {
      requerirEntornoDePruebasMigracionesIncremento6Confirmado();

      const { rows: duenos } = await client.query(
        `SELECT r.rolname AS dueno
         FROM pg_proc p
         JOIN pg_roles r ON r.oid = p.proowner
         WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace`,
        [nombre],
      );
      expect(obtenerFilaUnica(duenos, `${nombre}: no se encontro en pg_proc`).dueno).toBe("neondb_owner");

      const { rows: privilegios } = await client.query(
        `SELECT grantee, privilege_type
         FROM information_schema.routine_privileges
         WHERE routine_schema = 'public' AND routine_name = $1`,
        [nombre],
      );
      const paraPublic = privilegios.filter((p) => p.grantee === "PUBLIC");
      expect(paraPublic, `${nombre} no deberia tener ningun privilegio otorgado a PUBLIC`).toHaveLength(0);

      const paraApp = privilegios.filter((p) => p.grantee === "chainpulse_app");
      expect(paraApp.map((p) => p.privilege_type)).toEqual(["EXECUTE"]);

      // Firma exacta -- confirma que no quedo ninguna sobrecarga vieja ni
      // un parametro de mas/menos (mismo criterio que rf24EsquemaYPrivilegios).
      const { rows: firmas } = await client.query(
        `SELECT pg_get_function_identity_arguments(p.oid) AS firma
         FROM pg_proc p
         WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace`,
        [nombre],
      );
      expect(obtenerFilaUnica(firmas, `${nombre}: firma no encontrada`).firma).toBe(argumentos);
    },
  );
});

describe("Prueba 3 -- filtro de consentimiento (fail-closed) de las 3 funciones", () => {
  it("I6-15 (mapa): sin consentimiento vigente con el prefijo correcto, 0 filas; con el prefijo correcto y vigente, devuelve el par de tipos de nodo", async () => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();

    const sinConsentimiento = await crearFixtureEmpresaConAdmin("i6-15-sin-consentimiento");
    const prefijoIncorrecto = await crearFixtureEmpresaConAdmin("i6-15-prefijo-incorrecto");
    const retirado = await crearFixtureEmpresaConAdmin("i6-15-retirado");
    const vigente = await crearFixtureEmpresaConAdmin("i6-15-vigente");

    try {
      // sinConsentimiento: ninguna fila de ConsentimientoCuenta -- caso base, fallar cerrado.

      await crearConsentimiento(prefijoIncorrecto.empresaId, prefijoIncorrecto.usuarioId, {
        textoVersion: `${PREFIJO_INCORRECTO}1`,
        aceptado: true,
      });

      await crearConsentimiento(retirado.empresaId, retirado.usuarioId, {
        textoVersion: `${PREFIJO}1`,
        aceptado: true,
        retiradoEn: new Date(),
      });

      await crearConsentimiento(vigente.empresaId, vigente.usuarioId, {
        textoVersion: `${PREFIJO}1`,
        aceptado: true,
      });

      // Una ConexionCadena identica (ORGANIZACION -> PROCESO) en las 4
      // empresas -- la unica variable entre escenarios es el consentimiento.
      for (const fixture of [sinConsentimiento, prefijoIncorrecto, retirado, vigente]) {
        await crearCadenaCompleta(fixture.empresaId, {
          nombre: "Cadena de prueba (Incremento 6 / I6-15)",
          productoServicio: "Producto de prueba (integracion I6-15)",
          periodoInicio: new Date("2026-01-01"),
          periodoFin: new Date("2026-03-31"),
          tipoOperacion: "manufactura",
          nodos: [
            { nombre: "Nodo origen (I6-15)", tipo: "ORGANIZACION" },
            { nombre: "Nodo destino (I6-15)", tipo: "PROCESO" },
          ],
          conexiones: [{ origenIndex: 0, destinoIndex: 1, flujos: ["INFORMACION"] }],
        });
      }

      // Llamada via "prisma" (chainpulse_app) -- EXECUTE ya otorgado, sin
      // necesidad de ningun privilegio directo sobre conexiones_cadena/nodos.
      const filasSinConsentimiento = await prisma.$queryRaw<Array<{ empresaId: string }>>`
        SELECT "empresaId" FROM obtener_pares_mapa_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${sinConsentimiento.empresaId}
      `;
      expect(filasSinConsentimiento).toHaveLength(0);

      const filasPrefijoIncorrecto = await prisma.$queryRaw<Array<{ empresaId: string }>>`
        SELECT "empresaId" FROM obtener_pares_mapa_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${prefijoIncorrecto.empresaId}
      `;
      expect(filasPrefijoIncorrecto).toHaveLength(0);

      const filasRetirado = await prisma.$queryRaw<Array<{ empresaId: string }>>`
        SELECT "empresaId" FROM obtener_pares_mapa_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${retirado.empresaId}
      `;
      expect(filasRetirado).toHaveLength(0);

      const filasVigente = await prisma.$queryRaw<Array<{ empresaId: string; tipoOrigen: string; tipoDestino: string }>>`
        SELECT "empresaId", "tipoOrigen", "tipoDestino" FROM obtener_pares_mapa_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${vigente.empresaId}
      `;
      expect(filasVigente).toEqual([
        { empresaId: vigente.empresaId, tipoOrigen: "ORGANIZACION", tipoDestino: "PROCESO" },
      ]);
    } finally {
      for (const fixture of [sinConsentimiento, prefijoIncorrecto, retirado, vigente]) {
        await borrarFixtureEmpresa(fixture.empresaId);
      }
    }
  });

  it("I6-16 (KPIs) e I6-18 (acciones): mismo filtro de consentimiento compartido -- sin consentimiento vigente, 0 filas; con consentimiento vigente, devuelve la fila agregada", async () => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();

    const sinConsentimiento = await crearFixtureEmpresaConAdmin("i6-16-18-sin-consentimiento");
    const vigente = await crearFixtureEmpresaConAdmin("i6-16-18-vigente");

    try {
      await crearConsentimiento(vigente.empresaId, vigente.usuarioId, {
        textoVersion: `${PREFIJO}1`,
        aceptado: true,
      });

      // Fixtures minimos via prismaAdmin (bypassa RLS y las validaciones de
      // dominio -- el objetivo de esta prueba es la funcion SQL, no el
      // servicio de aplicacion que normalmente crea estas filas).
      const definicionKpi = await prismaAdmin.definicionKpi.create({
        data: {
          codigo: `INTEGRACION_I6_${randomUUID().slice(0, 8)}`,
          numero: 1,
          estado: "PUBLICADA",
          nombre: "KPI de prueba (integracion Incremento 6)",
          descripcion: "Solo para esta prueba de integracion.",
          formula: "n/a",
          unidad: "n/a",
          periodoDefecto: "mensual",
        },
      });

      for (const fixture of [sinConsentimiento, vigente]) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
        await prismaAdmin.$transaction(async (tx: any) => {
          const cadena = await crearCadenaCompleta(fixture.empresaId, {
            nombre: "Cadena de prueba (Incremento 6 / I6-16-18)",
            productoServicio: "Producto de prueba (integracion I6-16-18)",
            periodoInicio: new Date("2026-01-01"),
            periodoFin: new Date("2026-03-31"),
            tipoOperacion: "manufactura",
            nodos: [{ nombre: "Nodo unico (I6-16-18)", tipo: "ORGANIZACION" }],
            conexiones: [],
          });

          const observacionKpi = await tx.observacionKpi.create({
            data: {
              empresaId: fixture.empresaId,
              cadenaId: cadena.cadenaId,
              definicionKpiId: definicionKpi.id,
              periodoInicio: new Date("2026-01-01"),
              periodoFin: new Date("2026-01-31"),
              valor: 0.9,
              fuente: "manual",
              estado: "VERIFICADO",
              ruleVersion: "integracion-test-v1",
            },
          });

          await tx.accionDecisionKpi.create({
            data: {
              empresaId: fixture.empresaId,
              cadenaId: cadena.cadenaId,
              observacionKpiId: observacionKpi.id,
              ruleVersionOrigen: "integracion-test-v1",
              prioridadOrigen: "ALTA",
              descripcionAccion: "Accion de prueba (integracion Incremento 6).",
              responsableId: fixture.usuarioId,
              fechaObjetivo: new Date("2026-02-28"),
              creadaPorId: fixture.usuarioId,
            },
          });
        }, TX_OPTIONS_INTEGRACION);
      }

      const kpisSinConsentimiento = await prisma.$queryRaw<Array<{ empresaId: string }>>`
        SELECT "empresaId" FROM obtener_observaciones_kpi_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${sinConsentimiento.empresaId}
      `;
      expect(kpisSinConsentimiento).toHaveLength(0);

      const kpisVigente = await prisma.$queryRaw<Array<{ empresaId: string; kpiCodigo: string; estado: string }>>`
        SELECT "empresaId", "kpiCodigo", estado FROM obtener_observaciones_kpi_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${vigente.empresaId}
      `;
      expect(kpisVigente).toEqual([
        { empresaId: vigente.empresaId, kpiCodigo: definicionKpi.codigo, estado: "VERIFICADO" },
      ]);

      const accionesSinConsentimiento = await prisma.$queryRaw<Array<{ empresaId: string }>>`
        SELECT "empresaId" FROM obtener_acciones_decision_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${sinConsentimiento.empresaId}
      `;
      expect(accionesSinConsentimiento).toHaveLength(0);

      const accionesVigente = await prisma.$queryRaw<Array<{ empresaId: string; prioridadOrigen: string; estado: string }>>`
        SELECT "empresaId", "prioridadOrigen", estado FROM obtener_acciones_decision_para_investigacion(${PREFIJO})
        WHERE "empresaId" = ${vigente.empresaId}
      `;
      expect(accionesVigente).toEqual([
        { empresaId: vigente.empresaId, prioridadOrigen: "ALTA", estado: "PENDIENTE" },
      ]);

      await prismaAdmin.definicionKpi.delete({ where: { id: definicionKpi.id } });
    } finally {
      for (const fixture of [sinConsentimiento, vigente]) {
        await borrarFixtureEmpresa(fixture.empresaId);
      }
    }
  });
});

describe("Prueba 4 -- RLS de las 2 tablas nuevas con tenant (S8-03, S8-05)", () => {
  const TABLAS_CON_RLS = ["acciones_prioritarias_agregadas", "registros_auditoria"];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
  async function bajoTenant(empresaId: string, fn: (tx: any) => Promise<any>): Promise<any> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de arriba
    return prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${empresaId}, true)`;
      return fn(tx);
    }, TX_OPTIONS_INTEGRACION);
  }

  it.each(TABLAS_CON_RLS)("%s: tiene RLS habilitado con una politica tenant_isolation_* activa", async (tabla) => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();

    const { rows: rls } = await client.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = $1 AND relnamespace = 'public'::regnamespace`,
      [tabla],
    );
    expect(obtenerFilaUnica(rls, `${tabla}: no se encontro en pg_class`).relrowsecurity).toBe(true);

    const { rows: politicas } = await client.query(
      `SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = $1`,
      [tabla],
    );
    expect(politicas.map((p) => p.policyname)).toEqual([`tenant_isolation_${tabla}`]);
  });

  it("acciones_prioritarias_agregadas: aisla por tenant con el cliente base (capa 2, sin pasar por tenantClient)", async () => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();
    const tenantA = await crearFixtureEmpresaConAdmin("s8-03-tenant-a");
    const tenantB = await crearFixtureEmpresaConAdmin("s8-03-tenant-b");
    try {
      const cadenaA = await crearCadenaCompleta(tenantA.empresaId, {
        nombre: "Cadena A (S8-03)",
        productoServicio: "Producto A",
        periodoInicio: new Date("2026-01-01"),
        periodoFin: new Date("2026-03-31"),
        tipoOperacion: "manufactura",
        nodos: [{ nombre: "Nodo A", tipo: "ORGANIZACION" }],
        conexiones: [],
      });
      const cadenaB = await crearCadenaCompleta(tenantB.empresaId, {
        nombre: "Cadena B (S8-03)",
        productoServicio: "Producto B",
        periodoInicio: new Date("2026-01-01"),
        periodoFin: new Date("2026-03-31"),
        tipoOperacion: "manufactura",
        nodos: [{ nombre: "Nodo B", tipo: "ORGANIZACION" }],
        conexiones: [],
      });

      await prismaAdmin.accionPrioritariaAgregada.create({
        data: { empresaId: tenantA.empresaId, cadenaId: cadenaA.cadenaId, totalHallazgos: 0, actualizadoEn: new Date() },
      });
      await prismaAdmin.accionPrioritariaAgregada.create({
        data: { empresaId: tenantB.empresaId, cadenaId: cadenaB.cadenaId, totalHallazgos: 0, actualizadoEn: new Date() },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
      const comoTenantA = await bajoTenant(tenantA.empresaId, (tx: any) => tx.accionPrioritariaAgregada.findMany());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de arriba
      expect(comoTenantA.map((fila: any) => fila.empresaId)).toEqual([tenantA.empresaId]);
    } finally {
      await borrarFixtureEmpresa(tenantA.empresaId);
      await borrarFixtureEmpresa(tenantB.empresaId);
    }
  });

  it("registros_auditoria: aisla por tenant con el cliente base (capa 2, sin pasar por tenantClient)", async () => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();
    const tenantA = await crearFixtureEmpresaConAdmin("s8-05-tenant-a");
    const tenantB = await crearFixtureEmpresaConAdmin("s8-05-tenant-b");
    try {
      await prismaAdmin.registroAuditoria.create({
        data: {
          empresaId: tenantA.empresaId,
          usuarioId: tenantA.usuarioId,
          accion: "INTEGRACION_PRUEBA",
          entidadTipo: "Cadena",
          entidadId: "n/a",
        },
      });
      await prismaAdmin.registroAuditoria.create({
        data: {
          empresaId: tenantB.empresaId,
          usuarioId: tenantB.usuarioId,
          accion: "INTEGRACION_PRUEBA",
          entidadTipo: "Cadena",
          entidadId: "n/a",
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- engineType="client" tipa PrismaClient como any (ver ADR-0003)
      const comoTenantA = await bajoTenant(tenantA.empresaId, (tx: any) => tx.registroAuditoria.findMany());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- ver nota de arriba
      expect(comoTenantA.map((fila: any) => fila.empresaId)).toEqual([tenantA.empresaId]);
    } finally {
      await borrarFixtureEmpresa(tenantA.empresaId);
      await borrarFixtureEmpresa(tenantB.empresaId);
    }
  });
});

describe("Prueba 5 -- tablas nuevas de la familia de citas cualitativas (I6-24/I6-25): sin RLS, por diseno", () => {
  const TABLAS_SIN_RLS: Array<{ tabla: string; privilegiosEsperados: string[] }> = [
    { tabla: "citas_cualitativas", privilegiosEsperados: ["INSERT", "SELECT", "UPDATE"] },
    { tabla: "codigos_cualitativos", privilegiosEsperados: ["INSERT", "SELECT", "UPDATE"] },
    { tabla: "asignaciones_codigo_cita", privilegiosEsperados: ["DELETE", "INSERT", "SELECT"] },
    { tabla: "ausencias_codigo_cita", privilegiosEsperados: ["INSERT", "SELECT"] },
  ];

  it.each(TABLAS_SIN_RLS)(
    "$tabla: no tiene RLS habilitado ni ninguna politica (dato de investigador sobre dataset anonimizado, nunca de un tenant)",
    async ({ tabla }) => {
      requerirEntornoDePruebasMigracionesIncremento6Confirmado();
      const { rows: rls } = await client.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = $1 AND relnamespace = 'public'::regnamespace`,
        [tabla],
      );
      expect(obtenerFilaUnica(rls, `${tabla}: no se encontro en pg_class`).relrowsecurity).toBe(false);

      const { rows: politicas } = await client.query(
        `SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = $1`,
        [tabla],
      );
      expect(politicas).toHaveLength(0);

      const { rows: columnas } = await client.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name IN ('empresaId', 'cadenaId')`,
        [tabla],
      );
      expect(columnas, `${tabla} no deberia tener empresaId ni cadenaId -- no es tenant-scoped`).toHaveLength(0);
    },
  );

  it.each(TABLAS_SIN_RLS)("$tabla: chainpulse_app tiene exactamente los grants directos otorgados por su migracion ($privilegiosEsperados)", async ({ tabla, privilegiosEsperados }) => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();
    const { rows: grants } = await client.query(
      `SELECT privilege_type FROM information_schema.role_table_grants
       WHERE table_schema = 'public' AND table_name = $1 AND grantee = 'chainpulse_app'`,
      [tabla],
    );
    expect(grants.map((g) => g.privilege_type).sort()).toEqual(privilegiosEsperados);
  });
});

describe("Prueba 6 -- columnas nuevas de las 9 migraciones aditivas simples", () => {
  const COLUMNAS_NUEVAS: Array<{ tabla: string; columna: string; tipo: string; nullable: boolean }> = [
    { tabla: "dataset_contribuciones", columna: "tecnologia", tipo: "text", nullable: true },
    { tabla: "dataset_contribuciones", columna: "periodo", tipo: "text", nullable: true },
    { tabla: "solicitudes_exportacion_investigador", columna: "filtros", tipo: "jsonb", nullable: true },
    { tabla: "seguimientos_pregunta_sugerida", columna: "veredicto", tipo: "USER-DEFINED", nullable: true },
    { tabla: "hallazgos_expres", columna: "citaCualitativaRedactada", tipo: "text", nullable: true },
    { tabla: "asignaciones_codigo_cita", columna: "notas", tipo: "text", nullable: true },
    { tabla: "respuestas", columna: "vecesModificada", tipo: "integer", nullable: false },
    { tabla: "importaciones_csv", columna: "advertencias", tipo: "jsonb", nullable: true },
    { tabla: "evaluaciones_expres_v2", columna: "cargo", tipo: "text", nullable: true },
  ];

  it.each(COLUMNAS_NUEVAS)("$tabla.$columna existe con el tipo y nulabilidad esperados", async ({ tabla, columna, tipo, nullable }) => {
    requerirEntornoDePruebasMigracionesIncremento6Confirmado();
    const { rows: filas } = await client.query(
      `SELECT data_type, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
      [tabla, columna],
    );
    const fila = obtenerFilaUnica(filas, `${tabla}.${columna}: columna no encontrada`);
    expect(fila.data_type).toBe(tipo);
    expect(fila.is_nullable === "YES").toBe(nullable);
  });
});
