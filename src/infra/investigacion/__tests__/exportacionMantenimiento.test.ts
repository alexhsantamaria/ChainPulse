// Pruebas -- invalidarExportacionesPorDatasetRetirado() /
// expirarSolicitudesExportacionCompletadas() / limpiarObjetosExportacion
// Cancelada() con un `tx` falso (subset minimo: solicitudExportacion
// Investigador.findMany/updateMany) y un ClienteAlmacenamientoExportacion
// Memoria real -- nunca red.
//
// CORRECCION (ronda de revision de Alex, 2026-12-06, Bloqueo 1): la
// version anterior de invalidarExportacionesPorDatasetRetirado() dejaba
// una fila COMPLETADA con objetoStorageKey=null SIN cambiar su estado --
// viola el CHECK real de PR5b: estado<>'COMPLETADA' OR (finalizadoEn
// NOT NULL AND expiraEn NOT NULL AND objetoStorageKey NOT NULL). Ahora
// transiciona atomicamente a CANCELADA (motivoCancelacion=
// DATASET_RETIRADO), igual que PENDIENTE/PROCESANDO -- la prueba
// "COMPLETADA" de abajo se reescribio para probar exactamente esto.
// Se agrega tambien el `tx` falso un chequeo de conteo de la transicion
// (count!==1 nunca se cuenta como procesada) y las pruebas de la nueva
// funcion limpiarObjetosExportacionCancelada() (recuperacion de la
// referencia que liberarObjetoTrasCarreraPerdida(), generacionExportacion
// .ts, persiste cuando la eliminacion inmediata falla).
import { describe, expect, it, vi } from "vitest";

// CORRECCION (segunda ronda de revision de Alex, 2026-12-06): exportacion
// Mantenimiento.ts ahora importa encolarGeneracionExportacion desde
// "./exportacionDatasetJob" (para reencolarExportacionesConLeaseVencido),
// que a su vez importa el singleton REAL `{ prisma }` desde
// "../prisma/client" a nivel de modulo -- sin este mock, con Prisma Client
// no generado en este entorno (mismo problema ambiental preexistente y ya
// documentado que afecta a gobernanzaVersiones.test.ts), la sola carga de
// ESTE archivo de pruebas fallaba (nunca llegaba a ejecutar ni una
// prueba). Mismo mock que ya usa exportacionDatasetJob.test.ts.
vi.mock("../../prisma/client", () => ({ prisma: {} }));

import { ClienteAlmacenamientoExportacionMemoria } from "../almacenamientoExportacion";
import { LEASE_TTL_MS } from "../generacionExportacion";
import {
  invalidarExportacionesPorDatasetRetirado,
  expirarSolicitudesExportacionCompletadas,
  limpiarObjetosExportacionCancelada,
  reencolarExportacionesConLeaseVencido,
} from "../exportacionMantenimiento";

// CORRECCION (segunda ronda de revision de Alex, 2026-12-06): el nombre de
// la cola se repite aqui como LITERAL en vez de importar COLA_GENERACION_
// EXPORTACION desde "../exportacionDatasetJob" -- ese modulo importa
// `{ prisma } from "../prisma/client"` a nivel de modulo, y Prisma Client
// no esta generado en este entorno (mismo problema ambiental preexistente
// y ya documentado que afecta a gobernanzaVersiones.test.ts); importarlo
// aqui rompe la carga de ESTE archivo de pruebas por completo. Si el
// nombre de la cola cambiara alguna vez, `exportacionDatasetJob.test.ts`
// (que si mockea "../prisma/client") lo detectaria de inmediato.
const COLA_GENERACION_EXPORTACION = "generar-exportacion-investigacion";

interface FilaFalsa {
  id: string;
  estado: string;
  objetoStorageKey: string | null;
  canceladoEn?: Date | null;
  motivoCancelacion?: string | null;
  expiraEn?: Date | null;
  finalizadoEn?: Date | null;
  // CORRECCION (segunda ronda de revision de Alex, 2026-12-06): necesario
  // para las pruebas nuevas de reencolarExportacionesConLeaseVencido() (el
  // lease de PROCESANDO).
  iniciadoEn?: Date | null;
  // CORRECCION (tercera ronda de revision de Alex, 2026-12-07): necesario
  // para las pruebas nuevas de acotamiento por datasetVersionId (Bloqueo
  // 1) -- ver findMany mas abajo.
  datasetVersionId?: string;
}

