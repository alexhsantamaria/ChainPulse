// Pruebas focalizadas (mocks livianos de clientes, nunca una base real) --
// ver cabecera de scripts/investigacion/dataset-sintetico-aceptacion.ts
// para el diseno completo (seis rondas de correccion). Esta es la SEXTA
// reescritura de este archivo. La CUARTA ronda (Alex, 2026-12-07) alineo
// las pruebas 1:1 con: Bloqueo 1 (verificacion explicita de candidatos
// restantes antes de borrar fuente+estado -- evaluarLimpiezaCompleta) y
// Bloqueo 2 (preparar falla cerrado con prepararDatasetVersionIdempotente()
// en vez de autocrear/sobrescribir silenciosamente). La QUINTA ronda
// (mismo dia) agrego el describe de evaluarLimpiezaSinSnapshot() -- "sin
// snapshot" NO implica "BORRADOR vacio" (bloqueo unico de esa ronda). La
// SEXTA ronda (mismo dia) agrega pruebas de interleaving que combinan ese
// chequeo externo con la reverificacion atomica de
// retirarDatasetVersionBorradorVacio() (retiroDataset.ts) -- el chequeo
// externo por si solo deja un TOCTOU real (ver cabecera del script).
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CANTIDAD_ORGANIZACIONES_DEFAULT,
  construirAlmacenEstadoArchivo,
  construirEspecificacionesFixture,
  construirFiltroBorradoFixture,
  decidirReutilizarDatasetVersion,
  ejecutarBarridoAcotadoHastaAgotar,
  evaluarAislamientoFuentes,
  evaluarLimpiezaCompleta,
  evaluarLimpiezaSinSnapshot,
  evaluarSeguridadRetiro,
  HUELLA_ORIGEN_FIXTURE,
  prepararDatasetVersionIdempotente,
  procesarConAislamiento,
  retirarConVerificacion,
  validarCantidadOrganizaciones,
  type EstadoAceptacion,
  type LecturaEstadoAceptacion,
} from "../dataset-sintetico-aceptacion";
import { retirarDatasetVersionBorradorVacio } from "../../../src/infra/investigacion/retiroDataset";

const DESTINO_A = "localhost:5432/chainpulse_prueba?schema=public";
const DESTINO_B = "localhost:5432/chainpulse_prueba_otra?schema=public";

function estadoValido(parcial: Partial<EstadoAceptacion> = {}): EstadoAceptacion {
  return {
    huellaOrigen: HUELLA_ORIGEN_FIXTURE,
    destino: DESTINO_A,
    datasetVersionId: "dsv-fixture-1",
    datasetVersionNumero: 1,
    actualizadoEn: "2026-12-07T00:00:00.000Z",
    ...parcial,
  };
}

describe("validarCantidadOrganizaciones", () => {
  it("acepta la cantidad default", () => {
    expect(validarCantidadOrganizaciones(CANTIDAD_ORGANIZACIONES_DEFAULT)).toEqual({ ok: true });
  });

  it("rechaza una cantidad no entera o no positiva", () => {
    expect(validarCantidadOrganizaciones(0)).toEqual({ ok: false, motivo: "CANTIDAD_NO_ENTERA_POSITIVA" });
    expect(validarCantidadOrganizaciones(-5)).toEqual({ ok: false, motivo: "CANTIDAD_NO_ENTERA_POSITIVA" });
    expect(validarCantidadOrganizaciones(3.5)).toEqual({ ok: false, motivo: "CANTIDAD_NO_ENTERA_POSITIVA" });
  });

  it("rechaza una cantidad por debajo del umbral real de k-anonimato", () => {
    expect(validarCantidadOrganizaciones(19)).toEqual({ ok: false, motivo: "CANTIDAD_BAJO_UMBRAL_K_ANONIMATO" });
  });

  it("acepta exactamente el umbral", () => {
    expect(validarCantidadOrganizaciones(20)).toEqual({ ok: true });
  });
});

describe("construirEspecificacionesFixture", () => {
  it("construye la cantidad exacta solicitada, todas con la misma huellaOrigen y especificacion fija", () => {
    const ahora = new Date("2026-12-07T12:00:00.000Z");
    const especificaciones = construirEspecificacionesFixture(5, ahora);
    expect(especificaciones).toHaveLength(5);
    for (const espec of especificaciones) {
      expect(espec.evaluacion.huellaOrigen).toBe(HUELLA_ORIGEN_FIXTURE);
      expect(espec.hallazgo.dimension).toBe("ALINEACION");
      expect(espec.consentimiento.finalidad).toBe("INVESTIGACION");
    }
    expect(new Set(especificaciones.map((e) => e.indice)).size).toBe(5);
  });

  it("nunca incluye un campo empresaId o PII reconocible", () => {
    const especificaciones = construirEspecificacionesFixture(1, new Date());
    const serializado = JSON.stringify(especificaciones);
    expect(serializado).not.toContain("empresaId");
  });
});

describe("construirFiltroBorradoFixture", () => {
  it("es una igualdad exacta contra HUELLA_ORIGEN_FIXTURE", () => {
    expect(construirFiltroBorradoFixture()).toEqual({ huellaOrigen: HUELLA_ORIGEN_FIXTURE });
  });
});

