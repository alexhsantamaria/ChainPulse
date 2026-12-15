// Pruebas -- construirCeldasExportables()/generarCsvExportacion()/
// generarJsonExportacion() (Incremento 6, PR7). Dominio puro, sin mocks
// de infraestructura. Cubre las pruebas obligatorias #1-#5 del contrato
// de PR7, la correccion de Alex (2026-12-06): construirCeldasExportables
// ahora devuelve un resultado discriminado -- `{ ok: true, celdas }` o
// `{ ok: false }` -- y falla TODO el archivo (nunca una celda sola) si
// cualquier identidad no es publicable ni siquiera al nivel mas general;
// y la ampliacion 2026-12-15 (I6-14/I6-21/I6-23) de la cascada de 2 a 6
// niveles (pais/rangoTamano/rolParticipante/tecnologia/periodo), incluida
// la prueba explicita de que el nivel final "dimension" (el unico que
// existia antes de esta ampliacion) sigue siendo alcanzable exactamente
// igual que antes -- ninguna exportacion que publicaba antes deja de
// publicar ahora.
import { describe, expect, it } from "vitest";
import {
  construirCeldasExportables,
  generarCsvExportacion,
  generarJsonExportacion,
  type CeldaExportable,
  type ContribucionParaExportar,
} from "../exportacionDataset";

function contribucion(
  overrides: Partial<ContribucionParaExportar> & { orgAnonimaId: string },
): ContribucionParaExportar {
  return {
    dimension: "CRITICIDAD",
    sector: "MANUFACTURA",
    pais: "PE",
    rangoTamano: null,
    rolParticipante: null,
    tecnologia: null,
    periodo: null,
    estadoCategoria: "ALTO",
    ruleVersion: "kpi-engine-v1",
    ...overrides,
  };
}

function organizacionesUnicas(n: number, prefijo: string): ContribucionParaExportar[] {
  return Array.from({ length: n }, (_, i) => contribucion({ orgAnonimaId: `${prefijo}-${i}` }));
}

/** Helper de pruebas -- llama a construirCeldasExportables() y afirma
 * que el resultado fue publicable (ok:true), devolviendo las celdas
 * directamente para no repetir el discriminante en cada prueba. */
function celdasOk(
  contribuciones: readonly ContribucionParaExportar[],
  numeroVersion: number,
  umbral: number,
): readonly CeldaExportable[] {
  const resultado = construirCeldasExportables(contribuciones, numeroVersion, umbral);
  if (!resultado.ok) {
    throw new Error("Se esperaba un resultado publicable (ok:true) pero construirCeldasExportables devolvio ok:false");
  }
  return resultado.celdas;
}

