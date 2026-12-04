import { describe, expect, it } from "vitest";
import {
  ANONIMIZACION_RULE_VERSION,
  UMBRAL_K_ANONIMATO_DEFAULT,
  agruparPorClave,
  contarOrganizacionesUnicas,
  evaluarGruposPorUmbral,
  evaluarUmbralSegmento,
  generalizarHastaUmbral,
  normalizarClaveSegmento,
  type NivelGeneralizacion,
  type UnidadAnonimizable,
} from "../anonimizacion";

// Unidad minima de prueba -- nunca trae un id de fila real, solo
// orgAnonimaId (ya anonimizado) + campos de segmentacion no
// identificables, igual contrato que DatasetContribution.
interface UnidadPrueba extends UnidadAnonimizable {
  readonly pais: string;
  readonly sector: string | null;
}

function construirUnidades(
  // Lista de [orgAnonimaId, pais, sector] -- cada entrada es UNA
  // contribucion; repetir el mismo orgAnonimaId simula varias
  // contribuciones de la misma organizacion.
  filas: ReadonlyArray<readonly [string, string, string | null]>
): UnidadPrueba[] {
  return filas.map(([orgAnonimaId, pais, sector]) => ({ orgAnonimaId, pais, sector }));
}

function unidadesDeNOrganizaciones(n: number, pais = "PE", sector: string | null = "manufactura"): UnidadPrueba[] {
  return Array.from({ length: n }, (_, i) => ({ orgAnonimaId: `org_${i}`, pais, sector }));
}

describe("ANONIMIZACION_RULE_VERSION / UMBRAL_K_ANONIMATO_DEFAULT -- caracterizacion", () => {
  it("umbral por defecto es 20 (confirmado por Alex, igual para Incremento 6 y 7)", () => {
    expect(UMBRAL_K_ANONIMATO_DEFAULT).toBe(20);
  });

  it("la version de reglas es una constante estable con formato reconocible", () => {
    expect(ANONIMIZACION_RULE_VERSION).toBe("investigacion-anonimizacion-v1");
  });
});

describe("normalizarClaveSegmento -- nulos", () => {
  it("null se normaliza al sentinela", () => {
    expect(normalizarClaveSegmento(null)).toBe("∅");
  });

  it("undefined se normaliza al mismo sentinela que null", () => {
    expect(normalizarClaveSegmento(undefined)).toBe(normalizarClaveSegmento(null));
  });

  it("string vacio se normaliza al sentinela (nunca una clave vacia silenciosa)", () => {
    expect(normalizarClaveSegmento("")).toBe("∅");
  });

  it("string de solo espacios se normaliza al sentinela", () => {
    expect(normalizarClaveSegmento("   ")).toBe("∅");
  });

  it("un valor real se conserva recortado, sin alterar su contenido", () => {
    expect(normalizarClaveSegmento(" Lima ")).toBe("Lima");
    expect(normalizarClaveSegmento("manufactura")).toBe("manufactura");
  });

  it("nunca lanza una excepcion para ninguna entrada permitida por el tipo", () => {
    expect(() => normalizarClaveSegmento(null)).not.toThrow();
    expect(() => normalizarClaveSegmento(undefined)).not.toThrow();
    expect(() => normalizarClaveSegmento("")).not.toThrow();
  });
});

describe("contarOrganizacionesUnicas", () => {
  it("cuenta organizaciones distintas, ignorando contribuciones repetidas de la misma organizacion", () => {
    const unidades = construirUnidades([
      ["org_a", "PE", "manufactura"],
      ["org_a", "PE", "manufactura"],
      ["org_b", "PE", "manufactura"],
      ["org_c", "PE", "manufactura"],
    ]);
    expect(contarOrganizacionesUnicas(unidades)).toBe(3);
  });

  it("devuelve 0 para un conjunto vacio", () => {
    expect(contarOrganizacionesUnicas([])).toBe(0);
  });

  it("es repetible: la misma entrada produce siempre el mismo resultado", () => {
    const unidades = unidadesDeNOrganizaciones(15);
    const primero = contarOrganizacionesUnicas(unidades);
    const segundo = contarOrganizacionesUnicas(unidades);
    expect(segundo).toBe(primero);
    expect(primero).toBe(15);
  });
});

