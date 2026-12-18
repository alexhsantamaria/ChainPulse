// Pruebas -- generarExportacionSolicitud() con un `tx` falso (subset
// minimo de Prisma usado por la orquestacion: solicitudExportacion
// Investigador.updateMany/findUnique, datasetVersion.findUnique,
// datasetContribution.findMany) y un ClienteAlmacenamientoExportacion
// Memoria real (nunca red) -- mismo criterio que
// construccionDataset.test.ts (fake tx, sin Postgres real).
//
// CORRECCION (ronda de revision de Alex, 2026-12-06): el `tx` falso ahora
// soporta condiciones `where` genericas (incluyendo comparacion exacta
// de `iniciadoEn` por timestamp y `objetoStorageKey`/`not`/`in`) porque
// el protocolo de lease nuevo depende de updates condicionales sobre
// ESOS campos, no solo sobre `estado` -- el `tx` falso anterior solo
// comparaba `id`/`estado` y habria dejado pasar en falso cualquier
// condicion de carrera real. Ademas: LimiteExportacionExcedidoError se
// renombro a ExportacionFallidaTerminalError (cubre tambien el nuevo
// caso "celda no publicable"); se agregan las pruebas de lease (#3-#7
// del documento de correccion de Alex) y se corrige la prueba "#5"
// (fallar cerrado celda a celda ya NO completa con archivo vacio --
// ahora falla TODA la generacion, ver Bloqueo 2).
import { describe, expect, it, beforeEach } from "vitest";
import { ClienteAlmacenamientoExportacionMemoria, construirClaveExportacion } from "../almacenamientoExportacion";
import {
  generarExportacionSolicitud,
  marcarExportacionFallida,
  ExportacionFallidaTerminalError,
  LEASE_TTL_MS,
  FECHA_LEASE_LIBERADO,
} from "../generacionExportacion";

interface SolicitudFalsa {
  id: string;
  estado: string;
  formato: "CSV" | "JSON";
  datasetVersionId: string;
  iniciadoEn: Date | null;
  finalizadoEn: Date | null;
  expiraEn: Date | null;
  objetoStorageKey: string | null;
  errorSanitizado: string | null;
  canceladoEn: Date | null;
  motivoCancelacion: string | null;
  // I6-21 -- opcional; ausente en la mayoria de las pruebas (comportamiento
  // identico al de antes de este campo).
  filtros?: unknown;
}

interface DatasetVersionFalso {
  id: string;
  numero: number;
  estado: string;
  umbralOrganizaciones: number;
}

interface ContribucionFalsa {
  dimension: string;
  sector: string | null;
  pais: string;
  rangoTamano: string | null;
  rolParticipante: string | null;
  tecnologia: string | null;
  periodo: string | null;
  estadoCategoria: string | null;
  orgAnonimaId: string;
  ruleVersion: string;
}

/** Evalua una sola condicion `where` de Prisma contra el valor actual de
 * un campo -- soporta los UNICOS shapes que el codigo real usa:
 * igualdad directa (incluye `null`), `{ in: [...] }`, `{ not: valor }`,
 * e igualdad de `Date` por timestamp (nunca por referencia). Lanza si ve
 * un shape no contemplado -- preferible a dejar pasar en falso una
 * condicion de carrera que la prueba deberia estar verificando. */
function coincideCondicion(condicion: unknown, valorActual: unknown): boolean {
  if (condicion instanceof Date) {
    return valorActual instanceof Date && valorActual.getTime() === condicion.getTime();
  }
  if (condicion !== null && typeof condicion === "object") {
    if ("in" in condicion) {
      return (condicion as { in: unknown[] }).in.includes(valorActual);
    }
    if ("not" in condicion) {
      return valorActual !== (condicion as { not: unknown }).not;
    }
    throw new Error(`tx falso: shape de condicion where no soportado: ${JSON.stringify(condicion)}`);
  }
  return valorActual === condicion;
}

function coincideWhere(where: Record<string, unknown>, solicitud: SolicitudFalsa): boolean {
  for (const [campo, condicion] of Object.entries(where)) {
    if (condicion === undefined) continue;
    const valorActual = (solicitud as unknown as Record<string, unknown>)[campo];
    if (!coincideCondicion(condicion, valorActual)) return false;
  }
  return true;
}