describe("evaluarAislamientoFuentes / procesarConAislamiento", () => {
  it("ok cuando no hay fuentes ajenas", () => {
    expect(evaluarAislamientoFuentes(0)).toEqual({ ok: true });
  });

  it("falla cuando existe al menos una fuente ajena", () => {
    expect(evaluarAislamientoFuentes(3)).toEqual({ ok: false, motivo: "FUENTES_AJENAS_ELEGIBLES_PRESENTES" });
  });

  it("procesarConAislamiento invoca el procesamiento solo si el aislamiento es seguro", async () => {
    let invocado = false;
    const resultado = await procesarConAislamiento(
      () => Promise.resolve(0),
      async () => {
        invocado = true;
        return { publicado: true };
      },
    );
    expect(invocado).toBe(true);
    expect(resultado).toEqual({ ok: true, resultado: { publicado: true } });
  });

  it("procesarConAislamiento NUNCA invoca el procesamiento si hay fuentes ajenas", async () => {
    let invocado = false;
    const resultado = await procesarConAislamiento(
      () => Promise.resolve(2),
      async () => {
        invocado = true;
        return { publicado: true };
      },
    );
    expect(invocado).toBe(false);
    expect(resultado).toEqual({ ok: false, motivo: "FUENTES_AJENAS_ELEGIBLES_PRESENTES", conteoFuentesAjenas: 2 });
  });
});

// ============================================================
// Bloqueo 2 (tercera ronda): archivo de estado atado al destino --
// lectura discriminada (ausente/corrupto/valido), escritura atomica,
// fallo cerrado ante archivo corrupto/destino distinto/perdida.
// ============================================================
describe("construirAlmacenEstadoArchivo (Bloqueo 2, correccion 2026-12-07)", () => {
  let dir: string;

  function nuevoDir(): string {
    const d = mkdtempSync(join(tmpdir(), "dataset-sintetico-aceptacion-estado-"));
    return d;
  }

  it("leer() de un archivo que no existe devuelve {tipo:'ausente'}", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    const lectura: LecturaEstadoAceptacion = almacen.leer();
    expect(lectura).toEqual({ tipo: "ausente" });
    rmSync(dir, { recursive: true, force: true });
  });

  it("escribir() luego leer() devuelve exactamente el mismo estado (round-trip)", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    const estado = estadoValido();
    almacen.escribir(estado);
    expect(almacen.leer()).toEqual({ tipo: "valido", estado });
    rmSync(dir, { recursive: true, force: true });
  });

  it("escribir() es atomica: no deja un archivo .tmp-* residual tras una escritura exitosa", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    almacen.escribir(estadoValido());
    const residuales = readdirSync(dir).filter((n: string) => n.includes(".tmp-"));
    expect(residuales).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  it("leer() de un archivo con JSON invalido devuelve {tipo:'corrupto'}, NUNCA 'ausente'", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    writeFileSync(ruta, "{ esto no es json valido ", "utf8");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    expect(almacen.leer()).toEqual({ tipo: "corrupto" });
    rmSync(dir, { recursive: true, force: true });
  });

  it("leer() de un archivo con JSON valido pero de forma inesperada (otra version/esquema) devuelve {tipo:'corrupto'}", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    writeFileSync(ruta, JSON.stringify({ huellaOrigen: "x", datasetVersionId: "y" }), "utf8");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    expect(almacen.leer()).toEqual({ tipo: "corrupto" });
    rmSync(dir, { recursive: true, force: true });
  });

  it("escribir(null) borra el archivo (limpieza exitosa) -- luego leer() vuelve a devolver 'ausente'", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    almacen.escribir(estadoValido());
    almacen.escribir(null);
    expect(almacen.leer()).toEqual({ tipo: "ausente" });
    rmSync(dir, { recursive: true, force: true });
  });

  it("escribir(null) sobre un archivo ya ausente es idempotente (no lanza)", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    expect(() => almacen.escribir(null)).not.toThrow();
    rmSync(dir, { recursive: true, force: true });
  });

  it("escribir() LANZA si el directorio destino no existe (fallo de escritura nunca silencioso)", () => {
    dir = nuevoDir();
    const ruta = join(dir, "subdir-inexistente", "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    expect(() => almacen.escribir(estadoValido())).toThrow();
    rmSync(dir, { recursive: true, force: true });
  });

  it("dos destinos distintos escritos secuencialmente al MISMO archivo: el estado de B nunca se confunde con el de A (round-trip simple de 'ultima escritura gana', la validacion de destino vive en decidirReutilizarDatasetVersion)", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    almacen.escribir(estadoValido({ destino: DESTINO_A, datasetVersionId: "dsv-a" }));
    almacen.escribir(estadoValido({ destino: DESTINO_B, datasetVersionId: "dsv-b" }));
    const lectura = almacen.leer();
    expect(lectura).toEqual({ tipo: "valido", estado: estadoValido({ destino: DESTINO_B, datasetVersionId: "dsv-b" }) });
    rmSync(dir, { recursive: true, force: true });
  });

  it("un archivo de estado real escrito a mano con datos truncados (escritura de otra corrida interrumpida a mitad de camino) se trata como corrupto, nunca como ausente", () => {
    dir = nuevoDir();
    const ruta = join(dir, "estado.json");
    const estadoSerializado = JSON.stringify(estadoValido(), null, 2);
    writeFileSync(ruta, estadoSerializado.slice(0, Math.floor(estadoSerializado.length / 2)), "utf8");
    const almacen = construirAlmacenEstadoArchivo(ruta);
    expect(almacen.leer()).toEqual({ tipo: "corrupto" });
    rmSync(dir, { recursive: true, force: true });
  });
});