function coincideCondicion(condicion: unknown, valorActual: unknown): boolean {
  if (condicion === undefined) return true;
  if (condicion !== null && typeof condicion === "object") {
    if ("not" in condicion) return valorActual !== (condicion as { not: unknown }).not;
    if ("in" in condicion) return (condicion as { in: unknown[] }).in.includes(valorActual);
    throw new Error(`tx falso: shape de condicion where no soportado: ${JSON.stringify(condicion)}`);
  }
  return valorActual === condicion;
}

function crearTxFalso(filasIniciales: FilaFalsa[]) {
  const filas = new Map(filasIniciales.map((f) => [f.id, { ...f }]));

  const tx = {
    solicitudExportacionInvestigador: {
      // Simplificacion deliberada: el filtro real (datasetVersion.estado
      // RETIRADO / expiraEn<=ahora / objetoStorageKey:{not:null}) ya lo
      // aplico el llamador de la prueba al construir `filasIniciales` --
      // este findMany falso solo devuelve lo que la prueba ya decidio
      // que es candidato, hasta `take`.
      // Snapshot real (copia independiente por fila) -- igual semantica
      // que Prisma findMany(): el llamador recibe datos congelados en
      // ese instante, nunca una referencia viva que una mutacion
      // posterior de `filas` pueda alterar retroactivamente. Esto es lo
      // que permite simular honestamente una carrera (el valor que el
      // codigo bajo prueba capturo en `candidatas` puede quedar
      // desactualizado respecto del Map si otra "transaccion" muta
      // `filas` entre el findMany y el updateMany posterior).
      // CORRECCION (tercera ronda de revision de Alex, 2026-12-07, Bloqueo
      // 1): el unico campo del WHERE real que este tx falso ahora aplica
      // de verdad es datasetVersionId (acotamiento nuevo, ver
      // dataset-sintetico-aceptacion.ts / exportacionMantenimiento.ts) --
      // el resto de condiciones (estado, objetoStorageKey, iniciadoEn,
      // expiraEn, datasetVersion.estado...) sigue siendo responsabilidad
      // de quien construye `filasIniciales`, igual criterio ya
      // documentado arriba ("simplificacion deliberada"). Omitir
      // datasetVersionId en el WHERE (como hace todo llamador de
      // produccion existente, ver api/internal/jobs/run/route.ts) deja
      // este findMany exactamente como antes -- ningun test existente se
      // ve afectado.
      findMany: async ({ where, take }: { where?: Record<string, unknown>; take: number }) => {
        let candidatas = [...filas.values()];
        if (where && typeof where.datasetVersionId === "string") {
          const esperado = where.datasetVersionId;
          candidatas = candidatas.filter((f) => f.datasetVersionId === esperado);
        }
        return candidatas.map((f) => ({ ...f })).slice(0, take);
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const fila = filas.get(where.id as string);
        if (!fila) return { count: 0 };
        for (const [campo, condicion] of Object.entries(where)) {
          if (campo === "id") continue;
          const valorActual = (fila as unknown as Record<string, unknown>)[campo];
          if (!coincideCondicion(condicion, valorActual)) return { count: 0 };
        }
        Object.assign(fila, data);
        return { count: 1 };
      },
    },
  };

  return { tx, filas };
}