function crearTxFalso(opciones: {
  solicitud: SolicitudFalsa | null;
  datasetVersion: DatasetVersionFalso | null;
  contribuciones: ContribucionFalsa[];
}) {
  const estado: {
    solicitud: SolicitudFalsa | null;
    datasetVersion: DatasetVersionFalso | null;
    ultimoWhereDatasetContribution?: Record<string, unknown>;
  } = { solicitud: opciones.solicitud ? { ...opciones.solicitud } : null, datasetVersion: opciones.datasetVersion };

  const tx = {
    solicitudExportacionInvestigador: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (!estado.solicitud || where.id !== estado.solicitud.id) return { count: 0 };
        if (!coincideWhere(where, estado.solicitud)) return { count: 0 };
        Object.assign(estado.solicitud, data);
        return { count: 1 };
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (!estado.solicitud || where.id !== estado.solicitud.id) return null;
        return { ...estado.solicitud };
      },
    },
    datasetVersion: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (!estado.datasetVersion || where.id !== estado.datasetVersion.id) return null;
        return { ...estado.datasetVersion };
      },
    },
    datasetContribution: {
      // I6-21 -- registra el `where` recibido (estado.ultimoWhereDataset
      // Contribution) para que las pruebas de wiring de filtros puedan
      // inspeccionarlo; sigue devolviendo opciones.contribuciones tal
      // cual (el filtrado REAL ya se prueba a nivel de dominio en
      // construirWhereFiltrosExportacion(), ver solicitudExportacion.test.ts).
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        estado.ultimoWhereDatasetContribution = where;
        return opciones.contribuciones;
      },
    },
  };

  return { tx, estado };
}

function solicitudBase(overrides?: Partial<SolicitudFalsa>): SolicitudFalsa {
  return {
    id: "solicitud1",
    estado: "PENDIENTE",
    formato: "CSV",
    datasetVersionId: "dataset1",
    iniciadoEn: null,
    finalizadoEn: null,
    expiraEn: null,
    objetoStorageKey: null,
    errorSanitizado: null,
    canceladoEn: null,
    motivoCancelacion: null,
    filtros: undefined,
    ...overrides,
  };
}

function datasetVersionBase(overrides?: Partial<DatasetVersionFalso>): DatasetVersionFalso {
  return { id: "dataset1", numero: 7, estado: "PUBLICADO", umbralOrganizaciones: 2, ...overrides };
}

/** 3 organizaciones unicas en una sola (dimension, estadoCategoria,
 * ruleVersion, sector) -- supera umbralOrganizaciones=2 de datasetVersionBase()
 * ya al nivel mas especifico "sector+dimension". */
function contribucionesPublicables(): ContribucionFalsa[] {
  return [
    { dimension: "logistica", sector: "retail", pais: "PE", rangoTamano: null, rolParticipante: null, tecnologia: null, periodo: null, estadoCategoria: "alto", orgAnonimaId: "org-a", ruleVersion: "v1" },
    { dimension: "logistica", sector: "retail", pais: "PE", rangoTamano: null, rolParticipante: null, tecnologia: null, periodo: null, estadoCategoria: "alto", orgAnonimaId: "org-b", ruleVersion: "v1" },
    { dimension: "logistica", sector: "retail", pais: "PE", rangoTamano: null, rolParticipante: null, tecnologia: null, periodo: null, estadoCategoria: "alto", orgAnonimaId: "org-c", ruleVersion: "v1" },
  ];
}

/** Una identidad publicable (logistica, 3 orgs) + una identidad que
 * NUNCA alcanza el umbral, ni siquiera generalizada (riesgo, 1 org) --
 * usada para probar que una sola celda no publicable hace fallar TODA la
 * exportacion (Bloqueo 2), nunca solo esa celda. */
function contribucionesConUnaIdentidadNoPublicable(): ContribucionFalsa[] {
  return [
    ...contribucionesPublicables(),
    { dimension: "riesgo", sector: "manufactura", pais: "PE", rangoTamano: null, rolParticipante: null, tecnologia: null, periodo: null, estadoCategoria: "bajo", orgAnonimaId: "org-x", ruleVersion: "v1" },
  ];
}

let ahoraFija: Date;
beforeEach(() => {
  ahoraFija = new Date("2026-12-06T10:00:00.000Z");
});