describe("evaluarUmbralSegmento -- limites del umbral", () => {
  it("19 organizaciones (justo bajo el umbral de 20): NO publicable, y el resultado no expone el conteo", () => {
    const unidades = unidadesDeNOrganizaciones(19);
    const resultado = evaluarUmbralSegmento(unidades);
    expect(resultado.publicable).toBe(false);
    if (!resultado.publicable) {
      expect(resultado.motivo).toBe("BAJO_UMBRAL_K_ANONIMATO");
    }
    // Ausencia de identificadores/conteos cuando no es publicable: solo
    // 'publicable' y 'motivo', nada mas (en particular, nunca
    // 'totalOrganizaciones' ni ningun orgAnonimaId).
    expect(Object.keys(resultado).sort()).toEqual(["motivo", "publicable"]);
  });

  it("exactamente 20 organizaciones (el umbral): SI publicable", () => {
    const unidades = unidadesDeNOrganizaciones(20);
    const resultado = evaluarUmbralSegmento(unidades);
    expect(resultado.publicable).toBe(true);
    if (resultado.publicable) {
      expect(resultado.totalOrganizaciones).toBe(20);
      expect(resultado.totalContribuciones).toBe(20);
    }
  });

  it("21 organizaciones (justo sobre el umbral): SI publicable", () => {
    const unidades = unidadesDeNOrganizaciones(21);
    const resultado = evaluarUmbralSegmento(unidades);
    expect(resultado.publicable).toBe(true);
  });

  it("totalContribuciones puede superar totalOrganizaciones cuando una organizacion contribuye varias veces", () => {
    const unidades = [
      ...unidadesDeNOrganizaciones(20),
      { orgAnonimaId: "org_0", pais: "PE", sector: "manufactura" }, // segunda contribucion de la misma org
    ];
    const resultado = evaluarUmbralSegmento(unidades);
    expect(resultado.publicable).toBe(true);
    if (resultado.publicable) {
      expect(resultado.totalOrganizaciones).toBe(20);
      expect(resultado.totalContribuciones).toBe(21);
    }
  });

  it("acepta un umbral distinto al de 20 por defecto", () => {
    const unidades = unidadesDeNOrganizaciones(5);
    expect(evaluarUmbralSegmento(unidades, 5).publicable).toBe(true);
    expect(evaluarUmbralSegmento(unidades, 6).publicable).toBe(false);
  });

  it("el resultado publicable=true tampoco expone ningun orgAnonimaId ni id de fila", () => {
    const unidades = unidadesDeNOrganizaciones(20);
    const resultado = evaluarUmbralSegmento(unidades);
    expect(Object.keys(resultado).sort()).toEqual(["publicable", "totalContribuciones", "totalOrganizaciones"]);
  });

  it("es repetible", () => {
    const unidades = unidadesDeNOrganizaciones(20);
    expect(evaluarUmbralSegmento(unidades)).toEqual(evaluarUmbralSegmento(unidades));
  });
});

describe("agruparPorClave -- agrupacion", () => {
  it("agrupa correctamente por una clave arbitraria", () => {
    const unidades = construirUnidades([
      ["org_a", "PE", "manufactura"],
      ["org_b", "PE", "servicios"],
      ["org_c", "CO", "manufactura"],
    ]);
    const grupos = agruparPorClave(unidades, (u) => u.pais);
    expect(grupos.size).toBe(2);
    expect(grupos.get("PE")?.map((u) => u.orgAnonimaId)).toEqual(["org_a", "org_b"]);
    expect(grupos.get("CO")?.map((u) => u.orgAnonimaId)).toEqual(["org_c"]);
  });

  it("preserva el orden de primera aparicion de cada clave", () => {
    const unidades = construirUnidades([
      ["org_a", "CO", "manufactura"],
      ["org_b", "PE", "manufactura"],
      ["org_c", "CO", "manufactura"],
    ]);
    const grupos = agruparPorClave(unidades, (u) => u.pais);
    expect([...grupos.keys()]).toEqual(["CO", "PE"]);
  });

  it("agrupa correctamente valores nulos usando normalizarClaveSegmento, sin lanzar excepciones", () => {
    const unidades = construirUnidades([
      ["org_a", "PE", null],
      ["org_b", "PE", "manufactura"],
      ["org_c", "PE", null],
    ]);
    const grupos = agruparPorClave(unidades, (u) => normalizarClaveSegmento(u.sector));
    expect(grupos.size).toBe(2);
    expect(grupos.get("∅")?.map((u) => u.orgAnonimaId)).toEqual(["org_a", "org_c"]);
  });

  it("un conjunto vacio produce un mapa vacio", () => {
    expect(agruparPorClave([], () => "x").size).toBe(0);
  });
});