describe("invalidarExportacionesPorDatasetRetirado", () => {
  it("PENDIENTE/PROCESANDO -> CANCELADA con motivoCancelacion=DATASET_RETIRADO", async () => {
    const { tx, filas } = crearTxFalso([
      { id: "p1", estado: "PENDIENTE", objetoStorageKey: null },
      { id: "p2", estado: "PROCESANDO", objetoStorageKey: null },
    ]);
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const ahora = new Date("2026-12-06T12:00:00.000Z");

    const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamiento, { ahora: () => ahora });

    expect(resultado).toEqual({ procesadas: 2 });
    expect(filas.get("p1")).toMatchObject({ estado: "CANCELADA", motivoCancelacion: "DATASET_RETIRADO", canceladoEn: ahora });
    expect(filas.get("p2")).toMatchObject({ estado: "CANCELADA", motivoCancelacion: "DATASET_RETIRADO", canceladoEn: ahora });
  });

  it("#1 (CORRECCION 2026-12-06, Bloqueo 1) COMPLETADA -> transiciona a CANCELADA (nunca se queda COMPLETADA con objetoStorageKey=null -- violaria el CHECK real de PR5b), elimina el objeto y conserva finalizadoEn", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const clave = "research/exports/dataset1/sol1.csv";
    await almacenamiento.subir(clave, Buffer.from("contenido"), "text/csv; charset=utf-8");
    const finalizadoEnOriginal = new Date("2026-12-05T08:00:00.000Z");
    const { tx, filas } = crearTxFalso([
      { id: "c1", estado: "COMPLETADA", objetoStorageKey: clave, finalizadoEn: finalizadoEnOriginal },
    ]);
    const ahora = new Date("2026-12-06T12:00:00.000Z");

    const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamiento, { ahora: () => ahora });

    expect(resultado).toEqual({ procesadas: 1 });
    const filaFinal = filas.get("c1");
    // El CHECK real de PR5b exige: estado<>'COMPLETADA' OR (finalizadoEn
    // NOT NULL AND expiraEn NOT NULL AND objetoStorageKey NOT NULL).
    // Una fila CANCELADA satisface trivialmente ese CHECK (la primera
    // rama de la disyuncion, "estado<>'COMPLETADA'", ya es verdadera) --
    // la prueba de abajo demuestra exactamente eso.
    expect(filaFinal?.estado).toBe("CANCELADA");
    expect(filaFinal?.motivoCancelacion).toBe("DATASET_RETIRADO");
    expect(filaFinal?.canceladoEn).toEqual(ahora);
    expect(filaFinal?.objetoStorageKey).toBeNull();
    // El CHECK de PR5b sobre CANCELADA tambien exige canceladoEn/
    // motivoCancelacion NOT NULL -- ya verificado arriba. finalizadoEn
    // (metadata historica) se conserva, nunca se toca.
    expect(filaFinal?.finalizadoEn).toEqual(finalizadoEnOriginal);
    expect(await almacenamiento.existe(clave)).toBe(false);
  });

  it("#17 fallo al eliminar el objeto -- la fila se SALTA (ni cambia de estado ni se cuenta como procesada), no afecta a las demas", async () => {
    const almacenamientoQueFalla = {
      subir: async () => {},
      existe: async () => true,
      eliminar: async () => {
        throw new Error("R2 no disponible");
      },
    };
    const { tx, filas } = crearTxFalso([
      { id: "c1", estado: "COMPLETADA", objetoStorageKey: "research/exports/dataset1/sol1.csv" },
      { id: "p1", estado: "PENDIENTE", objetoStorageKey: null },
    ]);

    const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamientoQueFalla);

    expect(resultado).toEqual({ procesadas: 1 }); // solo p1 -- c1 se salto.
    expect(filas.get("c1")).toMatchObject({ estado: "COMPLETADA", objetoStorageKey: "research/exports/dataset1/sol1.csv" });
    expect(filas.get("p1")?.estado).toBe("CANCELADA");
  });

  it("la transicion condicional pierde la carrera (count!==1, otra transaccion ya cambio la fila) -- nunca se cuenta como procesada ni se afirma exito", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, filas } = crearTxFalso([{ id: "p1", estado: "PENDIENTE", objetoStorageKey: null }]);
    // Simula que, DESPUES de que el findMany ya capturo el snapshot
    // ("PENDIENTE") pero ANTES de que el updateMany condicional de abajo
    // se ejecute, otra transaccion (p.ej. una cancelacion del
    // investigador) ya cambio el estado observado -- el updateMany
    // condicional (WHERE estado=<snapshot>) debe perder esta carrera.
    const findManyOriginal = tx.solicitudExportacionInvestigador.findMany.bind(tx.solicitudExportacionInvestigador);
    tx.solicitudExportacionInvestigador.findMany = async (args: { take: number }) => {
      const resultado = await findManyOriginal(args);
      filas.get("p1")!.estado = "CANCELADA";
      return resultado;
    };

    const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 0 });
    // La fila quedo tal cual la dejo la carrera ganadora -- esta funcion
    // nunca la toco ni la sobrescribio.
    expect(filas.get("p1")?.estado).toBe("CANCELADA");
  });

  // CORRECCION (tercera ronda de revision de Alex, 2026-12-07, Bloqueo 1):
  // acotamiento opcional por datasetVersionId -- el arnes de aceptacion
  // sintetica (dataset-sintetico-aceptacion.ts) SIEMPRE lo pasa; un
  // llamador de produccion que lo omite (api/internal/jobs/run/route.ts)
  // sigue viendo el barrido GLOBAL de siempre (ver pruebas de arriba, que
  // nunca pasan esta opcion y siguen pasando sin cambios).
  describe("acotamiento por datasetVersionId (Bloqueo 1, correccion 2026-12-07)", () => {
    it("con dos DatasetVersion RETIRADAS, acotar por datasetVersionId invalida SOLO las solicitudes del dataset indicado -- las de la otra quedan intactas", async () => {
      const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
      const { tx, filas } = crearTxFalso([
        { id: "fixture-1", estado: "PENDIENTE", objetoStorageKey: null, datasetVersionId: "ds-fixture" },
        { id: "ajena-1", estado: "PENDIENTE", objetoStorageKey: null, datasetVersionId: "ds-ajena-retirada" },
      ]);
      const ahora = new Date("2026-12-07T12:00:00.000Z");

      const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamiento, {
        ahora: () => ahora,
        datasetVersionId: "ds-fixture",
      });

      expect(resultado).toEqual({ procesadas: 1 });
      expect(filas.get("fixture-1")).toMatchObject({ estado: "CANCELADA", motivoCancelacion: "DATASET_RETIRADO" });
      // La solicitud de la OTRA DatasetVersion retirada -- tambien
      // elegible por el WHERE real sin acotar -- queda EXACTAMENTE como
      // estaba: ni su estado ni nada mas cambio.
      expect(filas.get("ajena-1")).toMatchObject({ estado: "PENDIENTE", objetoStorageKey: null });
    });

    it("sin datasetVersionId (como todo llamador de produccion existente), el barrido sigue siendo GLOBAL -- invalida ambas", async () => {
      const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
      const { tx, filas } = crearTxFalso([
        { id: "fixture-1", estado: "PENDIENTE", objetoStorageKey: null, datasetVersionId: "ds-fixture" },
        { id: "ajena-1", estado: "PENDIENTE", objetoStorageKey: null, datasetVersionId: "ds-ajena-retirada" },
      ]);

      const resultado = await invalidarExportacionesPorDatasetRetirado(tx, almacenamiento);

      expect(resultado).toEqual({ procesadas: 2 });
      expect(filas.get("fixture-1")?.estado).toBe("CANCELADA");
      expect(filas.get("ajena-1")?.estado).toBe("CANCELADA");
    });
  });
});