// ============================================================
// Bloqueo 2: decidirReutilizarDatasetVersion -- cuatro motivos, atado a
// destino Y huella exactos.
// ============================================================
describe("decidirReutilizarDatasetVersion (Bloqueo 2, correccion 2026-12-07)", () => {
  it("reutiliza cuando el estado es valido, el destino coincide y la huella coincide", () => {
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido() };
    expect(decidirReutilizarDatasetVersion(lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE)).toEqual({
      reutilizar: true,
      datasetVersionId: "dsv-fixture-1",
    });
  });

  it("SIN_ESTADO cuando el archivo esta ausente", () => {
    const lectura: LecturaEstadoAceptacion = { tipo: "ausente" };
    expect(decidirReutilizarDatasetVersion(lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE)).toEqual({
      reutilizar: false,
      motivo: "SIN_ESTADO",
    });
  });

  it("ESTADO_CORRUPTO cuando el archivo no se pudo interpretar", () => {
    const lectura: LecturaEstadoAceptacion = { tipo: "corrupto" };
    expect(decidirReutilizarDatasetVersion(lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE)).toEqual({
      reutilizar: false,
      motivo: "ESTADO_CORRUPTO",
    });
  });

  it("DESTINO_DISTINTO cuando el estado pertenece a OTRO destino exacto -- NUNCA se reutiliza entre bases/branches distintas", () => {
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido({ destino: DESTINO_B }) };
    expect(decidirReutilizarDatasetVersion(lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE)).toEqual({
      reutilizar: false,
      motivo: "DESTINO_DISTINTO",
    });
  });

  it("HUELLA_DISTINTA cuando el estado pertenece a otra version/huella de fixture", () => {
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido({ huellaOrigen: "otra-huella-v0" }) };
    expect(decidirReutilizarDatasetVersion(lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE)).toEqual({
      reutilizar: false,
      motivo: "HUELLA_DISTINTA",
    });
  });
});

// ============================================================
// Bloqueo 2: prepararDatasetVersionIdempotente -- probado con dos
// destinos distintos para demostrar que el estado de uno nunca se
// reutiliza contra el otro.
// ============================================================
describe("prepararDatasetVersionIdempotente (Bloqueo 2, CUARTA ronda de correccion 2026-12-07 -- falla cerrado en vez de autocrear/sobrescribir)", () => {
  function clienteConEstado(estadoDatasetVersion: string | null) {
    return {
      datasetVersion: {
        findUnique: async () => (estadoDatasetVersion === null ? null : { estado: estadoDatasetVersion }),
      },
    };
  }

  it("reutiliza el id existente cuando el estado es valido para este destino y la DatasetVersion no esta RETIRADA", async () => {
    const cliente = clienteConEstado("BORRADOR");
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido() };
    let crearNuevaInvocado = false;
    const resultado = await prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => {
      crearNuevaInvocado = true;
      return { id: "dsv-nueva", numero: 2 };
    });
    expect(resultado).toEqual({
      ok: true,
      id: "dsv-fixture-1",
      numero: 1,
      reutilizada: true,
      estadoDatasetVersion: "BORRADOR",
    });
    expect(crearNuevaInvocado).toBe(false);
  });

  it("crea una nueva DatasetVersion cuando no hay estado (primera corrida real -- SIN_ESTADO es el unico motivo que SI autocrea)", async () => {
    const cliente = clienteConEstado(null);
    const lectura: LecturaEstadoAceptacion = { tipo: "ausente" };
    const resultado = await prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => ({
      id: "dsv-nueva",
      numero: 1,
    }));
    expect(resultado).toEqual({ ok: true, id: "dsv-nueva", numero: 1, reutilizada: false });
  });

  it("crea una nueva DatasetVersion cuando la referenciada por el estado ya esta RETIRADA (ciclo de vida normal tras un --limpiar anterior)", async () => {
    const cliente = clienteConEstado("RETIRADO");
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido() };
    const resultado = await prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => ({
      id: "dsv-nueva-tras-retiro",
      numero: 2,
    }));
    expect(resultado).toEqual({ ok: true, id: "dsv-nueva-tras-retiro", numero: 2, reutilizada: false });
  });

  it("DESTINO_DISTINTO: NUNCA crea una DatasetVersion nueva ni sobrescribe el estado del otro destino -- aborta con ok:false", async () => {
    const cliente = clienteConEstado("BORRADOR");
    const lecturaDeA: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido({ destino: DESTINO_A, datasetVersionId: "dsv-de-a" }) };
    let crearNuevaInvocado = false;
    const resultado = await prepararDatasetVersionIdempotente(cliente, lecturaDeA, DESTINO_B, HUELLA_ORIGEN_FIXTURE, async () => {
      crearNuevaInvocado = true;
      return { id: "dsv-de-b", numero: 1 };
    });
    expect(crearNuevaInvocado).toBe(false);
    expect(resultado).toEqual({ ok: false, motivo: "DESTINO_DISTINTO" });
  });

  it("ESTADO_CORRUPTO: NUNCA crea una DatasetVersion nueva ni sobrescribe el archivo -- aborta con ok:false", async () => {
    const cliente = clienteConEstado("BORRADOR");
    let crearNuevaInvocado = false;
    const resultado = await prepararDatasetVersionIdempotente(cliente, { tipo: "corrupto" }, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => {
      crearNuevaInvocado = true;
      return { id: "dsv-nueva", numero: 1 };
    });
    expect(crearNuevaInvocado).toBe(false);
    expect(resultado).toEqual({ ok: false, motivo: "ESTADO_CORRUPTO" });
  });

  it("HUELLA_DISTINTA: NUNCA crea una DatasetVersion nueva ni sobrescribe el archivo -- aborta con ok:false", async () => {
    const cliente = clienteConEstado("BORRADOR");
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido({ huellaOrigen: "otra-huella-v0" }) };
    let crearNuevaInvocado = false;
    const resultado = await prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => {
      crearNuevaInvocado = true;
      return { id: "dsv-nueva", numero: 1 };
    });
    expect(crearNuevaInvocado).toBe(false);
    expect(resultado).toEqual({ ok: false, motivo: "HUELLA_DISTINTA" });
  });

  it("REFERENCIA_INEXISTENTE (fallo de commit despues de escribir el estado): el estado es valido para este destino/huella pero la DatasetVersion referenciada YA NO EXISTE -- NUNCA se autocrea una reposicion silenciosa, aborta con ok:false", async () => {
    const cliente = clienteConEstado(null);
    const lectura: LecturaEstadoAceptacion = { tipo: "valido", estado: estadoValido() };
    let crearNuevaInvocado = false;
    const resultado = await prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => {
      crearNuevaInvocado = true;
      return { id: "dsv-nueva-2", numero: 2 };
    });
    expect(crearNuevaInvocado).toBe(false);
    expect(resultado).toEqual({ ok: false, motivo: "REFERENCIA_INEXISTENTE" });
  });

  it("fallo de escritura del estado dentro de crearNuevaConEstado() (simula que la transaccion se revirtio): el error se propaga -- nunca se traga ni se reporta como exito", async () => {
    const cliente = clienteConEstado(null);
    const lectura: LecturaEstadoAceptacion = { tipo: "ausente" };
    await expect(
      prepararDatasetVersionIdempotente(cliente, lectura, DESTINO_A, HUELLA_ORIGEN_FIXTURE, async () => {
        throw new Error("FALLO_ESCRITURA_ESTADO_TRAS_CREAR_DATASETVERSION: simulado (escritura de estado fallida)");
      }),
    ).rejects.toThrow(/FALLO_ESCRITURA_ESTADO_TRAS_CREAR_DATASETVERSION/);
  });
});

