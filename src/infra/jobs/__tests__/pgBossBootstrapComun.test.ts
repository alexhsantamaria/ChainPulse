// Pruebas -- logica compartida de bootstrap/reconstruccion de pg-boss
// (PR-A, bloqueo 1 de la aceptacion operativa del Investigador,
// 2026-12-11). Todo con clientes/instancias FALSOS -- ninguna de estas
// pruebas abre una conexion real a Postgres (eso vive en el PASO
// empirico separado de este PR, contra Postgres local desechable, no en
// esta suite de vitest).
import { describe, expect, it, vi } from "vitest";

// pgBossBootstrapComun.ts importa las 5 constantes de nombre de cola
// directamente desde sus archivos reales (fuente unica de verdad, para
// que nunca se desincronicen de las colas que de verdad usa la
// aplicacion) -- pero esos archivos reales importan, transitivamente,
// src/infra/prisma/client.ts, que construye PrismaClient en el momento
// de importar el modulo. En este entorno (binaries.prisma.sh bloqueado
// por el proxy -- mismo hallazgo ya documentado en la auditoria del
// 2026-12-11, "Prisma-stub") el cliente generado lanza "did not
// initialize yet" apenas se importa. Mismo patron que ya usa el resto
// del proyecto para aislar un wrapper de pg-boss de su propia
// orquestacion (construccionDatasetJob.test.ts mockea
// "../construccionDataset"): se mockea cada uno de los 5 modulos para
// exponer SOLO la constante, sin arrastrar a Prisma -- esto prueba la
// logica real de pgBossBootstrapComun.ts contra los nombres de cola
// reales, sin necesitar ninguna base de datos.
vi.mock("../purgaHuellaOrigenJob", () => ({ COLA_PURGA_HUELLA_ORIGEN: "purgar-huellas-origen" }));
vi.mock("../../kpis/cobertura/job", () => ({ COLA_IMPORTACION_CSV: "procesar-importacion-csv" }));
vi.mock("../../investigacion/construccionDatasetJob", () => ({
  COLA_CONSTRUCCION_DATASET: "construir-dataset-version",
}));
vi.mock("../../investigacion/exportacionDatasetJob", () => ({
  COLA_GENERACION_EXPORTACION: "generar-exportacion-investigacion",
}));
vi.mock("../recomputoAccionPrioritariaJob", () => ({
  COLA_RECOMPUTO_ACCION_PRIORITARIA: "recomputar-accion-prioritaria",
}));

import {
  COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE,
  TODAS_LAS_COLAS_ESPERADAS,
  clasificarEstadoInstalacionPgBoss,
  corregirPolicyExclusivaRetroactiva,
  crearColasEsperadas,
  diagnosticarInstalacionPgBoss,
  extraerHostDeConnectionString,
  otorgarGrantsChainpulseApp,
  verificarAutorizacionReconstruccion,
  verificarReconstruccionPgBoss,
  type ClientePgConQuery,
} from "../pgBossBootstrapComun";

describe("clasificarEstadoInstalacionPgBoss", () => {
  it("null -> no_instalado", () => {
    expect(clasificarEstadoInstalacionPgBoss(null)).toBe("no_instalado");
  });
  it("0 -> version_vacia (el estado inconsistente de una rama Neon schema-only)", () => {
    expect(clasificarEstadoInstalacionPgBoss(0)).toBe("version_vacia");
  });
  it(">=1 -> instalado_ok", () => {
    expect(clasificarEstadoInstalacionPgBoss(1)).toBe("instalado_ok");
    expect(clasificarEstadoInstalacionPgBoss(42)).toBe("instalado_ok");
  });
});

function clienteFalso(respuestas: Array<{ rows: unknown[] }>): ClientePgConQuery {
  const query = vi.fn();
  for (const respuesta of respuestas) {
    query.mockResolvedValueOnce(respuesta);
  }
  return { query };
}