describe("expirarSolicitudesExportacionCompletadas", () => {
  it("#16 COMPLETADA con expiraEn vencido -> elimina el objeto y SOLO DESPUES marca EXPIRADA", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const clave = "research/exports/dataset1/sol1.csv";
    await almacenamiento.subir(clave, Buffer.from("contenido"), "text/csv; charset=utf-8");
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "COMPLETADA", objetoStorageKey: clave }]);

    const resultado = await expirarSolicitudesExportacionCompletadas(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 1 });
    expect(filas.get("c1")).toMatchObject({ estado: "EXPIRADA", objetoStorageKey: null });
    expect(await almacenamiento.existe(clave)).toBe(false);
  });

  it("#17 fallo al eliminar -- conserva COMPLETADA con su objetoStorageKey intacto, para reintentar despues", async () => {
    const almacenamientoQueFalla = {
      subir: async () => {},
      existe: async () => true,
      eliminar: async () => {
        throw new Error("R2 no disponible");
      },
    };
    const clave = "research/exports/dataset1/sol1.csv";
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "COMPLETADA", objetoStorageKey: clave }]);

    const resultado = await expirarSolicitudesExportacionCompletadas(tx, almacenamientoQueFalla);

    expect(resultado).toEqual({ procesadas: 0 });
    expect(filas.get("c1")).toMatchObject({ estado: "COMPLETADA", objetoStorageKey: clave });
  });

  it("una fila sin objetoStorageKey (defensivo) tambien se marca EXPIRADA sin llamar a eliminar", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "COMPLETADA", objetoStorageKey: null }]);

    const resultado = await expirarSolicitudesExportacionCompletadas(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 1 });
    expect(filas.get("c1")?.estado).toBe("EXPIRADA");
  });
});