describe("evaluarGruposPorUmbral", () => {
  it("evalua cada grupo de forma independiente -- unos publicables, otros suprimidos", () => {
    const grandes = unidadesDeNOrganizaciones(25, "PE");
    const chicas = unidadesDeNOrganizaciones(3, "CO").map((u) => ({ ...u, orgAnonimaId: `otro_${u.orgAnonimaId}` }));
    const resultado = evaluarGruposPorUmbral([...grandes, ...chicas], (u) => u.pais);

    expect(resultado.get("PE")?.publicable).toBe(true);
    expect(resultado.get("CO")?.publicable).toBe(false);
  });

  it("es repetible", () => {
    const unidades = [...unidadesDeNOrganizaciones(25, "PE"), ...unidadesDeNOrganizaciones(3, "CO")];
    const primero = evaluarGruposPorUmbral(unidades, (u) => u.pais);
    const segundo = evaluarGruposPorUmbral(unidades, (u) => u.pais);
    expect([...segundo.entries()]).toEqual([...primero.entries()]);
  });
});

describe("generalizarHastaUmbral -- jerarquia de generalizacion", () => {
  const nivelEspecifico: NivelGeneralizacion<UnidadPrueba> = {
    nombre: "pais+sector",
    clave: (u) => `${u.pais}|${normalizarClaveSegmento(u.sector)}`,
  };
  const nivelGeneral: NivelGeneralizacion<UnidadPrueba> = {
    nombre: "pais",
    clave: (u) => u.pais,
  };

  it("usa el nivel mas especifico cuando ya alcanza el umbral por si solo", () => {
    const dataset = unidadesDeNOrganizaciones(25, "PE", "manufactura");
    const objetivo = dataset[0]!;
    const resultado = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);

    expect(resultado.publicable).toBe(true);
    if (resultado.publicable) {
      expect(resultado.nivelUsado).toBe("pais+sector");
      expect(resultado.totalOrganizaciones).toBe(25);
    }
  });

  it("cae al siguiente nivel (mas general) cuando el mas especifico no alcanza el umbral", () => {
    // 8 organizaciones de "manufactura" (bajo el umbral) + 15 de
    // "servicios", mismo pais -- juntas (nivel "pais") si alcanzan 20.
    const manufactura = unidadesDeNOrganizaciones(8, "PE", "manufactura");
    const servicios = unidadesDeNOrganizaciones(15, "PE", "servicios").map((u, i) => ({
      ...u,
      orgAnonimaId: `servicios_${i}`,
    }));
    const dataset = [...manufactura, ...servicios];
    const objetivo = manufactura[0]!;

    const resultado = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);

    expect(resultado.publicable).toBe(true);
    if (resultado.publicable) {
      expect(resultado.nivelUsado).toBe("pais");
      expect(resultado.totalOrganizaciones).toBe(23);
    }
  });

  it("falla cerrado cuando ni el nivel mas general alcanza el umbral -- sin conteo expuesto", () => {
    const dataset = unidadesDeNOrganizaciones(5, "PE", "manufactura");
    const objetivo = dataset[0]!;
    const resultado = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);

    expect(resultado.publicable).toBe(false);
    if (!resultado.publicable) {
      expect(resultado.motivo).toBe("BAJO_UMBRAL_K_ANONIMATO_EN_TODOS_LOS_NIVELES");
    }
    expect(Object.keys(resultado).sort()).toEqual(["motivo", "publicable"]);
  });

  it("nunca relaja el umbral: con una lista de niveles vacia, siempre falla cerrado", () => {
    const dataset = unidadesDeNOrganizaciones(100, "PE", "manufactura");
    const objetivo = dataset[0]!;
    const resultado = generalizarHastaUmbral(dataset, objetivo, []);
    expect(resultado.publicable).toBe(false);
  });

  it("respeta un umbral distinto al de 20 por defecto", () => {
    const dataset = unidadesDeNOrganizaciones(5, "PE", "manufactura");
    const objetivo = dataset[0]!;
    const resultado = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral], 5);
    expect(resultado.publicable).toBe(true);
    if (resultado.publicable) {
      expect(resultado.nivelUsado).toBe("pais+sector");
    }
  });

  it("es repetible: misma entrada produce siempre el mismo resultado", () => {
    const manufactura = unidadesDeNOrganizaciones(8, "PE", "manufactura");
    const servicios = unidadesDeNOrganizaciones(15, "PE", "servicios").map((u, i) => ({
      ...u,
      orgAnonimaId: `servicios_${i}`,
    }));
    const dataset = [...manufactura, ...servicios];
    const objetivo = manufactura[0]!;

    const primero = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);
    const segundo = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);
    expect(segundo).toEqual(primero);
  });

  it("el resultado publicable no incluye ningun orgAnonimaId ni identificador de fila", () => {
    const dataset = unidadesDeNOrganizaciones(25, "PE", "manufactura");
    const objetivo = dataset[0]!;
    const resultado = generalizarHastaUmbral(dataset, objetivo, [nivelEspecifico, nivelGeneral]);
    expect(Object.keys(resultado).sort()).toEqual([
      "nivelUsado",
      "publicable",
      "totalContribuciones",
      "totalOrganizaciones",
    ]);
  });
});