describe("generarExportacionSolicitud", () => {
  it("#7 PENDIENTE -> PROCESANDO -> COMPLETADA: sube el objeto y completa con expiraEn=finalizadoEn+24h", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
    expect(estado.solicitud?.finalizadoEn).toEqual(ahoraFija);
    expect(estado.solicitud?.expiraEn).toEqual(new Date(ahoraFija.getTime() + 24 * 60 * 60 * 1000));
    const claveEsperada = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    expect(estado.solicitud?.objetoStorageKey).toBe(claveEsperada);
    // #8: COMPLETADA exige objeto confirmado.
    expect(await almacenamiento.existe(claveEsperada)).toBe(true);
  });

  it("#6/#26 dataset retirado (o nunca publicado) antes de empezar -> CANCELADA_POR_RETIRO, nunca genera archivo", async () => {
    for (const estadoDataset of ["RETIRADO", "BORRADOR"]) {
      const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
      const { tx, estado } = crearTxFalso({
        solicitud: solicitudBase({ id: `s${estadoDataset}` }),
        datasetVersion: datasetVersionBase({ estado: estadoDataset }),
        contribuciones: contribucionesPublicables(),
      });

      const resultado = await generarExportacionSolicitud(tx, almacenamiento, `s${estadoDataset}`, { ahora: () => ahoraFija });

      expect(resultado).toEqual({ ok: true, accion: "CANCELADA_POR_RETIRO" });
      expect(estado.solicitud?.estado).toBe("CANCELADA");
      expect(estado.solicitud?.motivoCancelacion).toBe("DATASET_RETIRADO");
      expect(almacenamiento.cantidadObjetos()).toBe(0);
    }
  });

  it("#13 dos workers / solicitud ya terminal -> NO_OP, no genera ni sube nada de nuevo", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx } = crearTxFalso({
      solicitud: solicitudBase({ estado: "COMPLETADA" }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "NO_OP" });
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("#9 formato corrupto -> marca FALLIDA y lanza ExportacionFallidaTerminalError, nunca sube nada", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- simula un valor corrupto a nivel de driver, fuera del enum Prisma.
      solicitud: solicitudBase({ formato: "XML" as any }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    await expect(generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija })).rejects.toThrow(
      ExportacionFallidaTerminalError,
    );

    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(estado.solicitud?.errorSanitizado).toBeTruthy();
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("#25 excede el limite de bytes -> FALLIDA, nunca sube nada parcial", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    await expect(
      generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija, maxBytesArchivo: 1 }),
    ).rejects.toThrow(ExportacionFallidaTerminalError);

    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("#25b excede el limite de filas -> FALLIDA, nunca sube nada parcial", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    await expect(
      generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija, maxFilas: 0 }),
    ).rejects.toThrow(ExportacionFallidaTerminalError);

    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("#2 (CORRECCION 2026-12-06, Bloqueo 2) una sola identidad no publicable hace fallar TODA la exportacion, nunca sube las celdas validas", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesConUnaIdentidadNoPublicable(),
    });

    await expect(
      generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija }),
    ).rejects.toThrow(ExportacionFallidaTerminalError);

    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(estado.solicitud?.errorSanitizado).toBeTruthy();
    // Ninguna fila -- ni siquiera la celda "logistica" que si era publicable.
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("#5 (CORRECCION 2026-12-06) ninguna contribucion alcanza el umbral -> ya NO completa con archivo vacio: falla TODA la generacion (antes del Bloqueo 2 esto se completaba silenciosamente)", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase({ umbralOrganizaciones: 20 }),
      contribuciones: [
        { dimension: "logistica", sector: "retail", pais: "PE", rangoTamano: null, rolParticipante: null, tecnologia: null, periodo: null, estadoCategoria: "alto", orgAnonimaId: "org-a", ruleVersion: "v1" },
      ],
    });

    await expect(
      generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija }),
    ).rejects.toThrow(ExportacionFallidaTerminalError);

    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(almacenamiento.cantidadObjetos()).toBe(0);
  });

  it("dataset SIN ninguna contribucion (nunca hubo una identidad que fallara) -> SI completa con un archivo vacio -- distinto del caso anterior", async () => {
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase({ umbralOrganizaciones: 20 }),
      contribuciones: [],
    });

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "COMPLETADA" });
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    const objeto = almacenamiento.leerParaPrueba(clave);
    expect(objeto).toBeDefined();
    expect(objeto?.contenido.toString("utf8").trim()).toBe(
      ["datasetVersion", "dimension", "sector", "pais", "rangoTamano", "rolParticipante", "tecnologia", "periodo", "nivelGeneralizacion", "estadoCategoria", "totalContribuciones", "totalOrganizaciones", "ruleVersion"].join(","),
    );
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
  });

  it("#10 fallo de R2 al subir -> propaga el error, libera el lease (iniciadoEn pasa al sentinela de lease liberado) y NUNCA marca COMPLETADA", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoQueFalla = {
      subir: async () => {
        throw new Error("R2 no disponible");
      },
      existe: async () => false,
      eliminar: async () => {},
    };

    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFalla, "solicitud1", { ahora: () => ahoraFija }),
    ).rejects.toThrow("R2 no disponible");

    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.objetoStorageKey).toBeNull();
    // El lease se libero (sentinela muy antiguo, NUNCA null -- el CHECK
    // de PR5b prohibe iniciadoEn=null mientras estado=PROCESANDO).
    expect(estado.solicitud?.iniciadoEn).toEqual(new Date(0));
  });

  it("#6 (lista de Alex) tras un fallo transitorio con el lease liberado, un reintento posterior con almacenamiento funcional SI completa", async () => {
    const { tx, estado } = crearTxFalso({
      // El lease ya quedo liberado (sentinela epoch) por un intento previo fallido --
      // ver prueba anterior ("#10"). Esto es, por diseno, trivialmente "vencido".
      solicitud: solicitudBase({ estado: "PROCESANDO", iniciadoEn: new Date(0) }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
    expect(almacenamiento.cantidadObjetos()).toBe(1);
  });

  it("#12 reintento del MISMO job (solicitud sigue en PROCESANDO con un lease ya vencido): el segundo intento sobrescribe la MISMA clave, no duplica objeto", async () => {
    const { tx, estado } = crearTxFalso({
      // Lease vencido (older que LEASE_TTL_MS respecto de ahoraFija) --
      // simula un intento previo que ya reclamo pero no termino y cuyo
      // lease ya expiro.
      solicitud: solicitudBase({ estado: "PROCESANDO", iniciadoEn: new Date(ahoraFija.getTime() - LEASE_TTL_MS - 1000) }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const r1 = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });
    expect(r1).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(almacenamiento.cantidadObjetos()).toBe(1);

    // Simula pg-boss reintentando el MISMO job tras, p.ej., un fallo de
    // red al hacer boss.complete() -- la solicitud vuelve a PROCESANDO
    // con un lease ya vencido (nunca se re-crea desde PENDIENTE) y se
    // re-ejecuta.
    estado.solicitud!.estado = "PROCESANDO";
    estado.solicitud!.iniciadoEn = new Date(ahoraFija.getTime() - LEASE_TTL_MS - 1000);
    estado.solicitud!.objetoStorageKey = null;

    const r2 = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });
    expect(r2).toEqual({ ok: true, accion: "COMPLETADA" });
    // Misma clave determinista -- Map.set sobrescribe, nunca un segundo objeto.
    expect(almacenamiento.cantidadObjetos()).toBe(1);
  });

  it("#4 (lista de Alex) un lease VIGENTE (no vencido) no puede reclamarse: RECLAMADA_POR_OTRO_WORKER, nunca toca almacenamiento ni cambia el lease", async () => {
    const iniciadoEnOriginal = new Date(ahoraFija.getTime() - (LEASE_TTL_MS - 1000)); // vigente por 1s mas.
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ estado: "PROCESANDO", iniciadoEn: iniciadoEnOriginal }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" });
    expect(almacenamiento.cantidadObjetos()).toBe(0);
    // El lease NUNCA se toca cuando otro worker lo tiene vigente.
    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(iniciadoEnOriginal);
  });

  it("#5 (lista de Alex) un lease VENCIDO puede recuperarse: reclama, regenera y completa normalmente", async () => {
    const iniciadoEnVencido = new Date(ahoraFija.getTime() - LEASE_TTL_MS - 1); // justo vencido.
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ estado: "PROCESANDO", iniciadoEn: iniciadoEnVencido }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
    expect(almacenamiento.cantidadObjetos()).toBe(1);
  });

  it("#3 (lista de Alex) dos workers concurrentes: mientras el primero sube el objeto con un lease vigente, el segundo nunca lo toca ni lo reclama -- solo el primero completa", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoReentrante = new ClienteAlmacenamientoExportacionMemoria();
    let resultadoSegundoWorker: unknown;
    const subirOriginal = almacenamientoReentrante.subir.bind(almacenamientoReentrante);
    almacenamientoReentrante.subir = async (clave, contenido, contentType) => {
      // Justo mientras el PRIMER worker esta "en vuelo" subiendo (ya
      // reclamo el lease arriba, en el paso 1), un SEGUNDO worker intenta
      // procesar la MISMA solicitud -- debe ver el lease vigente del
      // primero y nunca tocar almacenamiento.
      resultadoSegundoWorker = await generarExportacionSolicitud(tx, almacenamientoReentrante, "solicitud1", {
        ahora: () => ahoraFija,
      });
      await subirOriginal(clave, contenido, contentType);
    };

    const resultadoPrimerWorker = await generarExportacionSolicitud(tx, almacenamientoReentrante, "solicitud1", {
      ahora: () => ahoraFija,
    });

    expect(resultadoSegundoWorker).toEqual({ ok: true, accion: "RECLAMADA_POR_OTRO_WORKER" });
    expect(resultadoPrimerWorker).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
    // Exactamente UN objeto -- el perdedor nunca subio ni elimino nada.
    expect(almacenamientoReentrante.cantidadObjetos()).toBe(1);
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    expect(await almacenamientoReentrante.existe(clave)).toBe(true);
  });

  it("#14/#15 cancelacion (o retiro) gana la carrera DESPUES de subir y la eliminacion del objeto TIENE EXITO: no marca COMPLETADA, elimina el objeto, limpia la referencia, conserva el estado terminal que ya gano", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    // Almacenamiento real de memoria, pero cuyo subir() simula que, justo
    // mientras la red estaba en vuelo, otro proceso (cancelacion del
    // investigador o el lote de retiro) ya transiciono la solicitud a un
    // estado terminal -- la condicion WHERE estado=PROCESANDO del update
    // final fallara por eso, exactamente como en produccion.
    const almacenamientoConCarrera = new ClienteAlmacenamientoExportacionMemoria();
    const subirOriginal = almacenamientoConCarrera.subir.bind(almacenamientoConCarrera);
    almacenamientoConCarrera.subir = async (clave, contenido, contentType) => {
      await subirOriginal(clave, contenido, contentType);
      estado.solicitud!.estado = "CANCELADA";
      estado.solicitud!.canceladoEn = ahoraFija;
      estado.solicitud!.motivoCancelacion = "SOLICITADA_POR_INVESTIGADOR";
    };

    const resultado = await generarExportacionSolicitud(tx, almacenamientoConCarrera, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "CANCELACION_GANO_CARRERA" });
    expect(estado.solicitud?.estado).toBe("CANCELADA");
    expect(estado.solicitud?.motivoCancelacion).toBe("SOLICITADA_POR_INVESTIGADOR");
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    expect(await almacenamientoConCarrera.existe(clave)).toBe(false);
    // Eliminacion confirmada -- la referencia recuperable se limpio.
    expect(estado.solicitud?.objetoStorageKey).toBeNull();
  });

  it("#7 (lista de Alex, CORRECCION 2026-12-06) cancelacion gana la carrera DESPUES de subir y la eliminacion del objeto FALLA: la clave queda persistida en la fila CANCELADA (referencia recuperable), nunca se pierde el objeto huerfano", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoBase = new ClienteAlmacenamientoExportacionMemoria();
    const subirOriginal = almacenamientoBase.subir.bind(almacenamientoBase);
    const almacenamientoConCarreraYFalloDeEliminacion = {
      subir: async (clave: string, contenido: Buffer, contentType: string) => {
        await subirOriginal(clave, contenido, contentType);
        estado.solicitud!.estado = "CANCELADA";
        estado.solicitud!.canceladoEn = ahoraFija;
        estado.solicitud!.motivoCancelacion = "SOLICITADA_POR_INVESTIGADOR";
      },
      existe: almacenamientoBase.existe.bind(almacenamientoBase),
      eliminar: async () => {
        throw new Error("R2 no disponible justo al eliminar");
      },
    };

    const resultado = await generarExportacionSolicitud(
      tx,
      almacenamientoConCarreraYFalloDeEliminacion,
      "solicitud1",
      { ahora: () => ahoraFija },
    );

    expect(resultado).toEqual({ ok: true, accion: "CANCELACION_GANO_CARRERA" });
    expect(estado.solicitud?.estado).toBe("CANCELADA");
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    // La eliminacion fallo -- el objeto SIGUE existiendo en R2, pero la
    // fila CANCELADA conserva su clave como referencia recuperable (la
    // limpieza de mantenimiento, exportacionMantenimiento.test.ts, la
    // retoma despues) -- nunca queda huerfana sin ninguna referencia.
    expect(await almacenamientoBase.existe(clave)).toBe(true);
    expect(estado.solicitud?.objetoStorageKey).toBe(clave);
  });

  it("formato JSON produce la forma cerrada version 1 con las mismas celdas", async () => {
    const { tx } = crearTxFalso({
      solicitud: solicitudBase({ formato: "JSON" }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    const clave = construirClaveExportacion("dataset1", "solicitud1", "JSON");
    const objeto = almacenamiento.leerParaPrueba(clave);
    const payload = JSON.parse(objeto!.contenido.toString("utf8"));
    expect(payload.version).toBe(1);
    expect(payload.datasetVersion).toBe(7);
    expect(payload.filas).toHaveLength(1);
    expect(payload.filas[0]).toEqual({
      datasetVersion: 7,
      dimension: "logistica",
      sector: "retail",
      pais: "PE",
      rangoTamano: null,
      rolParticipante: null,
      tecnologia: null,
      periodo: null,
      nivelGeneralizacion: "sector+pais+tamano+rol+tecnologia+periodo",
      estadoCategoria: "alto",
      totalContribuciones: 3,
      totalOrganizaciones: 3,
      ruleVersion: "v1",
    });
  });
});

describe("CORRECCION 2 (segunda ronda de revision de Alex, 2026-12-06) -- fencing del lease por iniciadoEn=leasePropio en CADA transicion", () => {
  it("#1+#2 (lista de Alex) A reclama; su lease vence MIENTRAS sube el objeto; B reclama el lease vencido y completa; cuando A intenta completar, su CAS fenced pierde: A NO completa ni elimina el objeto de B", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    // Reloj compartido -- A y B leen el MISMO reloj mutable, que se
    // adelanta justo cuando A esta "en vuelo" subiendo (simulando que,
    // mientras tanto, paso tiempo real suficiente para que CUALQUIERA que
    // mire el lease de A ahora lo vea vencido -- exactamente el
    // contraejemplo de Alex: "A reclama; vence; B reclama").
    let relojActual = ahoraFija;
    const almacenamientoCompartido = new ClienteAlmacenamientoExportacionMemoria();
    let huboReentrancia = false;
    let resultadoB: unknown;
    const subirOriginal = almacenamientoCompartido.subir.bind(almacenamientoCompartido);
    almacenamientoCompartido.subir = async (clave, contenido, contentType) => {
      if (!huboReentrancia) {
        huboReentrancia = true;
        relojActual = new Date(relojActual.getTime() + LEASE_TTL_MS + 1_000);
        resultadoB = await generarExportacionSolicitud(tx, almacenamientoCompartido, "solicitud1", {
          ahora: () => relojActual,
        });
      }
      await subirOriginal(clave, contenido, contentType);
    };

    const resultadoA = await generarExportacionSolicitud(tx, almacenamientoCompartido, "solicitud1", {
      ahora: () => relojActual,
    });

    // Paso 4 del contraejemplo: B reclamo el lease vencido de A y completo
    // normalmente -- su propia transicion SI esta fenced por SU lease.
    expect(resultadoB).toEqual({ ok: true, accion: "COMPLETADA" });
    // Paso 5 del contraejemplo (el bug real, YA CORREGIDO): el UPDATE final
    // de A ahora SI filtra por iniciadoEn=leasePropio (no solo por
    // estado=PROCESANDO) -- pierde el CAS, nunca completa.
    expect(resultadoA).toEqual({ ok: true, accion: "COMPLETADA_POR_OTRO_WORKER" });
    expect(estado.solicitud?.estado).toBe("COMPLETADA");
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    // Paso 6 del contraejemplo (la consecuencia real, YA CORREGIDA): A
    // NUNCA elimina el objeto de B -- resolverPerdidaDeCarreraFinal() vio
    // estado=COMPLETADA y ni siquiera intento tocar almacenamiento.
    expect(estado.solicitud?.objetoStorageKey).toBe(clave);
    expect(await almacenamientoCompartido.existe(clave)).toBe(true);
    expect(almacenamientoCompartido.cantidadObjetos()).toBe(1);
  });

  it("marcarExportacionFallida esta fenced por iniciadoEnEsperado: si el lease ya es de otro worker, cede sin marcar nada (nunca afecta su ejecucion)", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ estado: "PROCESANDO", iniciadoEn: FECHA_LEASE_LIBERADO }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    // Caso 1: el lease observado SI coincide con el esperado (el sentinela
    // que este mismo intento dejo al liberar su lease) -- marca FALLIDA.
    const r1 = await marcarExportacionFallida(tx, "solicitud1", "fallo transitorio agotado", ahoraFija, {
      iniciadoEnEsperado: FECHA_LEASE_LIBERADO,
    });
    expect(r1).toEqual({ marcada: true });
    expect(estado.solicitud?.estado).toBe("FALLIDA");

    // Caso 2 (#3 de la lista de Alex): la fila vuelve a PROCESANDO con el
    // lease de OTRO worker (B, que reclamo el lease vencido despues de que
    // A lo libero) -- el mismo fencing por el sentinela YA NO coincide: la
    // funcion debe ceder sin marcar nada ni afectar la ejecucion de B.
    estado.solicitud!.estado = "PROCESANDO";
    estado.solicitud!.iniciadoEn = new Date(ahoraFija.getTime() + 1_000); // lease de B.
    estado.solicitud!.errorSanitizado = null;
    estado.solicitud!.finalizadoEn = null;

    const r2 = await marcarExportacionFallida(
      tx,
      "solicitud1",
      "fallo transitorio agotado (intento de A, ya desactualizado)",
      ahoraFija,
      { iniciadoEnEsperado: FECHA_LEASE_LIBERADO },
    );
    expect(r2).toEqual({ marcada: false });
    // La ejecucion de B sigue intacta -- nunca se marco FALLIDA por encima.
    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(new Date(ahoraFija.getTime() + 1_000));
  });

  it("#5 (lista de Alex, segunda ronda) regresion: cancelacion real DESPUES de subir sigue limpiando (o dejando una referencia recuperable) bajo la nueva resolverPerdidaDeCarreraFinal/liberarObjetoTrasCarreraPerdida", async () => {
    // Mismo escenario que las pruebas "#14/#15" y "#7 (lista de Alex)" de
    // arriba (ya existian antes de esta segunda ronda) -- se repiten aqui,
    // agrupadas bajo el describe de la segunda correccion, como
    // confirmacion EXPLICITA de que la reestructuracion de esta ronda
    // (resolverPerdidaDeCarreraFinal + liberarObjetoTrasCarreraPerdida con
    // estadoTerminalObservado) preserva ambos sub-casos.
    const casoEliminacionExitosa = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoConCarrera = new ClienteAlmacenamientoExportacionMemoria();
    const subirOriginal = almacenamientoConCarrera.subir.bind(almacenamientoConCarrera);
    almacenamientoConCarrera.subir = async (clave, contenido, contentType) => {
      await subirOriginal(clave, contenido, contentType);
      casoEliminacionExitosa.estado.solicitud!.estado = "CANCELADA";
      casoEliminacionExitosa.estado.solicitud!.canceladoEn = ahoraFija;
      casoEliminacionExitosa.estado.solicitud!.motivoCancelacion = "SOLICITADA_POR_INVESTIGADOR";
    };

    const resultado1 = await generarExportacionSolicitud(casoEliminacionExitosa.tx, almacenamientoConCarrera, "solicitud1", {
      ahora: () => ahoraFija,
    });

    expect(resultado1).toEqual({ ok: true, accion: "CANCELACION_GANO_CARRERA" });
    const clave = construirClaveExportacion("dataset1", "solicitud1", "CSV");
    expect(await almacenamientoConCarrera.existe(clave)).toBe(false);
    expect(casoEliminacionExitosa.estado.solicitud?.objetoStorageKey).toBeNull();

    const casoEliminacionFalla = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoBase = new ClienteAlmacenamientoExportacionMemoria();
    const subirOriginal2 = almacenamientoBase.subir.bind(almacenamientoBase);
    const almacenamientoConCarreraYFalloDeEliminacion = {
      subir: async (claveSubida: string, contenido: Buffer, contentType: string) => {
        await subirOriginal2(claveSubida, contenido, contentType);
        casoEliminacionFalla.estado.solicitud!.estado = "CANCELADA";
        casoEliminacionFalla.estado.solicitud!.canceladoEn = ahoraFija;
        casoEliminacionFalla.estado.solicitud!.motivoCancelacion = "SOLICITADA_POR_INVESTIGADOR";
      },
      existe: almacenamientoBase.existe.bind(almacenamientoBase),
      eliminar: async () => {
        throw new Error("R2 no disponible justo al eliminar");
      },
    };

    const resultado2 = await generarExportacionSolicitud(
      casoEliminacionFalla.tx,
      almacenamientoConCarreraYFalloDeEliminacion,
      "solicitud1",
      { ahora: () => ahoraFija },
    );

    expect(resultado2).toEqual({ ok: true, accion: "CANCELACION_GANO_CARRERA" });
    expect(await almacenamientoBase.existe(clave)).toBe(true);
    // La referencia queda persistida y recuperable -- exportacionMantenimiento
    // la retoma (limpiarObjetosExportacionCancelada), nunca se pierde el
    // objeto huerfano.
    expect(casoEliminacionFalla.estado.solicitud?.objetoStorageKey).toBe(clave);
  });
});