describe("limpiarObjetosExportacionCancelada", () => {
  it("#8 (lista de Alex) CANCELADA con objetoStorageKey pendiente -> elimina el objeto y SOLO DESPUES limpia la referencia a null", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const clave = "research/exports/dataset1/sol1.csv";
    await almacenamiento.subir(clave, Buffer.from("contenido"), "text/csv; charset=utf-8");
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "CANCELADA", objetoStorageKey: clave }]);

    const resultado = await limpiarObjetosExportacionCancelada(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 1 });
    expect(filas.get("c1")).toMatchObject({ estado: "CANCELADA", objetoStorageKey: null });
    expect(await almacenamiento.existe(clave)).toBe(false);
  });

  it("fallo al eliminar -- la fila se SALTA (conserva su objetoStorageKey intacto para reintentar despues), nunca se cuenta como procesada", async () => {
    const almacenamientoQueFalla = {
      subir: async () => {},
      existe: async () => true,
      eliminar: async () => {
        throw new Error("R2 no disponible");
      },
    };
    const clave = "research/exports/dataset1/sol1.csv";
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "CANCELADA", objetoStorageKey: clave }]);

    const resultado = await limpiarObjetosExportacionCancelada(tx, almacenamientoQueFalla);

    expect(resultado).toEqual({ procesadas: 0 });
    expect(filas.get("c1")).toMatchObject({ estado: "CANCELADA", objetoStorageKey: clave });
  });

  it("nunca llama a eliminar() para una fila que no es candidata (objetoStorageKey ya null -- el WHERE real de Prisma, objetoStorageKey:{not:null}, nunca la devolveria)", async () => {
    // Deliberadamente NO se incluye esa fila en `filasIniciales` -- igual
    // criterio documentado en crearTxFalso(): el findMany falso asume
    // que el llamador ya decidio que es candidato, exactamente como lo
    // haria el WHERE real de Prisma excluyendo objetoStorageKey=null
    // antes de que esta funcion vea la fila.
    const almacenamiento = { subir: async () => {}, existe: async () => true, eliminar: vi.fn() };
    const { tx } = crearTxFalso([]);

    const resultado = await limpiarObjetosExportacionCancelada(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 0 });
    expect(almacenamiento.eliminar).not.toHaveBeenCalled();
  });

  it("la transicion final pierde la carrera (otra corrida ya limpio la referencia mientras tanto) -- no se cuenta como procesada", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const clave = "research/exports/dataset1/sol1.csv";
    await almacenamiento.subir(clave, Buffer.from("contenido"), "text/csv; charset=utf-8");
    const { tx, filas } = crearTxFalso([{ id: "c1", estado: "CANCELADA", objetoStorageKey: clave }]);
    // Simula que, DESPUES de que el findMany ya capturo el snapshot
    // (objetoStorageKey=clave) pero ANTES de que el updateMany
    // condicional final se ejecute, otra corrida CONCURRENTE de este
    // mismo mantenimiento ya limpio la referencia -- el updateMany
    // condicional (WHERE objetoStorageKey=<snapshot>) debe perder esta
    // carrera, nunca sobrescribir lo que la otra corrida ya decidio.
    const findManyOriginal = tx.solicitudExportacionInvestigador.findMany.bind(tx.solicitudExportacionInvestigador);
    tx.solicitudExportacionInvestigador.findMany = async (args: { take: number }) => {
      const resultado = await findManyOriginal(args);
      filas.get("c1")!.objetoStorageKey = null;
      return resultado;
    };

    const resultado = await limpiarObjetosExportacionCancelada(tx, almacenamiento);

    expect(resultado).toEqual({ procesadas: 0 });
    expect(filas.get("c1")?.objetoStorageKey).toBeNull();
  });

  // CORRECCION (tercera ronda de revision de Alex, 2026-12-07, Bloqueo 1):
  // mismo acotamiento opcional que invalidarExportacionesPorDatasetRetirado.
  describe("acotamiento por datasetVersionId (Bloqueo 1, correccion 2026-12-07)", () => {
    it("solicitudes CANCELADA de OTRO dataset (ajenas) nunca se purgan cuando se acota por datasetVersionId", async () => {
      const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
      const claveFixture = "research/exports/dsfixture/sol1.csv";
      const claveAjena = "research/exports/dsajeno/sol2.csv";
      await almacenamiento.subir(claveFixture, Buffer.from("x"), "text/csv; charset=utf-8");
      await almacenamiento.subir(claveAjena, Buffer.from("x"), "text/csv; charset=utf-8");
      const { tx, filas } = crearTxFalso([
        { id: "fixture-1", estado: "CANCELADA", objetoStorageKey: claveFixture, datasetVersionId: "ds-fixture" },
        { id: "ajena-1", estado: "CANCELADA", objetoStorageKey: claveAjena, datasetVersionId: "ds-ajeno" },
      ]);

      const resultado = await limpiarObjetosExportacionCancelada(tx, almacenamiento, { datasetVersionId: "ds-fixture" });

      expect(resultado).toEqual({ procesadas: 1 });
      expect(filas.get("fixture-1")?.objetoStorageKey).toBeNull();
      expect(await almacenamiento.existe(claveFixture)).toBe(false);
      // La solicitud CANCELADA ajena -- tambien elegible por el WHERE
      // real sin acotar -- conserva su objeto y su referencia intactos.
      expect(filas.get("ajena-1")?.objetoStorageKey).toBe(claveAjena);
      expect(await almacenamiento.existe(claveAjena)).toBe(true);
    });
  });
});