describe("construirCeldasExportables -- prueba #5 (generalizacion/supresion)", () => {
  it("una celda con las 6 dimensiones de filtro ya alcanza el umbral y se exporta sin generalizar", () => {
    const datos = organizacionesUnicas(20, "org");
    const celdas = celdasOk(datos, 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      datasetVersion: 3,
      dimension: "CRITICIDAD",
      sector: "MANUFACTURA",
      pais: "PE",
      rangoTamano: null,
      rolParticipante: null,
      tecnologia: null,
      periodo: null,
      nivelGeneralizacion: "sector+pais+tamano+rol+tecnologia+periodo",
      estadoCategoria: "ALTO",
      totalContribuciones: 20,
      totalOrganizaciones: 20,
      ruleVersion: "kpi-engine-v1",
    });
  });

  it("dos sectores que individualmente no alcanzan el umbral, pero comparten pais, se generalizan a una celda por pais (nunca hace falta llegar a 'dimension')", () => {
    const sectorA = Array.from({ length: 12 }, (_, i) =>
      contribucion({ orgAnonimaId: `a-${i}`, sector: "MANUFACTURA" }),
    );
    const sectorB = Array.from({ length: 10 }, (_, i) =>
      contribucion({ orgAnonimaId: `b-${i}`, sector: "RETAIL" }),
    );
    const celdas = celdasOk([...sectorA, ...sectorB], 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      dimension: "CRITICIDAD",
      sector: null,
      pais: "PE",
      nivelGeneralizacion: "pais",
      totalContribuciones: 22,
      totalOrganizaciones: 22,
    });
  });

  it("dos paises distintos (ademas de sectores distintos) fuerzan la cascada hasta el nivel final 'dimension' -- el mismo nivel que ya existia antes de esta ampliacion", () => {
    const grupoPE = Array.from({ length: 12 }, (_, i) =>
      contribucion({ orgAnonimaId: `pe-${i}`, sector: "MANUFACTURA", pais: "PE" }),
    );
    const grupoCL = Array.from({ length: 10 }, (_, i) =>
      contribucion({ orgAnonimaId: `cl-${i}`, sector: "RETAIL", pais: "CL" }),
    );
    const celdas = celdasOk([...grupoPE, ...grupoCL], 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      dimension: "CRITICIDAD",
      sector: null,
      pais: null,
      rangoTamano: null,
      rolParticipante: null,
      tecnologia: null,
      periodo: null,
      nivelGeneralizacion: "dimension",
      totalContribuciones: 22,
      totalOrganizaciones: 22,
    });
  });

  it("tecnologia y periodo se sueltan juntas primero -- dos tecnologias distintas con el mismo sector/pais/tamano/rol se generalizan a 'sector+pais+tamano+rol'", () => {
    const sap = Array.from({ length: 12 }, (_, i) =>
      contribucion({ orgAnonimaId: `sap-${i}`, rangoTamano: "PEQUENA", rolParticipante: "PROVEEDOR", tecnologia: "sap_erp", periodo: "2026-T1" }),
    );
    const excel = Array.from({ length: 10 }, (_, i) =>
      contribucion({ orgAnonimaId: `excel-${i}`, rangoTamano: "PEQUENA", rolParticipante: "PROVEEDOR", tecnologia: "excel", periodo: "2026-T2" }),
    );
    const celdas = celdasOk([...sap, ...excel], 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      sector: "MANUFACTURA",
      pais: "PE",
      rangoTamano: "PEQUENA",
      rolParticipante: "PROVEEDOR",
      tecnologia: null,
      periodo: null,
      nivelGeneralizacion: "sector+pais+tamano+rol",
      totalContribuciones: 22,
      totalOrganizaciones: 22,
    });
  });

  it("rolParticipante se suelta en el siguiente nivel si dos roles distintos no alcanzan por separado", () => {
    const proveedor = Array.from({ length: 12 }, (_, i) =>
      contribucion({ orgAnonimaId: `prov-${i}`, rangoTamano: "PEQUENA", rolParticipante: "PROVEEDOR" }),
    );
    const comprador = Array.from({ length: 10 }, (_, i) =>
      contribucion({ orgAnonimaId: `comp-${i}`, rangoTamano: "PEQUENA", rolParticipante: "COMPRADOR" }),
    );
    const celdas = celdasOk([...proveedor, ...comprador], 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      sector: "MANUFACTURA",
      pais: "PE",
      rangoTamano: "PEQUENA",
      rolParticipante: null,
      nivelGeneralizacion: "sector+pais+tamano",
      totalContribuciones: 22,
    });
  });

  it("rangoTamano se suelta en el siguiente nivel si dos tamanos distintos no alcanzan por separado", () => {
    const pequena = Array.from({ length: 12 }, (_, i) =>
      contribucion({ orgAnonimaId: `peq-${i}`, rangoTamano: "PEQUENA" }),
    );
    const mediana = Array.from({ length: 10 }, (_, i) =>
      contribucion({ orgAnonimaId: `med-${i}`, rangoTamano: "MEDIANA" }),
    );
    const celdas = celdasOk([...pequena, ...mediana], 3, 20);

    expect(celdas).toHaveLength(1);
    expect(celdas[0]).toMatchObject({
      sector: "MANUFACTURA",
      pais: "PE",
      rangoTamano: null,
      nivelGeneralizacion: "sector+pais",
      totalContribuciones: 22,
    });
  });

  it("falla cerrado -- TODO el resultado es ok:false -- si ni el nivel mas general (dimension) alcanza el umbral", () => {
    const pocasOrgs = organizacionesUnicas(5, "org");
    const resultado = construirCeldasExportables(pocasOrgs, 3, 20);
    expect(resultado).toEqual({ ok: false });
  });

  it("CORRECCION 2026-12-06: una sola identidad no publicable hace fallar TODO el archivo, incluso con otras identidades validas", () => {
    const identidadValida = organizacionesUnicas(20, "valida").map((c) => ({ ...c, dimension: "CRITICIDAD" }));
    const identidadInvalida = organizacionesUnicas(3, "invalida").map((c) => ({ ...c, dimension: "DEPENDENCIA" }));

    const resultado = construirCeldasExportables([...identidadValida, ...identidadInvalida], 3, 20);

    expect(resultado).toEqual({ ok: false }); // nunca una lista parcial con solo CRITICIDAD
  });

  it("identidades distintas (dimension/estadoCategoria/ruleVersion) nunca se mezclan entre si", () => {
    const dimensionA = organizacionesUnicas(20, "a").map((c) => ({ ...c, dimension: "CRITICIDAD" }));
    const dimensionB = organizacionesUnicas(20, "b").map((c) => ({ ...c, dimension: "DEPENDENCIA" }));
    const celdas = celdasOk([...dimensionA, ...dimensionB], 3, 20);

    expect(celdas).toHaveLength(2);
    expect(celdas.map((c) => c.dimension).sort()).toEqual(["CRITICIDAD", "DEPENDENCIA"]);
  });
});