describe("diagnosticarInstalacionPgBoss", () => {
  it("devuelve no_instalado si to_regclass no encuentra la tabla version", async () => {
    const cliente = clienteFalso([{ rows: [{ existe: null }] }]);
    await expect(diagnosticarInstalacionPgBoss(cliente)).resolves.toBe("no_instalado");
    expect((cliente.query as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("devuelve version_vacia si la tabla existe pero count(*) es 0 -- nunca llama a boss.start()", async () => {
    const cliente = clienteFalso([{ rows: [{ existe: "pgboss.version" }] }, { rows: [{ total: 0 }] }]);
    await expect(diagnosticarInstalacionPgBoss(cliente)).resolves.toBe("version_vacia");
    expect((cliente.query as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
  });

  it("devuelve instalado_ok si la tabla existe y tiene al menos 1 fila", async () => {
    const cliente = clienteFalso([{ rows: [{ existe: "pgboss.version" }] }, { rows: [{ total: 1 }] }]);
    await expect(diagnosticarInstalacionPgBoss(cliente)).resolves.toBe("instalado_ok");
  });

  it("usa el schema indicado, no uno fijo", async () => {
    const cliente = clienteFalso([{ rows: [{ existe: null }] }]);
    await diagnosticarInstalacionPgBoss(cliente, "otro_schema");
    const query = cliente.query as ReturnType<typeof vi.fn>;
    expect(query.mock.calls[0]?.[1]).toEqual(['"otro_schema".version']);
  });
});

describe("crearColasEsperadas", () => {
  it("crea las 5 colas, con policy=exclusive solo en las 4 que usan singletonKey", async () => {
    const createQueue = vi.fn().mockResolvedValue(undefined);
    await crearColasEsperadas({ createQueue });

    expect(createQueue).toHaveBeenCalledTimes(5);
    expect(createQueue).toHaveBeenNthCalledWith(1, "purgar-huellas-origen");
    for (const [indice, cola] of COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE.entries()) {
      expect(createQueue).toHaveBeenNthCalledWith(indice + 2, cola, { policy: "exclusive" });
    }
  });

  it("TODAS_LAS_COLAS_ESPERADAS son exactamente las 5 colas reales del proyecto", () => {
    expect(TODAS_LAS_COLAS_ESPERADAS).toEqual([
      "purgar-huellas-origen",
      "procesar-importacion-csv",
      "construir-dataset-version",
      "generar-exportacion-investigacion",
      "recomputar-accion-prioritaria",
    ]);
  });
});

describe("corregirPolicyExclusivaRetroactiva", () => {
  it("corre un UPDATE sobre las 3 colas con singletonKey, nunca sobre la de purga", async () => {
    const cliente = clienteFalso([{ rows: [] }]);
    await corregirPolicyExclusivaRetroactiva(cliente);
    const query = cliente.query as ReturnType<typeof vi.fn>;
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toMatch(/UPDATE "pgboss".queue SET policy = 'exclusive'/);
    expect(params).toEqual([[...COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE]]);
  });
});

describe("otorgarGrantsChainpulseApp", () => {
  it("ejecuta las 4 sentencias de GRANT/ALTER DEFAULT PRIVILEGES para chainpulse_app", async () => {
    const cliente = clienteFalso([{ rows: [] }, { rows: [] }, { rows: [] }, { rows: [] }]);
    await otorgarGrantsChainpulseApp(cliente);
    const query = cliente.query as ReturnType<typeof vi.fn>;
    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[0]?.[0]).toMatch(/GRANT USAGE ON SCHEMA/);
    expect(query.mock.calls[1]?.[0]).toMatch(/GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES/);
    expect(query.mock.calls[2]?.[0]).toMatch(/GRANT USAGE, SELECT ON ALL SEQUENCES/);
    expect(query.mock.calls[3]?.[0]).toMatch(/ALTER DEFAULT PRIVILEGES/);
  });
});

describe("extraerHostDeConnectionString", () => {
  it("extrae solo el hostname, sin credenciales", () => {
    expect(extraerHostDeConnectionString("postgres://usuario:secreto@ep-algo-123.us-east-2.aws.neon.tech/db")).toBe(
      "ep-algo-123.us-east-2.aws.neon.tech",
    );
  });
});

describe("verificarAutorizacionReconstruccion", () => {
  const hostReal = "ep-rama-desechable-123.us-east-2.aws.neon.tech";

  it("rechaza si falta la intencion", () => {
    const resultado = verificarAutorizacionReconstruccion({
      intencion: undefined,
      hostConfirmado: hostReal,
      hostReal,
    });
    expect(resultado.autorizado).toBe(false);
    expect(resultado.razon).toMatch(/RECONSTRUIR_PGBOSS_INTENCION/);
  });

  it("rechaza si falta el host confirmado", () => {
    const resultado = verificarAutorizacionReconstruccion({ intencion: "1", hostConfirmado: undefined, hostReal });
    expect(resultado.autorizado).toBe(false);
    expect(resultado.razon).toMatch(/RECONSTRUIR_PGBOSS_EN/);
  });

  it("rechaza un SUBSTRING del host -- exige coincidencia EXACTA, no parcial", () => {
    const resultado = verificarAutorizacionReconstruccion({
      intencion: "1",
      hostConfirmado: "ep-rama-desechable-123", // substring del host real, nunca debe bastar
      hostReal,
    });
    expect(resultado.autorizado).toBe(false);
    expect(resultado.razon).toMatch(/no coincide EXACTAMENTE/);
  });

  it("rechaza un host con mayusculas/minusculas distintas -- comparacion de cadena exacta, no case-insensitive", () => {
    const resultado = verificarAutorizacionReconstruccion({
      intencion: "1",
      hostConfirmado: hostReal.toUpperCase(),
      hostReal,
    });
    expect(resultado.autorizado).toBe(false);
  });

  it("autoriza unicamente cuando intencion=1 Y el host coincide exactamente", () => {
    const resultado = verificarAutorizacionReconstruccion({ intencion: "1", hostConfirmado: hostReal, hostReal });
    expect(resultado.autorizado).toBe(true);
    expect(resultado.razon).toBeUndefined();
  });
});

describe("verificarReconstruccionPgBoss", () => {
  const colas = [...TODAS_LAS_COLAS_ESPERADAS];
  const policies = COLAS_CON_SINGLETON_KEY_POLICY_EXCLUSIVE.map((name) => ({ name, policy: "exclusive" }));

  function clienteSano(): ClientePgConQuery {
    const query = vi.fn();
    query
      .mockResolvedValueOnce({ rows: [{ total: 1 }] }) // version
      .mockResolvedValueOnce({ rows: colas.map((name) => ({ name })) }) // colas
      .mockResolvedValueOnce({ rows: policies }) // policies
      .mockResolvedValueOnce({ rows: [{ total: 1 }] }); // grants
    return { query };
  }

  it("reporta ok=true cuando las 5 verificaciones pasan", async () => {
    const stop = vi.fn().mockResolvedValue(undefined);
    const start = vi.fn().mockResolvedValue(undefined);
    const resultado = await verificarReconstruccionPgBoss(clienteSano(), () => ({ start, stop }));
    expect(resultado).toEqual({ ok: true, fallos: [] });
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("acumula TODOS los fallos en vez de cortar en el primero", async () => {
    const query = vi.fn();
    query
      .mockResolvedValueOnce({ rows: [{ total: 0 }] }) // version vacia -- fallo 1
      .mockResolvedValueOnce({ rows: [{ name: "purgar-huellas-origen" }] }) // faltan 3 colas -- fallo 2,3,4
      .mockResolvedValueOnce({ rows: [{ name: "procesar-importacion-csv", policy: "standard" }] }) // policy mala -- fallos adicionales
      .mockResolvedValueOnce({ rows: [{ total: 0 }] }); // sin grants -- fallo
    const start = vi.fn().mockRejectedValue(new Error("pg-boss database requires migrations"));
    const stop = vi.fn();

    const resultado = await verificarReconstruccionPgBoss({ query }, () => ({ start, stop }));

    expect(resultado.ok).toBe(false);
    expect(resultado.fallos.some((f) => f.includes("version"))).toBe(true);
    expect(resultado.fallos.some((f) => f.includes("construir-dataset-version"))).toBe(true);
    expect(resultado.fallos.some((f) => f.includes("generar-exportacion-investigacion"))).toBe(true);
    expect(resultado.fallos.some((f) => f.includes("procesar-importacion-csv"))).toBe(true);
    expect(resultado.fallos.some((f) => f.includes("chainpulse_app"))).toBe(true);
    expect(resultado.fallos.some((f) => f.includes("requires migrations"))).toBe(true);
  });

  it("no reporta exito solo porque ninguna consulta lanzo -- si el runtime arranca mal, ok=false", async () => {
    const start = vi.fn().mockRejectedValue(new Error("boom"));
    const stop = vi.fn();
    const resultado = await verificarReconstruccionPgBoss(clienteSano(), () => ({ start, stop }));
    expect(resultado.ok).toBe(false);
    expect(resultado.fallos).toHaveLength(1);
    expect(resultado.fallos[0]).toMatch(/boom/);
  });
});