// ============================================================
// Bloqueo 3 (tercera ronda): "conjunto esperado" persistido durante
// --procesar, nunca un conteo simultaneo, como prueba de exclusividad.
// ============================================================
describe("evaluarSeguridadRetiro (Bloqueo 3, correccion 2026-12-07)", () => {
  it("ok cuando ambos conteos actuales coinciden EXACTO con el conjunto esperado persistido", () => {
    expect(
      evaluarSeguridadRetiro({
        totalContribucionesActuales: 25,
        contribucionesEsperadas: 25,
        totalHallazgosFixtureActuales: 25,
        hallazgosFixtureAlProcesar: 25,
      }),
    ).toEqual({ ok: true });
  });

  it("SIN_PROCESAMIENTO_PREVIO cuando nunca se persistio un snapshot (procesar nunca completo+publico)", () => {
    expect(
      evaluarSeguridadRetiro({
        totalContribucionesActuales: 25,
        contribucionesEsperadas: undefined,
        totalHallazgosFixtureActuales: 25,
        hallazgosFixtureAlProcesar: undefined,
      }),
    ).toEqual({ ok: false, motivo: "SIN_PROCESAMIENTO_PREVIO" });
  });

  it("CONTEO_CONTRIBUCIONES_CAMBIO cuando el conteo actual de contribuciones ya no coincide con el esperado -- NUNCA una coincidencia de dos conteos actuales entre si es suficiente", () => {
    // Caso exactamente del tipo que la revision senalo como peligroso: un
    // conjunto MEZCLADO podria conservar el mismo conteo actual-vs-actual
    // por coincidencia -- por eso se compara contra el snapshot, no entre
    // si. Aqui simulamos que las contribuciones actuales ya NO coinciden
    // con lo que se persistio al procesar (alguien agrego/quito una).
    expect(
      evaluarSeguridadRetiro({
        totalContribucionesActuales: 26,
        contribucionesEsperadas: 25,
        totalHallazgosFixtureActuales: 25,
        hallazgosFixtureAlProcesar: 25,
      }),
    ).toEqual({ ok: false, motivo: "CONTEO_CONTRIBUCIONES_CAMBIO" });
  });

  it("CONTEO_HALLAZGOS_FIXTURE_CAMBIO cuando el conteo actual de hallazgos del fixture ya no coincide con el persistido", () => {
    expect(
      evaluarSeguridadRetiro({
        totalContribucionesActuales: 25,
        contribucionesEsperadas: 25,
        totalHallazgosFixtureActuales: 24,
        hallazgosFixtureAlProcesar: 25,
      }),
    ).toEqual({ ok: false, motivo: "CONTEO_HALLAZGOS_FIXTURE_CAMBIO" });
  });

  it("un conjunto MEZCLADO con el mismo total agregado que el snapshot, pero con una composicion distinta (una contribucion de mas Y un hallazgo de fixture de menos), SI se detecta porque cada lado se compara por separado", () => {
    // Si solo se comparara "contribuciones actuales === hallazgos de
    // fixture actuales" (el bug original senalado por la revision), este
    // caso pasaria como seguro (26 === 26) sin serlo. Al comparar cada
    // lado contra SU PROPIO snapshot por separado, se detecta.
    const resultado = evaluarSeguridadRetiro({
      totalContribucionesActuales: 26,
      contribucionesEsperadas: 25,
      totalHallazgosFixtureActuales: 26,
      hallazgosFixtureAlProcesar: 25,
    });
    expect(resultado.ok).toBe(false);
  });
});