describe("construirCeldasExportables -- prueba #4 (sin campos prohibidos)", () => {
  it("ninguna celda expone id, datasetVersionId, orgAnonimaId, manifiesto ni proposito", () => {
    const datos = organizacionesUnicas(20, "org");
    const celdas = celdasOk(datos, 1, 20);

    for (const celda of celdas) {
      const claves = Object.keys(celda);
      expect(claves).toEqual([
        "datasetVersion",
        "dimension",
        "sector",
        "pais",
        "rangoTamano",
        "rolParticipante",
        "tecnologia",
        "periodo",
        "nivelGeneralizacion",
        "estadoCategoria",
        "totalContribuciones",
        "totalOrganizaciones",
        "ruleVersion",
      ]);
      expect(celda).not.toHaveProperty("id");
      expect(celda).not.toHaveProperty("datasetVersionId");
      expect(celda).not.toHaveProperty("orgAnonimaId");
      expect(celda).not.toHaveProperty("manifiesto");
      expect(celda).not.toHaveProperty("proposito");
    }
  });

  it("es determinista: misma entrada produce exactamente el mismo orden en corridas repetidas", () => {
    const datos = [
      ...organizacionesUnicas(20, "z").map((c) => ({ ...c, dimension: "RIESGO", sector: "ZETA" })),
      ...organizacionesUnicas(20, "a").map((c) => ({ ...c, dimension: "CRITICIDAD", sector: "ALFA" })),
    ];
    const primeraCorrida = celdasOk(datos, 1, 20);
    const segundaCorrida = celdasOk([...datos].reverse(), 1, 20);
    expect(primeraCorrida.map((c) => `${c.dimension}|${c.sector}`)).toEqual(
      segundaCorrida.map((c) => `${c.dimension}|${c.sector}`),
    );
    expect(primeraCorrida[0]!.dimension).toBe("CRITICIDAD"); // orden alfabetico por dimension
  });
});