describe("CORRECCION 3 (tercera ronda de revision de Alex, 2026-12-06) -- el marcado FALLIDA del ultimo intento ya NO depende de un sentinela compartido", () => {
  it("esUltimoIntento=true + fallo transitorio: marca FALLIDA aqui mismo, fenced por leasePropio (nunca libera el lease)", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoQueFalla = {
      subir: async () => {
        throw new Error("timeout de red hacia R2 (ultimo intento)");
      },
      existe: async () => false,
      eliminar: async () => {},
    };

    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFalla, "solicitud1", {
        ahora: () => ahoraFija,
        esUltimoIntento: true,
      }),
    ).rejects.toThrow("timeout de red hacia R2 (ultimo intento)");

    // Marcada FALLIDA DENTRO de la misma llamada -- nunca liberada (la
    // fila ya salio de PROCESANDO, asi que no hay nada que liberar).
    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(estado.solicitud?.errorSanitizado).toContain("timeout de red hacia R2");
    expect(estado.solicitud?.iniciadoEn).not.toEqual(FECHA_LEASE_LIBERADO);
  });

  it("esUltimoIntento=false (o ausente, el valor por defecto) + fallo transitorio: SIGUE liberando el lease como antes, nunca marca FALLIDA", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamientoQueFalla = {
      subir: async () => {
        throw new Error("conexion caida (intento intermedio)");
      },
      existe: async () => false,
      eliminar: async () => {},
    };

    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFalla, "solicitud1", { ahora: () => ahoraFija }),
    ).rejects.toThrow("conexion caida (intento intermedio)");

    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(FECHA_LEASE_LIBERADO);
  });

  it("(prueba exacta pedida por Alex) A reclama y libera; B reclama y libera AL MISMO sentinela compartido; un marcado tardio fenced por ese sentinela coincidiria indebidamente -- pero fenced por el leasePropio REAL y exclusivo de A, la fila no cambia; si en cambio B SI corresponde a su ultimo intento, B si puede marcarla (fenced por su propio lease)", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });

    // Paso 1: A reclama y, como NO es su ultimo intento, libera (nunca
    // marca FALLIDA). Capturamos el `leasePropio` EXACTO que A reclamo
    // (leyendo `iniciadoEn` justo antes de que A falle, dentro de su
    // propio `subir()`) -- es el UNICO valor valido para fencear "la
    // ejecucion especifica de A", a diferencia del sentinela compartido
    // que su liberacion escribira despues.
    let leasePropioA: Date | undefined;
    const almacenamientoQueFallaA = {
      subir: async () => {
        leasePropioA = estado.solicitud!.iniciadoEn as Date;
        throw new Error("fallo transitorio de A");
      },
      existe: async () => false,
      eliminar: async () => {},
    };
    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFallaA, "solicitud1", {
        ahora: () => ahoraFija,
        esUltimoIntento: false,
      }),
    ).rejects.toThrow("fallo transitorio de A");
    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(FECHA_LEASE_LIBERADO);
    expect(leasePropioA).toBeDefined();

    // Paso 2: B reclama el lease ya liberado de A (FECHA_LEASE_LIBERADO
    // siempre luce "vencido") y, como TAMPOCO es su ultimo intento,
    // TAMBIEN libera -- escribiendo el MISMO valor compartido que A
    // escribio en el paso 1. Esto es exactamente lo que Alex senalo: dos
    // liberaciones de DOS workers distintos, indistinguibles por VALOR.
    const almacenamientoQueFallaB = {
      subir: async () => {
        throw new Error("fallo transitorio de B");
      },
      existe: async () => false,
      eliminar: async () => {},
    };
    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFallaB, "solicitud1", {
        ahora: () => ahoraFija,
        esUltimoIntento: false,
      }),
    ).rejects.toThrow("fallo transitorio de B");
    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(FECHA_LEASE_LIBERADO);

    // Paso 3: "el wrapper tardio de A" -- simulado llamando DIRECTAMENTE
    // a marcarExportacionFallida() con el `leasePropio` REAL de A
    // (capturado en el paso 1), nunca con el sentinela compartido (asi es
    // exactamente como la correccion de esta ronda invoca la funcion
    // ahora, desde dentro de generarExportacionSolicitud -- ver
    // generacionExportacion.ts). Como la fila ya no tiene ese valor
    // especifico (B la reclamo y libero despues), el fencing falla de
    // forma segura.
    const resultadoTardioDeA = await marcarExportacionFallida(
      tx,
      "solicitud1",
      "fallo transitorio de A (tardio, ya no es el dueno)",
      ahoraFija,
      { iniciadoEnEsperado: leasePropioA! },
    );
    expect(resultadoTardioDeA).toEqual({ marcada: false });
    // Paso 4: la fila no cambia -- sigue PROCESANDO con el lease liberado
    // por B, nunca marcada FALLIDA por A.
    expect(estado.solicitud?.estado).toBe("PROCESANDO");
    expect(estado.solicitud?.iniciadoEn).toEqual(FECHA_LEASE_LIBERADO);

    // Paso 5: si el intento de B SI corresponde a su ultimo intento
    // permitido, B (reclamando el lease ya liberado, con SU PROPIO
    // leasePropio recien capturado por esta misma llamada) SI puede
    // marcar FALLIDA -- fenced por su propio lease, nunca por el
    // sentinela compartido.
    const almacenamientoQueFallaUltimoDeB = {
      subir: async () => {
        throw new Error("fallo transitorio final de B");
      },
      existe: async () => false,
      eliminar: async () => {},
    };
    await expect(
      generarExportacionSolicitud(tx, almacenamientoQueFallaUltimoDeB, "solicitud1", {
        ahora: () => ahoraFija,
        esUltimoIntento: true,
      }),
    ).rejects.toThrow("fallo transitorio final de B");
    expect(estado.solicitud?.estado).toBe("FALLIDA");
    expect(estado.solicitud?.errorSanitizado).toContain("fallo transitorio final de B");
  });
});