describe("reencolarExportacionesConLeaseVencido (segunda ronda de revision de Alex, 2026-12-06)", () => {
  function crearBossFalso() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- subset minimo de PgBoss (solo send()), mismo criterio que exportacionDatasetJob.test.ts.
    return { send: vi.fn().mockResolvedValue("job-id") } as any;
  }

  it("reencola (via encolarGeneracionExportacion, singletonKey=solicitudId) una fila PROCESANDO cuyo lease ya supero LEASE_TTL_MS", async () => {
    const ahora = new Date("2026-12-06T12:00:00.000Z");
    const iniciadoEnVencido = new Date(ahora.getTime() - LEASE_TTL_MS - 1);
    // El WHERE real (estado=PROCESANDO AND iniciadoEn<=umbral) ya lo aplico
    // la prueba al construir `filasIniciales` -- mismo criterio de
    // simplificacion deliberada que el resto de este archivo (ver
    // crearTxFalso arriba).
    const { tx } = crearTxFalso([
      { id: "p1", estado: "PROCESANDO", objetoStorageKey: null, iniciadoEn: iniciadoEnVencido },
    ]);
    const boss = crearBossFalso();

    const resultado = await reencolarExportacionesConLeaseVencido(tx, boss, {
      ahora: () => ahora,
    });

    expect(resultado).toEqual({ procesadas: 1 });
    expect(boss.send).toHaveBeenCalledWith(
      COLA_GENERACION_EXPORTACION,
      { solicitudId: "p1" },
      expect.objectContaining({ singletonKey: "p1" }),
    );
  });

  it("nunca reencola nada si no hay leases vencidos (el WHERE real de Prisma ya excluyo cualquier lease vigente antes de llegar aqui)", async () => {
    // Ninguna candidata -- igual que si el WHERE real (iniciadoEn<=umbral)
    // ya hubiera filtrado la unica fila PROCESANDO porque su lease sigue
    // vigente (mismo criterio de simplificacion del `tx` falso: ver
    // crearTxFalso arriba, "el llamador ya decidio que es candidato").
    const { tx } = crearTxFalso([]);
    const boss = crearBossFalso();

    const resultado = await reencolarExportacionesConLeaseVencido(tx, boss);

    expect(resultado).toEqual({ procesadas: 0 });
    expect(boss.send).not.toHaveBeenCalled();
  });

  it("#4 (lista de Alex, segunda ronda) un job que encuentra lease vigente (RECLAMADA_POR_OTRO_WORKER) termina siendo recuperable despues del TTL: una fila PROCESANDO vencida se reencola aunque el ultimo resultado conocido haya sido ceder ante un lease vigente", async () => {
    // Simula exactamente el escenario de Alex: un worker vio el lease
    // vigente de otro (RECLAMADA_POR_OTRO_WORKER, nunca toco nada) y el
    // dueno de ese lease luego se colgo sin completar -- el barrido de
    // mantenimiento es la UNICA via de recuperacion, ya que
    // RECLAMADA_POR_OTRO_WORKER completa el job de pg-boss como "exitoso"
    // (nunca programa un reintento).
    const ahora = new Date("2026-12-06T12:00:00.000Z");
    const leaseAbandonado = new Date(ahora.getTime() - LEASE_TTL_MS - 5_000);
    const { tx } = crearTxFalso([
      { id: "solicitud-colgada", estado: "PROCESANDO", objetoStorageKey: null, iniciadoEn: leaseAbandonado },
    ]);
    const boss = crearBossFalso();

    const resultado = await reencolarExportacionesConLeaseVencido(tx, boss, {
      ahora: () => ahora,
    });

    expect(resultado).toEqual({ procesadas: 1 });
    expect(boss.send).toHaveBeenCalledWith(
      COLA_GENERACION_EXPORTACION,
      { solicitudId: "solicitud-colgada" },
      expect.objectContaining({ singletonKey: "solicitud-colgada" }),
    );
  });
});