describe("generarCsvExportacion -- pruebas #1 y #2", () => {
  it("1. produce un CSV UTF-8 determinista con encabezado fijo y escape RFC4180", () => {
    const celdas = celdasOk(organizacionesUnicas(20, "org"), 3, 20);
    const csv = generarCsvExportacion(celdas);
    const lineas = csv.split("\n");
    expect(lineas[0]).toBe(
      "datasetVersion,dimension,sector,pais,rangoTamano,rolParticipante,tecnologia,periodo,nivelGeneralizacion,estadoCategoria,totalContribuciones,totalOrganizaciones,ruleVersion",
    );
    expect(lineas[1]).toBe(
      "3,CRITICIDAD,MANUFACTURA,PE,,,,,sector+pais+tamano+rol+tecnologia+periodo,ALTO,20,20,kpi-engine-v1",
    );
    // Determinista: generar dos veces produce el mismo string exacto.
    expect(generarCsvExportacion(celdas)).toBe(csv);
  });

  it("escapa RFC4180 un valor con coma/comilla/salto de linea", () => {
    const datos = organizacionesUnicas(20, "org").map((c) => ({
      ...c,
      sector: 'Manufactura, "pesada"\ny liviana',
    }));
    const celdas = celdasOk(datos, 1, 20);
    const csv = generarCsvExportacion(celdas);
    expect(csv).toContain('"Manufactura, ""pesada""');
  });

  it("2. protege contra inyeccion de formula CSV en dimension/sector/estadoCategoria", () => {
    const datos = organizacionesUnicas(20, "org").map((c) => ({
      ...c,
      dimension: "=cmd|'/c calc'!A1",
      sector: "+1+1",
      estadoCategoria: "@SUM(A1:A2)",
    }));
    const celdas = celdasOk(datos, 1, 20);
    const csv = generarCsvExportacion(celdas);
    const filaDatos = csv.split("\n")[1]!;
    expect(filaDatos).toContain("'=cmd");
    expect(filaDatos).toContain("'+1+1");
    expect(filaDatos).toContain("'@SUM");
  });

  it("protege contra inyeccion de formula CSV tambien en las dimensiones nuevas (pais/rangoTamano/rolParticipante/tecnologia)", () => {
    const datos = organizacionesUnicas(20, "org").map((c) => ({
      ...c,
      pais: "=cmd|'/c calc'!A1",
      rangoTamano: "+1+1",
      rolParticipante: "-2+3",
      tecnologia: "@SUM(A1:A2)",
    }));
    const celdas = celdasOk(datos, 1, 20);
    const csv = generarCsvExportacion(celdas);
    const filaDatos = csv.split("\n")[1]!;
    expect(filaDatos).toContain("'=cmd");
    expect(filaDatos).toContain("'+1+1");
    expect(filaDatos).toContain("'-2+3");
    expect(filaDatos).toContain("'@SUM");
  });

  it("neutraliza tambien caracteres de control peligrosos (tab, retorno de carro) al inicio", () => {
    const datos = organizacionesUnicas(20, "org").map((c) => ({ ...c, sector: "\t=peligroso" }));
    const celdas = celdasOk(datos, 1, 20);
    const csv = generarCsvExportacion(celdas);
    expect(csv).toContain("'\t=peligroso");
  });
});

describe("generarJsonExportacion -- prueba #3", () => {
  it("3. produce JSON determinista con forma cerrada y versionada", () => {
    const celdas = celdasOk(organizacionesUnicas(20, "org"), 7, 20);
    const json = generarJsonExportacion(7, celdas);
    const parseado = JSON.parse(json);

    expect(Object.keys(parseado).sort()).toEqual(["datasetVersion", "filas", "version"]);
    expect(parseado.version).toBe(1);
    expect(parseado.datasetVersion).toBe(7);
    expect(parseado.filas).toHaveLength(1);
    expect(Object.keys(parseado.filas[0]).sort()).toEqual(
      [
        "datasetVersion",
        "dimension",
        "estadoCategoria",
        "nivelGeneralizacion",
        "pais",
        "periodo",
        "rangoTamano",
        "rolParticipante",
        "ruleVersion",
        "sector",
        "tecnologia",
        "totalContribuciones",
        "totalOrganizaciones",
      ].sort(),
    );
    // Determinista: generar dos veces produce el mismo string exacto.
    expect(generarJsonExportacion(7, celdas)).toBe(json);
  });

  it("nunca incluye orgAnonimaId, id ni ningun campo fuera de la forma cerrada", () => {
    const celdas = celdasOk(organizacionesUnicas(20, "org"), 1, 20);
    const json = generarJsonExportacion(1, celdas);
    expect(json).not.toContain("orgAnonimaId");
    expect(json).not.toContain('"id"');
  });
});