describe("retirarConVerificacion (Bloqueo 3, correccion 2026-12-07)", () => {
  it("invoca ejecutarRetiro solo cuando evaluarSeguridadRetiro es ok", async () => {
    let invocado = false;
    const resultado = await retirarConVerificacion(
      async () => ({
        totalContribucionesActuales: 25,
        contribucionesEsperadas: 25,
        totalHallazgosFixtureActuales: 25,
        hallazgosFixtureAlProcesar: 25,
      }),
      async () => {
        invocado = true;
        return "retirado";
      },
    );
    expect(invocado).toBe(true);
    expect(resultado).toEqual({ ok: true, resultado: "retirado" });
  });

  it("NUNCA invoca ejecutarRetiro cuando el chequeo de seguridad falla -- no se retira ni se borra nada", async () => {
    let invocado = false;
    const resultado = await retirarConVerificacion(
      async () => ({
        totalContribucionesActuales: 25,
        contribucionesEsperadas: undefined,
        totalHallazgosFixtureActuales: 25,
        hallazgosFixtureAlProcesar: undefined,
      }),
      async () => {
        invocado = true;
        return "retirado";
      },
    );
    expect(invocado).toBe(false);
    expect(resultado).toEqual({
      ok: false,
      motivo: "SIN_PROCESAMIENTO_PREVIO",
      totalContribucionesActuales: 25,
      contribucionesEsperadas: undefined,
      totalHallazgosFixtureActuales: 25,
      hallazgosFixtureAlProcesar: undefined,
    });
  });
});

// ============================================================
// Bloqueo 1 (tercera ronda): barrido acotado hasta agotar -- NUNCA
// reportar como completo un trabajo parcial por limite de batchSize.
// ============================================================
describe("ejecutarBarridoAcotadoHastaAgotar (Bloqueo 1, correccion 2026-12-07)", () => {
  it("se detiene cuando una iteracion procesa 0 (barrido realmente agotado) -- agotado=false", async () => {
    const lotes = [3, 2, 0];
    let i = 0;
    const resultado = await ejecutarBarridoAcotadoHastaAgotar(async () => ({ procesadas: lotes[i++] ?? 0 }));
    expect(resultado).toEqual({ procesadas: 5, iteraciones: 3, agotado: false });
  });

  it("una sola iteracion que ya devuelve 0 (nada que hacer desde el principio) -- agotado=false, procesadas=0", async () => {
    const resultado = await ejecutarBarridoAcotadoHastaAgotar(async () => ({ procesadas: 0 }));
    expect(resultado).toEqual({ procesadas: 0, iteraciones: 1, agotado: false });
  });

  it("si CADA iteracion sigue devolviendo trabajo (batchSize nunca alcanza a vaciar la cola en maxIteraciones), agotado=true y NUNCA se reporta como completo", async () => {
    const resultado = await ejecutarBarridoAcotadoHastaAgotar(async () => ({ procesadas: 1 }), 5);
    expect(resultado).toEqual({ procesadas: 5, iteraciones: 5, agotado: true });
  });

  it("suma correctamente las procesadas de todas las iteraciones, no solo la ultima", async () => {
    const lotes = [50, 50, 17, 0];
    let i = 0;
    const resultado = await ejecutarBarridoAcotadoHastaAgotar(async () => ({ procesadas: lotes[i++] ?? 0 }));
    expect(resultado.procesadas).toBe(117);
    expect(resultado.agotado).toBe(false);
  });
});