// I6-21 -- los filtros persistidos en la solicitud se traducen al WHERE
// real de datasetContribution.findMany().
describe("I6-21 -- filtros reales en la generacion de la exportacion", () => {
  it("sin filtros en la solicitud, el WHERE es solo { datasetVersionId } (comportamiento identico al de antes de I6-21)", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase(),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(estado.ultimoWhereDatasetContribution).toEqual({ datasetVersionId: "dataset1" });
  });

  it("con filtros persistidos, el WHERE combina datasetVersionId + los filtros normalizados", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ filtros: { pais: ["Peru", "Colombia"], sector: ["Manufactura"] } }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(estado.ultimoWhereDatasetContribution).toEqual({
      datasetVersionId: "dataset1",
      pais: { in: ["Colombia", "Peru"] },
      sector: { in: ["Manufactura"] },
    });
  });

  it("con periodo (desde/hasta) persistido, el WHERE agrega createdAt.gte/lte en limites de dia calendario UTC", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ filtros: { desde: "2026-01-01", hasta: "2026-01-31" } }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(estado.ultimoWhereDatasetContribution).toEqual({
      datasetVersionId: "dataset1",
      createdAt: { gte: new Date("2026-01-01T00:00:00.000Z"), lte: new Date("2026-01-31T23:59:59.999Z") },
    });
  });

  it("un valor corrupto en la columna filtros (forma inesperada) degrada a 'sin filtro' en vez de romper el job (los filtros no son una frontera de seguridad)", async () => {
    const { tx, estado } = crearTxFalso({
      solicitud: solicitudBase({ filtros: "esto-no-deberia-estar-aqui" }),
      datasetVersion: datasetVersionBase(),
      contribuciones: contribucionesPublicables(),
    });
    const almacenamiento = new ClienteAlmacenamientoExportacionMemoria();

    const resultado = await generarExportacionSolicitud(tx, almacenamiento, "solicitud1", { ahora: () => ahoraFija });

    expect(resultado).toEqual({ ok: true, accion: "COMPLETADA" });
    expect(estado.ultimoWhereDatasetContribution).toEqual({ datasetVersionId: "dataset1" });
  });
});