// ============================================================
// Bloqueo 1 (CUARTA ronda, correccion 2026-12-07): procesadas===0 NO
// demuestra que no quedan candidatos -- invalidarExportacionesPor
// DatasetRetirado()/limpiarObjetosExportacionCancelada() tambien
// devuelven procesadas=0 cuando SI hay candidatos pero la eliminacion en
// R2 fallo para TODOS. evaluarLimpiezaCompleta() exige ADEMAS una
// verificacion explicita de candidatos restantes antes de declarar la
// limpieza completa -- nunca confia solo en agotado=false.
// ============================================================
describe("evaluarLimpiezaCompleta (Bloqueo 1, CUARTA ronda de correccion 2026-12-07)", () => {
  it("completa cuando ningun barrido se agoto por iteraciones Y la verificacion explicita confirma 0 candidatos restantes", () => {
    expect(
      evaluarLimpiezaCompleta({
        invalidacionAgotada: false,
        limpiezaHuerfanosAgotada: false,
        quedanSolicitudesPorInvalidar: 0,
        quedanObjetosCanceladosPorPurgar: 0,
      }),
    ).toEqual({ completa: true });
  });

  it("LIMITE_ITERACIONES_ALCANZADO cuando la invalidacion se agoto por el limite de iteraciones, incluso si la verificacion explicita diera 0 (el limite ya es motivo suficiente para no confiar)", () => {
    expect(
      evaluarLimpiezaCompleta({
        invalidacionAgotada: true,
        limpiezaHuerfanosAgotada: false,
        quedanSolicitudesPorInvalidar: 0,
        quedanObjetosCanceladosPorPurgar: 0,
      }),
    ).toEqual({ completa: false, motivo: "LIMITE_ITERACIONES_ALCANZADO" });
  });

  it("LIMITE_ITERACIONES_ALCANZADO cuando es la limpieza de huerfanos la que se agoto por iteraciones", () => {
    expect(
      evaluarLimpiezaCompleta({
        invalidacionAgotada: false,
        limpiezaHuerfanosAgotada: true,
        quedanSolicitudesPorInvalidar: 0,
        quedanObjetosCanceladosPorPurgar: 0,
      }),
    ).toEqual({ completa: false, motivo: "LIMITE_ITERACIONES_ALCANZADO" });
  });

  it("CANDIDATOS_PENDIENTES_TRAS_BARRIDO: el caso central de este bloqueo -- ningun barrido se agoto por iteraciones (ambos reportaron agotado=false, 'una ronda proceso 0'), pero la verificacion explicita encuentra solicitudes PENDIENTE/PROCESANDO/COMPLETADA de un dataset RETIRADO que siguen sin invalidar -- simula R2 fallando en TODAS las eliminaciones de ese barrido", () => {
    expect(
      evaluarLimpiezaCompleta({
        invalidacionAgotada: false,
        limpiezaHuerfanosAgotada: false,
        quedanSolicitudesPorInvalidar: 3,
        quedanObjetosCanceladosPorPurgar: 0,
      }),
    ).toEqual({ completa: false, motivo: "CANDIDATOS_PENDIENTES_TRAS_BARRIDO" });
  });

  it("CANDIDATOS_PENDIENTES_TRAS_BARRIDO: mismo caso pero del lado de limpiarObjetosExportacionCancelada -- objetos CANCELADA con objetoStorageKey no nulo que siguen sin purgar pese a agotado=false", () => {
    expect(
      evaluarLimpiezaCompleta({
        invalidacionAgotada: false,
        limpiezaHuerfanosAgotada: false,
        quedanSolicitudesPorInvalidar: 0,
        quedanObjetosCanceladosPorPurgar: 2,
      }),
    ).toEqual({ completa: false, motivo: "CANDIDATOS_PENDIENTES_TRAS_BARRIDO" });
  });

  it("nunca reporta completa:true cuando CUALQUIER senal de incompletitud esta presente, aunque las demas esten en 0/false", () => {
    const base = { invalidacionAgotada: false, limpiezaHuerfanosAgotada: false, quedanSolicitudesPorInvalidar: 0, quedanObjetosCanceladosPorPurgar: 0 };
    expect(evaluarLimpiezaCompleta({ ...base, invalidacionAgotada: true }).completa).toBe(false);
    expect(evaluarLimpiezaCompleta({ ...base, limpiezaHuerfanosAgotada: true }).completa).toBe(false);
    expect(evaluarLimpiezaCompleta({ ...base, quedanSolicitudesPorInvalidar: 1 }).completa).toBe(false);
    expect(evaluarLimpiezaCompleta({ ...base, quedanObjetosCanceladosPorPurgar: 1 }).completa).toBe(false);
  });
});

// ============================================================
// Bloqueo unico (QUINTA ronda de correccion, 2026-12-07): la rama de
// --limpiar para un estado sin `contribucionesEsperadas`/
// `hallazgosFixtureAlProcesar` asumia que "nunca se proceso con exito"
// equivale a "DatasetVersion BORRADOR sin contribuciones ni solicitudes".
// Esa equivalencia es falsa -- evaluarLimpiezaSinSnapshot() exige las TRES
// senales simultaneamente (BORRADOR + 0 contribuciones + 0 solicitudes)
// y nunca intenta reconstruir el snapshot ausente a partir de conteos.
// ============================================================
describe("evaluarLimpiezaSinSnapshot (Bloqueo unico, QUINTA ronda de correccion 2026-12-07)", () => {
  it("ok:true SOLO cuando las tres senales demuestran el caso realmente vacio: BORRADOR, 0 contribuciones, 0 solicitudes (escenario 3 pedido por la revision)", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: "BORRADOR",
        totalContribuciones: 0,
        totalSolicitudes: 0,
      }),
    ).toEqual({ ok: true });
  });

  it("CONTRIBUCIONES_PRESENTES: BORRADOR pero con contribuciones parciales -- construirODecidirPublicacion() termino incompleto DESPUES de persistir contribuciones/checkpoint, sin publicar y sin guardar snapshot (escenario 1 pedido por la revision)", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: "BORRADOR",
        totalContribuciones: 7,
        totalSolicitudes: 0,
      }),
    ).toEqual({ ok: false, motivo: "CONTRIBUCIONES_PRESENTES" });
  });

  it("ESTADO_INESPERADO: PUBLICADO sin snapshot -- publico con exito y luego fallo la lectura/escritura del snapshot local antes de guardarlo (escenario 2 pedido por la revision); nunca se reconstruye el snapshot a partir de los conteos actuales", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: "PUBLICADO",
        totalContribuciones: 42,
        totalSolicitudes: 0,
      }),
    ).toEqual({ ok: false, motivo: "ESTADO_INESPERADO" });
  });

  it("ESTADO_INESPERADO tambien para RETIRADO inesperado (sin snapshot que lo explique) -- nunca se asume que un RETIRADO sin snapshot es seguro de volver a limpiar", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: "RETIRADO",
        totalContribuciones: 0,
        totalSolicitudes: 0,
      }),
    ).toEqual({ ok: false, motivo: "ESTADO_INESPERADO" });
  });

  it("SOLICITUDES_PRESENTES: BORRADOR con 0 contribuciones pero con solicitudes de exportacion asociadas sin snapshot -- fallar cerrado igual, sin importar que las contribuciones den 0 (escenario 4 pedido por la revision)", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: "BORRADOR",
        totalContribuciones: 0,
        totalSolicitudes: 2,
      }),
    ).toEqual({ ok: false, motivo: "SOLICITUDES_PRESENTES" });
  });

  it("DATASET_INEXISTENTE: la DatasetVersion referenciada por el archivo de estado ya no existe en la base -- fallar cerrado, nunca tratarlo como 'nunca existio, nada que limpiar'", () => {
    expect(
      evaluarLimpiezaSinSnapshot({
        estadoDatasetVersion: null,
        totalContribuciones: 0,
        totalSolicitudes: 0,
      }),
    ).toEqual({ ok: false, motivo: "DATASET_INEXISTENTE" });
  });

  it("nunca reporta ok:true cuando CUALQUIER senal de inseguridad esta presente, aunque las demas den el valor seguro", () => {
    const base = { estadoDatasetVersion: "BORRADOR" as string | null, totalContribuciones: 0, totalSolicitudes: 0 };
    expect(evaluarLimpiezaSinSnapshot({ ...base, estadoDatasetVersion: "PUBLICADO" }).ok).toBe(false);
    expect(evaluarLimpiezaSinSnapshot({ ...base, estadoDatasetVersion: null }).ok).toBe(false);
    expect(evaluarLimpiezaSinSnapshot({ ...base, totalContribuciones: 1 }).ok).toBe(false);
    expect(evaluarLimpiezaSinSnapshot({ ...base, totalSolicitudes: 1 }).ok).toBe(false);
  });

  it("dos ciclos preparar->limpiar consecutivos (ambos realmente vacios) NUNCA acumulan una segunda DatasetVersion huerfana: el ciclo 1 demuestra el caso vacio y (segun ejecutarModoLimpiar) retira esa DatasetVersion ANTES de limpiar el archivo de estado, de modo que el ciclo 2 de --preparar encuentra el estado ausente y crea una DatasetVersion DISTINTA, sin que la primera quede nunca referenciada de forma activa (escenario 5 pedido por la revision)", async () => {
    const creadas: Array<{ id: string; numero: number }> = [];

    // Ciclo 1: --preparar corre por primera vez (estado ausente, SIN_ESTADO) y crea A.
    const resultadoCicloUno = await prepararDatasetVersionIdempotente(
      { datasetVersion: { findUnique: async () => null } },
      { tipo: "ausente" },
      DESTINO_A,
      HUELLA_ORIGEN_FIXTURE,
      async () => {
        const creada = { id: "dsv-ciclo-1-vacia", numero: 101 };
        creadas.push(creada);
        return creada;
      },
    );
    expect(resultadoCicloUno).toEqual({ ok: true, id: "dsv-ciclo-1-vacia", numero: 101, reutilizada: false });

    // --limpiar (sin snapshot, porque --procesar nunca corrio) consulta el
    // estado real de A: BORRADOR, 0 contribuciones, 0 solicitudes --
    // demostrado vacio, segura de retirar.
    const veredictoCicloUno = evaluarLimpiezaSinSnapshot({
      estadoDatasetVersion: "BORRADOR",
      totalContribuciones: 0,
      totalSolicitudes: 0,
    });
    expect(veredictoCicloUno).toEqual({ ok: true });
    // (ejecutarModoLimpiar, en este punto, llama a
    // retirarDatasetVersionBorradorVacio(tx, "dsv-ciclo-1-vacia", ahora) --
    // A pasa a RETIRADO -- y RECIEN DESPUES escribe el archivo de estado a
    // null. A nunca vuelve a ser candidata de reutilizacion: cualquier
    // consulta futura de su estado real devuelve "RETIRADO", nunca
    // "BORRADOR".)

    // Ciclo 2: --preparar vuelve a correr con el archivo de estado ausente
    // (se limpio al final del ciclo 1) -- crea B, una DatasetVersion
    // DISTINTA. A (ya RETIRADO) no se toca ni se reutiliza.
    const resultadoCicloDos = await prepararDatasetVersionIdempotente(
      { datasetVersion: { findUnique: async () => ({ id: "dsv-ciclo-1-vacia", estado: "RETIRADO" }) } },
      { tipo: "ausente" },
      DESTINO_A,
      HUELLA_ORIGEN_FIXTURE,
      async () => {
        const creada = { id: "dsv-ciclo-2-vacia", numero: 102 };
        creadas.push(creada);
        return creada;
      },
    );
    expect(resultadoCicloDos).toEqual({ ok: true, id: "dsv-ciclo-2-vacia", numero: 102, reutilizada: false });

    // Nunca se acumula: exactamente una DatasetVersion por ciclo, nunca una
    // tercera ni una reutilizacion fantasma de "A".
    expect(creadas).toEqual([
      { id: "dsv-ciclo-1-vacia", numero: 101 },
      { id: "dsv-ciclo-2-vacia", numero: 102 },
    ]);
  });
});

// ============================================================
// Bloqueo de concurrencia (SEXTA ronda de correccion, 2026-12-07): el
// chequeo externo de evaluarLimpiezaSinSnapshot() corre FUERA de
// cualquier transaccion -- por si solo deja una ventana TOCTOU real entre
// ese chequeo y el retiro. Estas pruebas combinan ese chequeo externo con
// la reverificacion ATOMICA de retirarDatasetVersionBorradorVacio()
// (retiroDataset.ts, reescrita esta misma ronda) para demostrar la
// secuencia completa de interleaving pedida por la revision: (1) el
// chequeo exterior observa BORRADOR/0/0; (2) antes del retiro aparece una
// contribucion/solicitud concurrente; (3) el retiro atomico falla
// cerrado; (4) nada se borra -- ni la fuente sintetica ni el archivo de
// estado, que en este nivel de prueba se traduce en "el updateMany final
// jamas se invoca" (sin eso, ejecutarModoLimpiar nunca llega a las lineas
// que borran la fuente ni a almacenEstado.escribir(null) -- ver el script).
// ============================================================
describe("Interleaving preparar/procesar concurrente durante --limpiar (bloqueo de concurrencia, SEXTA ronda de correccion 2026-12-07)", () => {
  it("contribucion concurrente: (1) el chequeo exterior observa BORRADOR/0/0 -- (2) antes del retiro, el job de construccion real inserta una DatasetContribution -- (3) el retiro atomico (bajo FOR UPDATE) la reencuentra y falla cerrado -- (4) el updateMany final nunca se invoca, nada se borra", async () => {
    // Paso 1: el chequeo exterior (el que hace ejecutarModoLimpiar ANTES
    // de abrir la transaccion de retiro) ve el caso vacio -- exactamente
    // lo que vefan las pruebas de la quinta ronda.
    const veredictoExterior = evaluarLimpiezaSinSnapshot({
      estadoDatasetVersion: "BORRADOR",
      totalContribuciones: 0,
      totalSolicitudes: 0,
    });
    expect(veredictoExterior).toEqual({ ok: true });

    // Paso 2: ANTES de que el retiro atomico corra, el job de
    // construccion real (construirODecidirPublicacion(), corriendo
    // concurrentemente contra el mismo datasetVersionId) inserta una
    // DatasetContribution -- la DatasetVersion sigue BORRADOR hasta que
    // ese job termine, asi que el chequeo exterior de arriba no pudo
    // haberla visto.
    const queryRawMock = vi.fn().mockResolvedValue([{ id: "dsv-interleaving-1", estado: "BORRADOR" }]);
    const countContribucionesMock = vi.fn().mockResolvedValue(1); // la insercion concurrente
    const countSolicitudesMock = vi.fn().mockResolvedValue(0);
    const updateManyMock = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: queryRawMock,
      datasetContribution: { count: countContribucionesMock },
      solicitudExportacionInvestigador: { count: countSolicitudesMock },
      datasetVersion: { updateMany: updateManyMock },
    };

    // Paso 3: el retiro atomico (lo que ejecutarModoLimpiar invoca DESPUES
    // del chequeo exterior, dentro de cliente.$transaction) reverifica por
    // su cuenta -- nunca confia en el veredictoExterior de arriba -- y
    // encuentra la contribucion concurrente.
    const resultadoRetiro = await retirarDatasetVersionBorradorVacio(tx, "dsv-interleaving-1", new Date());
    expect(resultadoRetiro).toEqual({ retirado: false, motivo: "CONTRIBUCIONES_PRESENTES" });

    // Paso 4: fallo cerrado -- el updateMany final (la transicion a
    // RETIRADO) jamas se invoco. En ejecutarModoLimpiar, esto es
    // exactamente lo que hace que `if (!retiro.retirado)` aborte antes de
    // llegar a evaluacionExpresV2.deleteMany()/almacenEstado.escribir(null)
    // -- ni la fuente sintetica ni el archivo de estado se tocan.
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("solicitud concurrente (caso equivalente al de arriba, con una SolicitudExportacionInvestigador en vez de una DatasetContribution): (1) el chequeo exterior observa BORRADOR/0/0 -- (2) antes del retiro aparece una solicitud -- (3) el retiro atomico falla cerrado -- (4) el updateMany final nunca se invoca, nada se borra", async () => {
    const veredictoExterior = evaluarLimpiezaSinSnapshot({
      estadoDatasetVersion: "BORRADOR",
      totalContribuciones: 0,
      totalSolicitudes: 0,
    });
    expect(veredictoExterior).toEqual({ ok: true });

    const queryRawMock = vi.fn().mockResolvedValue([{ id: "dsv-interleaving-2", estado: "BORRADOR" }]);
    const countContribucionesMock = vi.fn().mockResolvedValue(0);
    const countSolicitudesMock = vi.fn().mockResolvedValue(1); // la solicitud concurrente
    const updateManyMock = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: queryRawMock,
      datasetContribution: { count: countContribucionesMock },
      solicitudExportacionInvestigador: { count: countSolicitudesMock },
      datasetVersion: { updateMany: updateManyMock },
    };

    const resultadoRetiro = await retirarDatasetVersionBorradorVacio(tx, "dsv-interleaving-2", new Date());
    expect(resultadoRetiro).toEqual({ retirado: false, motivo: "SOLICITUDES_PRESENTES" });
    expect(updateManyMock).not.toHaveBeenCalled();
  });
});
