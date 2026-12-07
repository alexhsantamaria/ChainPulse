// Script administrativo — Incremento 6 (Investigacion), PR10: arnes de
// aceptacion operativa del INVESTIGADOR. Prepara, procesa (publica) y
// limpia un dataset SINTETICO publicable para poder ejercitar de punta a
// punta el runbook de aceptacion (docs/engineering/runbook-aceptacion-
// investigador-incremento6-2026-12-06.md) sin tocar ningun dato real.
//
// ============================================================
// SEXTA RONDA DE CORRECCION (Alex, 2026-12-07) -- un ultimo bloqueo P1 de
// CONCURRENCIA, sobre el diseno de la QUINTA ronda (documentada justo
// debajo de esta seccion).
// ============================================================
//
// Bloqueo unico (TOCTOU entre el chequeo externo y el retiro): la quinta
// ronda cerro "sin snapshot no implica BORRADOR vacio" consultando
// EXPLICITAMENTE estado/contribuciones/solicitudes -- pero esa consulta
// corria FUERA de cualquier transaccion, y la funcion que luego hacia el
// retiro (retirarDatasetVersionBorradorVacio(), introducida esa misma
// ronda) solo transicionaba condicional sobre el estado
// (`where: { id, estado: "BORRADOR" }`), confiando en los conteos que el
// LLAMADOR ya habia hecho antes. Entre ese chequeo externo y el retiro,
// el job de construccion real (construirODecidirPublicacion(),
// construccionDataset.ts) puede insertar una DatasetContribution --
// manteniendo la DatasetVersion en BORRADOR hasta el final del job -- sin
// que nada lo impidiera: el retiro de todas formas tendria exito, y este
// script borraria despues la fuente sintetica y el archivo de estado de
// un dataset que, para ese momento, ya dejo de estar vacio.
//
// Correccion: retirarDatasetVersionBorradorVacio() (src/infra/
// investigacion/retiroDataset.ts) ya NO confia en conteos previos del
// llamador -- hace TODO dentro de su propia transaccion, en orden
// estricto: (1) `SELECT ... FOR UPDATE` sobre la fila exacta (mismo
// patron ya establecido en reclamarDatasetVersion()/importar.ts) -- el
// lock que esto sostiene bloquea tambien, por la propia restriccion de
// clave foranea de Postgres, cualquier INSERT concurrente de
// DatasetContribution que referencie este id (esa insercion necesita un
// lock FOR KEY SHARE sobre la fila padre, que conflictua con nuestro FOR
// UPDATE) -- esto es lo que cierra la ventana, una garantia del motor de
// base de datos, nunca una promesa de diseno; (2) confirma que la fila
// existe y sigue BORRADOR; (3) con la fila ya bloqueada, CUENTA de nuevo
// DatasetContribution/SolicitudExportacionInvestigador reales para este
// id -- nunca los conteos que el chequeo externo haya hecho antes de
// abrir esta transaccion; (4) solo entonces transiciona a RETIRADO. El
// resultado es ahora discriminado (NO_ENCONTRADA/ESTADO_INESPERADO/
// CONTRIBUCIONES_PRESENTES/SOLICITUDES_PRESENTES/CARRERA_PERDIDA) en vez
// de un booleano plano. El chequeo externo de la quinta ronda
// (evaluarLimpiezaSinSnapshot()) se mantiene -- sirve para abortar
// temprano con un mensaje claro sin siquiera abrir una transaccion/lock
// cuando el caso es obviamente no-vacio -- pero la decision irreversible
// la toma SIEMPRE la reverificacion atomica de retiroDataset.ts, nunca
// ese chequeo externo.
//
// ============================================================
// QUINTA RONDA DE CORRECCION (Alex, 2026-12-07) -- un ultimo bloqueo P1,
// sobre el diseno de la CUARTA ronda (la rama "sin snapshot" de
// --limpiar, documentada mas abajo).
// ============================================================
//
// Bloqueo unico ("sin snapshot" no implica "BORRADOR vacio"): la rama de
// --limpiar para un estado sin `contribucionesEsperadas`/
// `hallazgosFixtureAlProcesar` (introducida en rondas previas) asumia que
// "nunca se guardo el snapshot de Bloqueo 3" equivale a "la DatasetVersion
// sigue BORRADOR, sin contribuciones ni solicitudes". Esa equivalencia es
// falsa: construirODecidirPublicacion() puede terminar INCOMPLETO despues
// de haber persistido contribuciones/checkpoint; puede terminar completo
// pero NO publicar, tambien con contribuciones ya persistidas; puede
// publicar con exito y luego fallar la LECTURA o ESCRITURA del snapshot
// local (el publicado es real, pero el archivo de estado nunca se entera);
// e incluso en el caso realmente vacio, el codigo anterior simplemente
// borraba el archivo de estado -- dejando una DatasetVersion BORRADOR sin
// ninguna referencia, que la siguiente preparacion no puede ver y por lo
// tanto crea otra (acumulando sin limite, el mismo patron de fondo que el
// Bloqueo 2 de la cuarta ronda, ahora en el lado de --limpiar).
//
// Correccion: la rama "sin snapshot" ahora consulta EXPLICITAMENTE, antes
// de decidir nada (nunca inferido del archivo de estado ni reconstruido a
// partir de conteos posteriores -- ver nota de Bloqueo 3, tercera ronda):
// el estado ACTUAL de la DatasetVersion, el total REAL de
// DatasetContribution asociadas, y el total REAL de
// SolicitudExportacionInvestigador asociadas (sin filtrar por estado de la
// solicitud -- cualquier solicitud, de cualquier estado, es trabajo real
// que --limpiar nunca debe ignorar). evaluarLimpiezaSinSnapshot() (mas
// abajo) exige las tres senales simultaneamente -- BORRADOR, 0
// contribuciones, 0 solicitudes -- para declarar demostrado el caso
// "nunca se proceso, de verdad vacio"; cualquier otra combinacion
// (PUBLICADO, RETIRADO inesperado, contribuciones>0, solicitudes>0, o la
// DatasetVersion ya no existe) falla cerrado, conserva la fuente sintetica
// Y el archivo de estado intactos, y exige investigacion manual -- nunca
// se intenta reconstruir el snapshot ausente a partir de estos conteos.
//
// Incluso en el caso demostrado vacio, limpiar el archivo de estado sin
// mas dejaria la DatasetVersion BORRADOR huerfana/acumulable (el problema
// de fondo de este bloqueo) -- asi que, en vez de eso, se la retira con
// una transicion NUEVA y estrictamente acotada
// (retirarDatasetVersionBorradorVacio(), src/infra/investigacion/
// retiroDataset.ts: BORRADOR -> RETIRADO, condicional en el mismo estilo
// que retirarDatasetVersion(), NUNCA reutilizada para abandonar una
// DatasetVersion con trabajo real). Nunca un hard-delete: el schema no
// permite borrar una DatasetVersion (DatasetContribution/
// SolicitudExportacionInvestigador referencian su id, la segunda con
// onDelete:Restrict) y esta ronda no toca el schema -- usar el mismo
// estado terminal RETIRADO que ya existe para "publicada y luego
// retirada" es una lectura perfectamente valida de "cerrada, nunca
// vuelve a usarse", documentada aqui y en el runbook.
//
// ============================================================
// CUARTA RONDA DE CORRECCION (Alex, 2026-12-07) -- dos bloqueos P1 mas,
// sobre el diseno de la TERCERA ronda (barrido acotado + archivo de
// estado atado al destino, ver bloqueos 1/2 de esa ronda, documentados
// mas abajo).
// ============================================================
//
// Bloqueo 1 (procesadas===0 no prueba que no quedan candidatos):
// ejecutarBarridoAcotadoHastaAgotar() -- introducido en la tercera
// ronda -- trata `procesadas===0` como "barrido agotado". Eso es
// correcto para el PRIMER motivo por el que una fila puede no avanzar
// (ya no hay candidatas), pero invalidarExportacionesPorDatasetRetirado()/
// limpiarObjetosExportacionCancelada() TAMBIEN devuelven `procesadas=0`
// cuando SI encontraron candidatas pero la eliminacion en R2 fallo para
// TODAS ellas (las saltan para reintentar en la proxima corrida, nunca
// las cuentan como procesadas -- ver sus propios comentarios en
// exportacionMantenimiento.ts). Con el diseno de la tercera ronda, eso
// podia hacer que `--limpiar` creyera "agotado" cuando en realidad
// quedaban solicitudes/objetos sin invalidar/purgar, y procediera a
// borrar la fuente sintetica y limpiar el archivo de estado de todas
// formas.
//
// Correccion: antes de borrar la fuente y el archivo de estado,
// ejecutarModoLimpiar() ahora consulta EXPLICITAMENTE (nunca inferido
// del conteo del barrido) cuantas solicitudes/objetos siguen siendo
// candidatos reales para ese datasetVersionId exacto
// (contarSolicitudesPendientesInvalidacion()/
// contarSolicitudesCanceladasConObjetoPendiente(), evaluadas por
// evaluarLimpiezaCompleta() mas abajo). Si el barrido se detuvo pero la
// consulta explicita encuentra candidatos restantes, la limpieza se
// reporta como PARCIAL -- exactamente el mismo tratamiento fail-closed
// que ya existia para "se alcanzo el limite de iteraciones" (tercera
// ronda): nunca se borra nada, queda seguro reintentar.
//
// Bloqueo 2 (preparar no fallaba cerrado con el estado): la tercera
// ronda ya distinguia estado ausente/corrupto/de-otro-destino/de-otra-
// huella para --procesar y --limpiar, pero el modo preparar (el modo
// por defecto, sin flags) seguia con tres huecos:
// (a) ESTADO_CORRUPTO y DESTINO_DISTINTO hacian que
// prepararDatasetVersionIdempotente() creara una DatasetVersion NUEVA
// automaticamente y el script sobrescribiera el archivo de estado
// anterior -- si ese archivo pertenecia de verdad a OTRO destino (mismo
// archivo de estado reutilizado entre dos destinos, por ejemplo), esa
// sobrescritura DESTRUIA la unica referencia a la DatasetVersion de ese
// otro destino; (b) crearDatasetVersionBorrador() confirma su propia
// transaccion ANTES de que el script escribiera el archivo de estado
// por separado -- un fallo de escritura justo despues dejaba una
// DatasetVersion huerfana en la base, sin ningun archivo que la
// referenciara, y la proxima corrida simplemente creaba otra (acumulando
// sin limite); (c) las filas de fixture se insertaban ANTES de siquiera
// mirar el archivo de estado, asi que un aborto por estado corrupto/
// destino distinto llegaba demasiado tarde, con fixture ya insertado.
//
// Correccion: prepararDatasetVersionIdempotente() ahora devuelve
// `{ok:false, motivo}` (ESTADO_CORRUPTO/DESTINO_DISTINTO/HUELLA_DISTINTA
// /REFERENCIA_INEXISTENTE) en vez de autocrear silenciosamente, para
// CUALQUIER estado no utilizable para este destino/huella exacto salvo
// el caso genuino de primera corrida (SIN_ESTADO); ejecutarModoPreparar()
// valida el estado ANTES de insertar ninguna fila de fixture y aborta de
// inmediato si corresponde; y la creacion de la DatasetVersion ahora
// escribe el archivo de estado DENTRO de la misma transaccion de Prisma
// que la crea (si la escritura falla, el throw revierte la transaccion
// entera -- nunca queda una fila huerfana). REFERENCIA_INEXISTENTE es un
// motivo nuevo: si el estado es valido para este destino/huella pero la
// DatasetVersion que referencia ya no existe en la base (p.ej. el commit
// de una corrida anterior fallo DESPUES de que esa corrida ya hubiera
// escrito el archivo de estado con exito), la corrida actual NUNCA
// autocrea una reposicion silenciosa -- aborta y exige investigacion
// manual, exactamente como pidio esta ronda de revision.
//
// ============================================================
// TERCERA RONDA DE CORRECCION (Alex, 2026-12-07) -- tres bloqueos P1
// adicionales, sobre el diseno de la SEGUNDA ronda (aislamiento +
// limpieza integral, ver bloqueos 1/2 de esa ronda, documentados mas
// abajo en la seccion siguiente).
// ============================================================
//
// Bloqueo 1 (limpieza no acotada): la segunda ronda llamaba a
// invalidarExportacionesPorDatasetRetirado()/limpiarObjetosExportacion
// Cancelada() SIN datasetVersionId -- ambas hacen un barrido GLOBAL por
// diseno (asi las usa, deliberadamente, el job real de mantenimiento,
// api/internal/jobs/run/route.ts), asi que en un destino con mas de una
// DatasetVersion retirada/solicitud cancelada, la limpieza del fixture
// podia tocar artefactos ajenos.
//
// Correccion: ambas funciones (exportacionMantenimiento.ts) ahora aceptan
// un `datasetVersionId` OPCIONAL en sus opciones -- omitido (como en
// TODO llamador de produccion existente), el comportamiento es
// IDENTICO al de antes (barrido global, retrocompatible, cero cambios de
// conducta); este script SIEMPRE lo pasa. Ademas, un barrido acotado por
// `take: batchSize` puede dejar trabajo pendiente sin terminar --
// ejecutarBarridoAcotadoHastaAgotar() (mas abajo) repite el barrido hasta
// que una iteracion no procese nada mas, con un limite de iteraciones de
// seguridad: si ese limite se alcanza sin agotar el trabajo, la limpieza
// se reporta EXPLICITAMENTE como parcial (nunca como completa) y NO borra
// la fuente ni limpia el archivo de estado -- queda seguro para
// reintentar (retirarDatasetVersion/los barridos ya hechos son
// idempotentes).
//
// Bloqueo 2 (archivo de estado no atado al destino): la segunda ronda
// guardaba solo {huellaOrigen, datasetVersionId, datasetVersionNumero} --
// un archivo de OTRA base/branch (o corrupto, o cuya escritura fallo a
// mitad de camino) podia hacer que preparar/procesar/limpiar actuaran
// sobre un dataset de un destino incorrecto, o acumularan silenciosamente.
//
// Correccion: el estado ahora incluye `destino` -- una identidad NO
// secreta (destinoConfirmado(): host:puerto/base?schema=esquema, la
// MISMA representacion que ya usa ENTORNO_PRUEBA_CONFIRMADO, nunca una
// credencial) -- y se valida en CADA lectura. LecturaEstadoAceptacion
// distingue tres casos (ausente / corrupto / valido) -- un archivo
// corrupto NUNCA se trata silenciosamente igual que "no existe". La
// escritura es ATOMICA (temporal en el mismo directorio + rename() POSIX,
// nunca un archivo a medio escribir) y LANZA si falla -- nunca un fallo
// de persistencia silencioso que permita acumular en la proxima corrida.
// `--limpiar`, especificamente, si existen filas de fixture pero el
// estado no es utilizable para este destino exacto (ausente, corrupto, de
// otro destino, o de otra huella), ABORTA sin borrar nada y sin anunciar
// limpieza integral (instruccion explicita de esta ronda).
//
// Bloqueo 3 (conteo no es prueba de pertenencia): comparar solo el
// conteo ACTUAL de DatasetContribution contra el conteo ACTUAL de
// HallazgoExpres del fixture no demuestra pertenencia -- un conjunto
// MEZCLADO (algunas contribuciones ajenas que entraron por una ventana de
// aislamiento perdida, mas algunos hallazgos de fixture excluidos por
// cualquier motivo) puede conservar el mismo total por pura coincidencia.
//
// Correccion: `--procesar`, en el momento exacto en que termina con exito
// Y publica (unico momento en que sabemos, por el chequeo de aislamiento
// que acaba de pasar, que el conteo es confiable), PERSISTE ese conteo en
// el archivo de estado (`contribucionesEsperadas`/
// `hallazgosFixtureAlProcesar`) -- un "conjunto esperado" congelado en un
// instante verificado. `--limpiar` exige que el conteo ACTUAL coincida
// EXACTO con ese conjunto esperado persistido, no solo que dos conteos
// actuales coincidan entre si -- eso demuestra que nada cambio desde el
// momento verificado, lo cual es una garantia MAS FUERTE que un chequeo
// de conteo simultaneo. Aun asi, esto NUNCA prueba membresia fila por
// fila (DatasetContribution no tiene FK hacia la fuente, por diseno --
// ver su comentario en prisma/schema.prisma: la anonimizacion es
// irreversible por construccion) -- este chequeo NUNCA se presenta como
// prueba de exclusividad estructural. La UNICA limpieza con esa garantia
// completa es destruir por entero la base/branch desechable (ver
// runbook) -- `--limpiar` es un mecanismo de limpieza razonable y
// fail-closed para cuando eso no es practico, nunca un sustituto de ello.
//
// ============================================================
// SEGUNDA RONDA DE CORRECCION (Alex, 2026-12-07) -- dos bloqueos P1
// ============================================================
//
// Bloqueo 1 (aislamiento): la version anterior de este script creaba la
// DatasetVersion y dejaba que el runbook invocara
// construirODecidirPublicacion() a mano. Esa funcion (reutilizada tal
// cual, nunca copiada) lee TODOS los hallazgos_expres posteriores al
// checkpoint via obtenerSiguienteLoteHallazgosExpres()
// (construccionDataset.ts) -- una consulta de produccion que, por
// diseno, NO filtra por huellaOrigen (nunca deberia: el job real debe
// poder ver cualquier HallazgoExpres real). En un entorno de prueba con
// datos previos ajenos al fixture, el dataset resultante los habria
// mezclado con el fixture sintetico.
//
// Correccion elegida (la preferida por la revision): este script expone
// un modo `--procesar` que SIEMPRE verifica, antes de invocar
// construirODecidirPublicacion() (sin tocarla, sin copiarla, sin un
// filtro controlado por usuario), que NO existe ningun HallazgoExpres
// elegible con huellaOrigen distinto al del fixture en el destino exacto
// confirmado. Si existe aunque sea uno, falla cerrado (ni una fila se
// procesa) -- ver procesarConAislamiento()/evaluarAislamientoFuentes()
// mas abajo. Esto es un CHEQUEO DE PRECONDICION, nunca una garantia
// transaccional/atomica (TOCTOU posible entre el chequeo y la llamada
// real) -- la garantia de fondo sigue siendo correr este arnes COMPLETO
// unicamente contra una base/branch Neon desechable y exclusiva.
//
// Bloqueo 2 (limpieza no integral, primera version): la version anterior
// solo borraba las EvaluacionExpresV2 sinteticas, dejando atras la
// DatasetVersion, sus DatasetContribution, y cualquier
// SolicitudExportacionInvestigador/objeto R2. Correccion elegida
// (integral, idempotente, estrictamente etiquetada -- nunca borrado
// duro: DatasetVersion/SolicitudExportacionInvestigador son append-only
// por diseno del schema, y SolicitudExportacionInvestigador.
// datasetVersionId tiene onDelete:Restrict, asi que el borrado duro era
// schema-imposible de todas formas): `--limpiar --ejecutar` retira la
// DatasetVersion (retirarDatasetVersion(), src/infra/investigacion/
// retiroDataset.ts), invalida/purga sus solicitudes y objetos R2
// (invalidarExportacionesPorDatasetRetirado()/
// limpiarObjetosExportacionCancelada(), ya existentes, sin modificar), y
// recien entonces borra la fuente sintetica.
//
// ============================================================
// Resto del diseno original (sin cambios de fondo):
// ============================================================
//
// Alcance de ESTE script (deliberadamente acotado): SOLO siembra/procesa/
// limpia el fixture de este arnes de aceptacion -- NUNCA inserta una fila
// de DatasetContribution a mano ni pone DatasetVersion.estado=
// "PUBLICADO" directamente (eso lo decide, como siempre, evaluarCeldas()
// dentro de construirODecidirPublicacion(), nunca este script).
//
// Por que hace falta sembrar una fuente (en vez de "solo" crear la
// DatasetVersion): HallazgoExpres.evaluacionExpresV2Id es un FK real
// hacia EvaluacionExpresV2, que a su vez requiere un cuestionarioVersionId
// real (FK Restrict). Este script NUNCA crea un CuestionarioVersion nuevo
// -- reutiliza, de solo lectura, la version PUBLICADA existente de
// "evaluacion-expres-v2" (misma consulta exacta que
// src/app/api/public/evaluations/route.ts).
//
// k-anonimato por diseno, no por suerte: cada organizacion sintetica es
// una EvaluacionExpresV2 propia, y TODAS comparten exactamente el mismo
// sector+dimension (ver ESPECIFICACION_FIJA mas abajo) -- evaluarCeldas()
// agrupa primero por "sector+dimension": con todas las filas en UNA sola
// celda y >= UMBRAL_K_ANONIMATO_DEFAULT organizaciones unicas, esa celda
// publica en el nivel mas especifico de la jerarquia de generalizacion.
//
// Etiquetado: TODA fila que este script crea comparte el mismo
// EvaluacionExpresV2.huellaOrigen EXACTO (HUELLA_ORIGEN_FIXTURE, mas
// abajo) -- un valor fijo, nunca aleatorio.
//
// Modo diagnostico por defecto: sin --ejecutar, solo verifica
// rol/destino/prerequisitos y CUENTA filas/estado existentes, nunca
// escribe.
//
// Triple capa de autorizacion ADEMAS de --ejecutar (preparar/procesar/
// limpiar usan TRES variables DISTINTAS entre si):
//   1) ENTORNO_PRUEBA_CONFIRMADO -- destino EXACTO confirmado a mano.
//   2) Una autorizacion ESPECIFICA de la accion que se va a tomar:
//        AUTORIZO_INCREMENTO6_DATASET_SINTETICO_ACEPTACION="si"  (preparar)
//        AUTORIZO_INCREMENTO6_PROCESAMIENTO_DATASET_SINTETICO="si" (procesar)
//        AUTORIZO_INCREMENTO6_LIMPIEZA_DATASET_SINTETICO="si"    (limpiar)
//
// Variable de conexion propia (nunca DATABASE_URL_PLATAFORMA_ADMIN):
//   DATASET_SINTETICO_DATABASE_URL  -- credencial chainpulse_app.
//
// No ejecutado todavia contra Neon (PR10): solo creado y validado con
// pruebas focalizadas que mockean el cliente.
//
// Uso:
//   DATASET_SINTETICO_DATABASE_URL=... ENTORNO_PRUEBA_CONFIRMADO=... \
//     AUTORIZO_INCREMENTO6_DATASET_SINTETICO_ACEPTACION=si \
//     npx tsx scripts/investigacion/dataset-sintetico-aceptacion.ts
//       -- solo diagnostica
//   ... --ejecutar
//       -- siembra el fixture + reutiliza o crea una DatasetVersion BORRADOR
//   ... --procesar [--ejecutar]
//       -- verifica aislamiento y, si pasa, invoca construirODecidirPublicacion()
//   ... --limpiar [--ejecutar]
//       -- retira+invalida+purga+borra, integral (ver bloqueos arriba)
//   DATASET_SINTETICO_CANTIDAD_ORGANIZACIONES=30 ... (opcional, default 25, nunca < 20)
//   DATASET_SINTETICO_ARCHIVO_ESTADO=/ruta/a/estado.json ... (opcional, default junto a este archivo)
import "../_cargarEnv";
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { etiquetaSegura } from "../../src/infra/auth/etiquetaErrorSegura";
import { logError } from "../../src/infra/log";
import { UMBRAL_K_ANONIMATO_DEFAULT } from "../../src/domain/investigacion/anonimizacion";
import { RULE_VERSION_V2 } from "../../src/engine/v2/constantes";

// Marcador fijo, NUNCA aleatorio -- ver nota de cabecera "Etiquetado".
export const HUELLA_ORIGEN_FIXTURE = "incremento6-aceptacion-investigador:fixture-sintetico:v1";
export const CANTIDAD_ORGANIZACIONES_DEFAULT = 25;

// Combinacion FIJA de sector/subsector/rangoTamano/rolParticipante/pais +
// dimension/estadoCategoria compartida por TODAS las organizaciones
// sinteticas -- ver nota de cabecera "k-anonimato por diseno".
export const ESPECIFICACION_FIJA = {
  pais: "PE",
  sector: "sector-sintetico-aceptacion",
  subsector: "subsector-sintetico-aceptacion",
  rangoTamano: "51-200",
  rolParticipante: "produccion",
  tipoOperacion: "manufactura",
  dimension: "ALINEACION",
  estadoCategoria: "compartida", // ESTADOS_POR_DIMENSION.ALINEACION[0] (src/engine/v2/constantes.ts)
  estadoEvidencia: "DECLARADO",
} as const;

export type MotivoCantidadInvalida = "CANTIDAD_NO_ENTERA_POSITIVA" | "CANTIDAD_BAJO_UMBRAL_K_ANONIMATO";

/** Pura: valida la cantidad objetivo de organizaciones sinteticas ANTES
 * de construir nada. Nunca permite una cantidad por debajo del umbral de
 * k-anonimato real del dominio. */
export function validarCantidadOrganizaciones(
  cantidad: number,
): { ok: true } | { ok: false; motivo: MotivoCantidadInvalida } {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    return { ok: false, motivo: "CANTIDAD_NO_ENTERA_POSITIVA" };
  }
  if (cantidad < UMBRAL_K_ANONIMATO_DEFAULT) {
    return { ok: false, motivo: "CANTIDAD_BAJO_UMBRAL_K_ANONIMATO" };
  }
  return { ok: true };
}

export interface EspecificacionEvaluacionFixture {
  readonly pais: string;
  readonly sector: string;
  readonly subsector: string;
  readonly rangoTamano: string;
  readonly rolParticipante: string;
  readonly productoServicio: string;
  readonly periodoInicio: Date;
  readonly periodoFin: Date;
  readonly tipoOperacion: string;
  readonly huellaOrigen: string;
}

export interface EspecificacionConsentimientoFixture {
  readonly finalidad: "INVESTIGACION";
  readonly aceptado: true;
  readonly textoVersion: string;
  readonly textoSnapshot: string;
  readonly jurisdiccion: string;
  readonly vigenteDesde: Date;
}

export interface EspecificacionHallazgoFixture {
  readonly dimension: string;
  readonly estadoCategoria: string;
  readonly enunciado: string;
  readonly estadoEvidencia: string;
  readonly coberturaConfianza: number;
  readonly evidenciaFaltante: string[];
  readonly ruleVersion: string;
  readonly contextoSnapshot: {
    readonly pais: string;
    readonly sector: string;
    readonly subsector: string;
    readonly rangoTamano: string;
    readonly rolParticipante: string;
    readonly preguntaCodigos: string[];
  };
}

export interface EspecificacionOrganizacionFixture {
  readonly indice: number;
  readonly evaluacion: EspecificacionEvaluacionFixture;
  readonly consentimiento: EspecificacionConsentimientoFixture;
  readonly hallazgo: EspecificacionHallazgoFixture;
}

/**
 * Funcion PURA -- ningun I/O. Construye las especificaciones de las
 * `cantidad` organizaciones sinteticas, todas ficticias, sin PII, sin
 * empresaId, sin ids reales. `ahora` se recibe por parametro para que la
 * prueba sea deterministica.
 */
export function construirEspecificacionesFixture(
  cantidad: number,
  ahora: Date,
): EspecificacionOrganizacionFixture[] {
  const periodoFin = ahora;
  const periodoInicio = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);

  return Array.from({ length: cantidad }, (_, i) => {
    const indice = i + 1;
    return {
      indice,
      evaluacion: {
        pais: ESPECIFICACION_FIJA.pais,
        sector: ESPECIFICACION_FIJA.sector,
        subsector: ESPECIFICACION_FIJA.subsector,
        rangoTamano: ESPECIFICACION_FIJA.rangoTamano,
        rolParticipante: ESPECIFICACION_FIJA.rolParticipante,
        productoServicio: `Cadena sintetica de aceptacion #${indice} (dataset ficticio -- no representa ninguna cadena real)`,
        periodoInicio,
        periodoFin,
        tipoOperacion: ESPECIFICACION_FIJA.tipoOperacion,
        huellaOrigen: HUELLA_ORIGEN_FIXTURE,
      },
      consentimiento: {
        finalidad: "INVESTIGACION",
        aceptado: true,
        textoVersion: HUELLA_ORIGEN_FIXTURE,
        textoSnapshot:
          "Texto legal SINTETICO de aceptacion (Incremento 6, dataset ficticio de PR10) -- nunca mostrado a una persona real, nunca un consentimiento de verdad.",
        jurisdiccion: "PE",
        vigenteDesde: ahora,
      },
      hallazgo: {
        dimension: ESPECIFICACION_FIJA.dimension,
        estadoCategoria: ESPECIFICACION_FIJA.estadoCategoria,
        enunciado: `Hallazgo sintetico de aceptacion #${indice} -- dato ficticio generado por dataset-sintetico-aceptacion.ts, nunca un resultado real.`,
        estadoEvidencia: ESPECIFICACION_FIJA.estadoEvidencia,
        coberturaConfianza: 0.8,
        evidenciaFaltante: [],
        ruleVersion: RULE_VERSION_V2,
        contextoSnapshot: {
          pais: ESPECIFICACION_FIJA.pais,
          sector: ESPECIFICACION_FIJA.sector,
          subsector: ESPECIFICACION_FIJA.subsector,
          rangoTamano: ESPECIFICACION_FIJA.rangoTamano,
          rolParticipante: ESPECIFICACION_FIJA.rolParticipante,
          preguntaCodigos: ["Q1-sintetico-aceptacion"],
        },
      },
    };
  });
}

/** Pura: la UNICA condicion de pertenencia usada para borrar la fuente
 * sintetica -- una igualdad EXACTA contra HUELLA_ORIGEN_FIXTURE, nunca
 * un LIKE/prefijo ni una condicion mas amplia. */
export function construirFiltroBorradoFixture(): { huellaOrigen: string } {
  return { huellaOrigen: HUELLA_ORIGEN_FIXTURE };
}

// ============================================================
// Archivo de estado local -- idempotencia sin acumular, ATADO al destino
// (Bloqueo 2, tercera ronda). NUNCA una tabla nueva: cero cambios de
// schema.
// ============================================================

export interface EstadoAceptacion {
  readonly huellaOrigen: string;
  /** Identidad NO secreta del destino exacto -- destinoConfirmado()
   * (host:puerto/base?schema=esquema), la MISMA representacion que ya
   * usa ENTORNO_PRUEBA_CONFIRMADO. Nunca una credencial. */
  readonly destino: string;
  readonly datasetVersionId: string;
  readonly datasetVersionNumero: number;
  readonly actualizadoEn: string; // ISO -- informativo.
  /** Snapshot persistido SOLO cuando "--procesar" verifico aislamiento
   * (0 fuentes ajenas) y completo una publicacion exitosa -- ver Bloqueo
   * 3. Ausentes mientras el dataset no se haya procesado todavia (o la
   * ultima vez que se intento no termino publicado). */
  readonly contribucionesEsperadas?: number;
  readonly hallazgosFixtureAlProcesar?: number;
  readonly procesadoEn?: string;
}

export type LecturaEstadoAceptacion =
  | { readonly tipo: "ausente" }
  | { readonly tipo: "corrupto" }
  | { readonly tipo: "valido"; readonly estado: EstadoAceptacion };

function esEstadoAceptacionValido(valor: unknown): valor is EstadoAceptacion {
  if (typeof valor !== "object" || valor === null) return false;
  const v = valor as Record<string, unknown>;
  if (typeof v.huellaOrigen !== "string") return false;
  if (typeof v.destino !== "string") return false;
  if (typeof v.datasetVersionId !== "string") return false;
  if (typeof v.datasetVersionNumero !== "number") return false;
  if (typeof v.actualizadoEn !== "string") return false;
  if (v.contribucionesEsperadas !== undefined && typeof v.contribucionesEsperadas !== "number") return false;
  if (v.hallazgosFixtureAlProcesar !== undefined && typeof v.hallazgosFixtureAlProcesar !== "number") return false;
  if (v.procesadoEn !== undefined && typeof v.procesadoEn !== "string") return false;
  return true;
}

export interface AlmacenEstadoAceptacion {
  leer(): LecturaEstadoAceptacion;
  /** Escritura ATOMICA (temporal en el MISMO directorio + rename() POSIX
   * -- nunca dos lectores ven el archivo a medio escribir). LANZA si
   * falla -- nunca un fallo de persistencia silencioso: quien crea/
   * retira una DatasetVersion y luego no puede persistir el estado DEBE
   * saberlo, para no acumular/actuar sobre un dataset incorrecto en la
   * proxima corrida. `null` borra el archivo (limpieza exitosa). */
  escribir(estado: EstadoAceptacion | null): void;
}

/** Implementacion respaldada por un archivo JSON en disco. `leer()`
 * nunca lanza -- distingue tres casos (ausente/corrupto/valido) en vez
 * de colapsar "corrupto" silenciosamente en "ausente": un archivo
 * ilegible (JSON invalido, forma inesperada, o de una version anterior
 * incompatible de este script) es una senal de que algo salio mal (p.ej.
 * una escritura interrumpida a mitad de camino) y nunca debe tratarse
 * igual que "nunca corrio" sin que quien opera el script lo sepa. */
export function construirAlmacenEstadoArchivo(ruta: string): AlmacenEstadoAceptacion {
  return {
    leer(): LecturaEstadoAceptacion {
      if (!existsSync(ruta)) return { tipo: "ausente" };
      let json: unknown;
      try {
        json = JSON.parse(readFileSync(ruta, "utf8"));
      } catch {
        return { tipo: "corrupto" };
      }
      return esEstadoAceptacionValido(json) ? { tipo: "valido", estado: json } : { tipo: "corrupto" };
    },
    escribir(estado: EstadoAceptacion | null): void {
      if (estado === null) {
        try {
          if (existsSync(ruta)) unlinkSync(ruta);
        } catch (err) {
          logError("scripts/investigacion/dataset-sintetico-aceptacion estado-borrar", err);
          throw new Error("FALLO_BORRADO_ARCHIVO_ESTADO");
        }
        return;
      }
      const tmp = `${ruta}.tmp-${process.pid}-${Date.now()}`;
      try {
        writeFileSync(tmp, `${JSON.stringify(estado, null, 2)}\n`, "utf8");
        renameSync(tmp, ruta);
      } catch (err) {
        logError("scripts/investigacion/dataset-sintetico-aceptacion estado-escribir", err);
        try {
          if (existsSync(tmp)) unlinkSync(tmp);
        } catch {
          // Best-effort -- nunca enmascara el error real de arriba.
        }
        throw new Error("FALLO_ESCRITURA_ARCHIVO_ESTADO");
      }
    },
  };
}

export type MotivoNoReutilizable = "SIN_ESTADO" | "ESTADO_CORRUPTO" | "DESTINO_DISTINTO" | "HUELLA_DISTINTA";

/** Pura: decide si un estado leido es utilizable para ESTE destino y
 * ESTA huella de fixture exactos -- reutilizada tanto por preparar
 * (decide si reusar o crear) como por procesar/limpiar (decide si hay
 * algo utilizable sobre lo que operar). Un archivo corrupto, de otro
 * destino, o de otra huella NUNCA se trata como "reutilizable" -- cada
 * motivo se distingue explicitamente para que el llamador pueda
 * reportarlo con precision (ver Bloqueo 2, tercera ronda). */
export function decidirReutilizarDatasetVersion(
  lectura: LecturaEstadoAceptacion,
  destinoActual: string,
  huellaOrigenActual: string,
): { reutilizar: true; datasetVersionId: string } | { reutilizar: false; motivo: MotivoNoReutilizable } {
  if (lectura.tipo === "ausente") return { reutilizar: false, motivo: "SIN_ESTADO" };
  if (lectura.tipo === "corrupto") return { reutilizar: false, motivo: "ESTADO_CORRUPTO" };
  if (lectura.estado.destino !== destinoActual) return { reutilizar: false, motivo: "DESTINO_DISTINTO" };
  if (lectura.estado.huellaOrigen !== huellaOrigenActual) return { reutilizar: false, motivo: "HUELLA_DISTINTA" };
  return { reutilizar: true, datasetVersionId: lectura.estado.datasetVersionId };
}

export interface ClienteDatasetVersionMinimo {
  datasetVersion: {
    findUnique(args: {
      where: { id: string };
      select: { estado: true };
    }): Promise<{ estado: string } | null>;
  };
}

/** Motivos por los que preparar() se niega a crear fixture/DatasetVersion
 * -- ver Bloqueo 2, cuarta ronda de correccion (2026-12-07). Los tres
 * primeros vienen tal cual de MotivoNoReutilizable (un estado NO
 * utilizable para este destino/huella exacto NUNCA debe sobrescribirse
 * silenciosamente -- podria pertenecer a otra corrida/destino legitimo
 * cuya referencia se perderia). REFERENCIA_INEXISTENTE es nuevo: el
 * estado es valido PARA ESTE destino/huella, pero la DatasetVersion que
 * referencia no existe en la base -- la explicacion mas probable es que
 * una corrida anterior escribio el archivo de estado con exito pero el
 * COMMIT de la transaccion que creaba esa fila fallo despues (ver
 * crearNuevaConEstado() mas abajo: ahora escribe el estado DENTRO de la
 * misma transaccion para que un fallo de escritura revierta la
 * creacion, pero un fallo del COMMIT mismo, fuera del control de este
 * script, todavia puede dejar esta inconsistencia) -- nunca se autocrea
 * una reposicion silenciosa ante esto, se exige investigacion manual. */
export type MotivoPreparacionAbortada =
  | "ESTADO_CORRUPTO"
  | "DESTINO_DISTINTO"
  | "HUELLA_DISTINTA"
  | "REFERENCIA_INEXISTENTE";

export type ResultadoPreparacionDatasetVersion =
  | { readonly ok: true; readonly id: string; readonly numero: number; readonly reutilizada: true; readonly estadoDatasetVersion: string }
  | { readonly ok: true; readonly id: string; readonly numero: number; readonly reutilizada: false }
  | { readonly ok: false; readonly motivo: MotivoPreparacionAbortada };

/**
 * Evita acumular DatasetVersion entre corridas de preparacion repetidas
 * -- Y, desde la cuarta ronda de correccion, FALLA CERRADO en vez de
 * autocrear una DatasetVersion nueva (y sobrescribir el archivo de
 * estado) cuando ese archivo no es utilizable para este destino/huella
 * exactos, o cuando referencia un id que ya no existe en la base.
 *
 * `crearNuevaConEstado()` es responsabilidad exclusiva del llamador:
 * DEBE crear la DatasetVersion Y escribir el archivo de estado DENTRO
 * de la MISMA transaccion de base de datos (ver ejecutarModoPreparar) --
 * asi, si la escritura del archivo falla, lanzar dentro de esa
 * transaccion la revierte entera, y nunca queda una DatasetVersion
 * huerfana sin ningun archivo de estado que la referencie (Bloqueo 2,
 * cuarta ronda: "crearDatasetVersionBorrador() confirma su transaccion
 * antes de escribir el archivo" era exactamente el hueco que esto
 * cierra). Esta funcion NUNCA escribe el archivo de estado ella misma.
 */
export async function prepararDatasetVersionIdempotente(
  cliente: ClienteDatasetVersionMinimo,
  lectura: LecturaEstadoAceptacion,
  destinoActual: string,
  huellaOrigen: string,
  crearNuevaConEstado: () => Promise<{ id: string; numero: number }>,
): Promise<ResultadoPreparacionDatasetVersion> {
  const decision = decidirReutilizarDatasetVersion(lectura, destinoActual, huellaOrigen);
  if (!decision.reutilizar) {
    if (decision.motivo === "SIN_ESTADO") {
      // Primera ejecucion real -- nada que proteger, no hay riesgo de
      // sobrescribir la referencia de otra corrida/destino legitimo.
      const creada = await crearNuevaConEstado();
      return { ok: true, id: creada.id, numero: creada.numero, reutilizada: false };
    }
    // ESTADO_CORRUPTO / DESTINO_DISTINTO / HUELLA_DISTINTA -- fallo
    // cerrado: NUNCA crear nada ni sobrescribir el archivo.
    return { ok: false, motivo: decision.motivo };
  }
  if (lectura.tipo !== "valido") {
    // Nunca deberia ocurrir -- decision.reutilizar=true implica, por la
    // logica de decidirReutilizarDatasetVersion(), que lectura.tipo===
    // "valido". TypeScript no puede inferirlo entre `lectura` y
    // `decision` (son variables separadas) -- guard defensivo solamente.
    return { ok: false, motivo: "ESTADO_CORRUPTO" };
  }
  const estadoPrevio = lectura.estado;
  const existente = await cliente.datasetVersion.findUnique({
    where: { id: decision.datasetVersionId },
    select: { estado: true },
  });
  if (existente === null) {
    // El estado referencia un id que NO existe en la base -- NUNCA se
    // autocrea una reposicion silenciosa (ver documentacion del tipo
    // MotivoPreparacionAbortada arriba).
    return { ok: false, motivo: "REFERENCIA_INEXISTENTE" };
  }
  if (existente.estado !== "RETIRADO") {
    // BORRADOR o PUBLICADA -- "la misma corrida en curso", se reutiliza
    // tal cual.
    return {
      ok: true,
      id: decision.datasetVersionId,
      numero: estadoPrevio.datasetVersionNumero,
      reutilizada: true,
      estadoDatasetVersion: existente.estado,
    };
  }
  // RETIRADA -- ciclo de vida normal y esperado (p.ej. tras un
  // --limpiar anterior): crear una nueva es la conducta correcta aqui,
  // a diferencia de REFERENCIA_INEXISTENTE.
  const creada = await crearNuevaConEstado();
  return { ok: true, id: creada.id, numero: creada.numero, reutilizada: false };
}

// ============================================================
// Aislamiento fail-closed antes de --procesar (segunda ronda, sin
// cambios en esta tercera ronda)
// ============================================================

export type MotivoAislamientoInseguro = "FUENTES_AJENAS_ELEGIBLES_PRESENTES";

/** Pura: nunca procesar si existe aunque sea UN HallazgoExpres elegible
 * con huellaOrigen distinto al del fixture en el destino exacto. */
export function evaluarAislamientoFuentes(
  conteoFuentesAjenas: number,
): { ok: true } | { ok: false; motivo: MotivoAislamientoInseguro } {
  if (conteoFuentesAjenas > 0) {
    return { ok: false, motivo: "FUENTES_AJENAS_ELEGIBLES_PRESENTES" };
  }
  return { ok: true };
}

/**
 * Envuelve CUALQUIER invocacion de procesamiento (en produccion, siempre
 * construirODecidirPublicacion() sin modificar) detras del chequeo de
 * aislamiento: `ejecutarProcesamiento` NUNCA se invoca si
 * `contarFuentesAjenas` devuelve > 0.
 */
export async function procesarConAislamiento<T>(
  contarFuentesAjenas: () => Promise<number>,
  ejecutarProcesamiento: () => Promise<T>,
): Promise<
  | { ok: true; resultado: T }
  | { ok: false; motivo: MotivoAislamientoInseguro; conteoFuentesAjenas: number }
> {
  const conteoFuentesAjenas = await contarFuentesAjenas();
  const veredicto = evaluarAislamientoFuentes(conteoFuentesAjenas);
  if (!veredicto.ok) {
    return { ok: false, motivo: veredicto.motivo, conteoFuentesAjenas };
  }
  const resultado = await ejecutarProcesamiento();
  return { ok: true, resultado };
}

// ============================================================
// Bloqueo 3 (tercera ronda) -- "conjunto esperado" persistido, nunca un
// conteo simultaneo como prueba de exclusividad.
// ============================================================

export type MotivoRetiroInseguro =
  | "SIN_PROCESAMIENTO_PREVIO"
  | "CONTEO_CONTRIBUCIONES_CAMBIO"
  | "CONTEO_HALLAZGOS_FIXTURE_CAMBIO";

export interface InsumosSeguridadRetiro {
  readonly totalContribucionesActuales: number;
  readonly contribucionesEsperadas: number | undefined;
  readonly totalHallazgosFixtureActuales: number;
  readonly hallazgosFixtureAlProcesar: number | undefined;
}

/**
 * Pura. Compara el estado ACTUAL contra el "conjunto esperado" que
 * `--procesar` persistio en el momento exacto en que verifico aislamiento
 * y publico -- nunca dos conteos simultaneos entre si (ver cabecera del
 * archivo, Bloqueo 3: eso NO demuestra pertenencia, un conjunto mezclado
 * puede coincidir por coincidencia). Sin ese snapshot (nunca se proceso
 * con exito) -- SIN_PROCESAMIENTO_PREVIO, fail-closed: nunca se asume
 * seguro sin haberlo verificado nunca. Cualquier discrepancia contra el
 * snapshot (en cualquiera de los dos conteos) significa que algo cambio
 * desde el momento verificado -- motivo especifico para cada lado,
 * nunca se retira ni se borra nada en ese caso. Este chequeo NUNCA prueba
 * membresia fila por fila (DatasetContribution no tiene FK hacia la
 * fuente, por diseno) -- la unica garantia estructural completa es
 * destruir la base/branch desechable entera.
 */
export function evaluarSeguridadRetiro(
  insumos: InsumosSeguridadRetiro,
): { ok: true } | { ok: false; motivo: MotivoRetiroInseguro } {
  if (insumos.contribucionesEsperadas === undefined || insumos.hallazgosFixtureAlProcesar === undefined) {
    return { ok: false, motivo: "SIN_PROCESAMIENTO_PREVIO" };
  }
  if (insumos.totalContribucionesActuales !== insumos.contribucionesEsperadas) {
    return { ok: false, motivo: "CONTEO_CONTRIBUCIONES_CAMBIO" };
  }
  if (insumos.totalHallazgosFixtureActuales !== insumos.hallazgosFixtureAlProcesar) {
    return { ok: false, motivo: "CONTEO_HALLAZGOS_FIXTURE_CAMBIO" };
  }
  return { ok: true };
}

/**
 * Envuelve CUALQUIER accion de retiro detras del chequeo de Bloqueo 3:
 * `ejecutarRetiro` NUNCA se invoca si el conjunto esperado persistido no
 * coincide con el estado actual (o nunca existio).
 */
export async function retirarConVerificacion<T>(
  obtenerInsumos: () => Promise<InsumosSeguridadRetiro>,
  ejecutarRetiro: () => Promise<T>,
): Promise<{ ok: true; resultado: T } | ({ ok: false; motivo: MotivoRetiroInseguro } & InsumosSeguridadRetiro)> {
  const insumos = await obtenerInsumos();
  const veredicto = evaluarSeguridadRetiro(insumos);
  if (!veredicto.ok) {
    return { ok: false, motivo: veredicto.motivo, ...insumos };
  }
  const resultado = await ejecutarRetiro();
  return { ok: true, resultado };
}

// ============================================================
// Bloqueo 1 (tercera ronda) -- barrido acotado hasta agotar, nunca
// reportar como completo un trabajo parcial por limite de batchSize.
// ============================================================

export interface ResultadoBarridoAcotado {
  readonly procesadas: number;
  readonly iteraciones: number;
  /** true = se alcanzo el limite de iteraciones sin que una iteracion
   * devolviera procesadas=0 -- POSIBLE trabajo pendiente. El llamador
   * NUNCA debe reportar esto como "completo" ni continuar a un paso
   * irreversible (como borrar la fuente) cuando agotado=true. */
  readonly agotado: boolean;
}

/** Repite `ejecutarLote` hasta que una iteracion procese 0 filas (barrido
 * agotado de verdad) o se alcance `maxIteraciones` -- nunca confia en que
 * una sola llamada (acotada por `batchSize` dentro de `ejecutarLote`) vio
 * todo el trabajo pendiente. */
export async function ejecutarBarridoAcotadoHastaAgotar(
  ejecutarLote: () => Promise<{ procesadas: number }>,
  maxIteraciones: number = 50,
): Promise<ResultadoBarridoAcotado> {
  let totalProcesadas = 0;
  for (let iteracion = 1; iteracion <= maxIteraciones; iteracion++) {
    const resultado = await ejecutarLote();
    totalProcesadas += resultado.procesadas;
    if (resultado.procesadas === 0) {
      return { procesadas: totalProcesadas, iteraciones: iteracion, agotado: false };
    }
  }
  return { procesadas: totalProcesadas, iteraciones: maxIteraciones, agotado: true };
}

function exigirAutorizacionPreparar(): void {
  if (process.env.AUTORIZO_INCREMENTO6_DATASET_SINTETICO_ACEPTACION !== "si") {
    throw new Error("AUTORIZACION_PREPARACION_FIXTURE_FALTANTE");
  }
}

function exigirAutorizacionProcesar(): void {
  if (process.env.AUTORIZO_INCREMENTO6_PROCESAMIENTO_DATASET_SINTETICO !== "si") {
    throw new Error("AUTORIZACION_PROCESAMIENTO_FIXTURE_FALTANTE");
  }
}

function exigirAutorizacionLimpiar(): void {
  if (process.env.AUTORIZO_INCREMENTO6_LIMPIEZA_DATASET_SINTETICO !== "si") {
    throw new Error("AUTORIZACION_LIMPIEZA_FIXTURE_FALTANTE");
  }
}

function rutaArchivoEstado(): string {
  return process.env.DATASET_SINTETICO_ARCHIVO_ESTADO ?? join(__dirname, ".estado-dataset-sintetico-aceptacion.json");
}

async function contarFuentesAjenas(cliente: { $queryRaw: (...args: unknown[]) => Promise<unknown> }): Promise<number> {
  const filas = (await cliente.$queryRaw`
    SELECT count(*)::int AS total
    FROM hallazgos_expres h
    JOIN evaluaciones_expres_v2 e ON e.id = h."evaluacionExpresV2Id"
    WHERE e."huellaOrigen" IS DISTINCT FROM ${HUELLA_ORIGEN_FIXTURE}
  `) as Array<{ total: bigint | number }>;
  return Number(filas[0]?.total ?? 0);
}

async function contarHallazgosFixtureActuales(
  cliente: { $queryRaw: (...args: unknown[]) => Promise<unknown> },
): Promise<number> {
  const filas = (await cliente.$queryRaw`
    SELECT count(*)::int AS total
    FROM hallazgos_expres h
    JOIN evaluaciones_expres_v2 e ON e.id = h."evaluacionExpresV2Id"
    WHERE e."huellaOrigen" = ${HUELLA_ORIGEN_FIXTURE}
  `) as Array<{ total: bigint | number }>;
  return Number(filas[0]?.total ?? 0);
}

// ============================================================
// Bloqueo 1 (cuarta ronda, 2026-12-07): procesadas===0 NO demuestra que
// no quedan candidatos -- invalidarExportacionesPorDatasetRetirado()/
// limpiarObjetosExportacionCancelada() tambien devuelven procesadas=0
// cuando SI encontraron filas pero la eliminacion en R2 fallo para
// todas (las saltan para reintentar, nunca las cuentan como
// procesadas). Antes de borrar la fuente y el archivo de estado, se
// verifica EXPLICITAMENTE (consulta aparte, nunca inferida del conteo
// del barrido) que no quedan candidatos reales para este
// datasetVersionId.
// ============================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
async function contarSolicitudesPendientesInvalidacion(cliente: any, datasetVersionId: string): Promise<number> {
  return cliente.solicitudExportacionInvestigador.count({
    where: {
      datasetVersion: { estado: "RETIRADO" },
      estado: { in: ["PENDIENTE", "PROCESANDO", "COMPLETADA"] },
      datasetVersionId,
    },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
async function contarSolicitudesCanceladasConObjetoPendiente(cliente: any, datasetVersionId: string): Promise<number> {
  return cliente.solicitudExportacionInvestigador.count({
    where: {
      estado: "CANCELADA",
      objetoStorageKey: { not: null },
      datasetVersionId,
    },
  });
}

export type MotivoLimpiezaIncompleta = "LIMITE_ITERACIONES_ALCANZADO" | "CANDIDATOS_PENDIENTES_TRAS_BARRIDO";

export interface VerificacionBarridoCompleto {
  readonly invalidacionAgotada: boolean;
  readonly limpiezaHuerfanosAgotada: boolean;
  readonly quedanSolicitudesPorInvalidar: number;
  readonly quedanObjetosCanceladosPorPurgar: number;
}

/**
 * Pura. Decide si es seguro borrar la fuente sintetica y limpiar el
 * archivo de estado tras los barridos de invalidacion/purga. NUNCA
 * confia unicamente en que un barrido haya reportado `agotado: false`
 * (eso solo significa "una ronda proceso 0 filas", nunca "no quedan
 * candidatos" -- ver nota de cabecera de esta seccion): exige ADEMAS
 * que una consulta explicita confirme 0 candidatos restantes para este
 * datasetVersionId. Cualquiera de las dos senales de incompletitud
 * (limite de iteraciones alcanzado, o candidatos que persisten pese a
 * que el barrido se detuvo) hace fallar cerrado -- nunca se anuncia una
 * limpieza completa que no lo esta.
 */
export function evaluarLimpiezaCompleta(
  v: VerificacionBarridoCompleto,
): { completa: true } | { completa: false; motivo: MotivoLimpiezaIncompleta } {
  if (v.invalidacionAgotada || v.limpiezaHuerfanosAgotada) {
    return { completa: false, motivo: "LIMITE_ITERACIONES_ALCANZADO" };
  }
  if (v.quedanSolicitudesPorInvalidar > 0 || v.quedanObjetosCanceladosPorPurgar > 0) {
    return { completa: false, motivo: "CANDIDATOS_PENDIENTES_TRAS_BARRIDO" };
  }
  return { completa: true };
}

// ============================================================
// Bloqueo unico (quinta ronda, 2026-12-07): "sin snapshot" NO implica
// "BORRADOR vacio" -- ver nota de cabecera del archivo. Antes de borrar
// la fuente y tocar el archivo de estado para una DatasetVersion sin
// snapshot de Bloqueo 3 persistido, se consulta EXPLICITAMENTE su estado
// actual y los totales reales de DatasetContribution/
// SolicitudExportacionInvestigador -- nunca se infiere del archivo de
// estado ni se reconstruye un snapshot a partir de estos conteos.
// ============================================================

export type MotivoLimpiezaSinSnapshotInsegura =
  | "DATASET_INEXISTENTE"
  | "ESTADO_INESPERADO"
  | "CONTRIBUCIONES_PRESENTES"
  | "SOLICITUDES_PRESENTES";

export interface InsumosLimpiezaSinSnapshot {
  /** null si la DatasetVersion referenciada ya no existe en la base. */
  readonly estadoDatasetVersion: string | null;
  readonly totalContribuciones: number;
  readonly totalSolicitudes: number;
}

/**
 * Pura. Decide si es seguro borrar la fuente sintetica y retirar la
 * DatasetVersion cuando el archivo de estado NO tiene snapshot de
 * Bloqueo 3 persistido (nunca se guardo `contribucionesEsperadas`/
 * `hallazgosFixtureAlProcesar`). Exige las TRES senales simultaneamente
 * -- BORRADOR, 0 contribuciones, 0 solicitudes -- para el unico caso
 * seguro ("nunca se proceso con exito, de verdad vacio"). Cualquier otra
 * combinacion (PUBLICADO, RETIRADO inesperado, contribuciones>0,
 * solicitudes>0, o dataset inexistente) falla cerrado: un procesamiento
 * incompleto-tras-persistir-checkpoint, completo-sin-publicar, o
 * publicado-con-fallo-posterior-al-guardar-el-snapshot pueden dejar
 * trabajo real sin que el archivo de estado lo refleje, y esta funcion
 * nunca intenta reconstruir el snapshot ausente a partir de estos
 * conteos -- solo confirma si el caso realmente vacio esta demostrado.
 */
export function evaluarLimpiezaSinSnapshot(
  insumos: InsumosLimpiezaSinSnapshot,
): { ok: true } | { ok: false; motivo: MotivoLimpiezaSinSnapshotInsegura } {
  if (insumos.estadoDatasetVersion === null) {
    return { ok: false, motivo: "DATASET_INEXISTENTE" };
  }
  if (insumos.estadoDatasetVersion !== "BORRADOR") {
    return { ok: false, motivo: "ESTADO_INESPERADO" };
  }
  if (insumos.totalContribuciones > 0) {
    return { ok: false, motivo: "CONTRIBUCIONES_PRESENTES" };
  }
  if (insumos.totalSolicitudes > 0) {
    return { ok: false, motivo: "SOLICITUDES_PRESENTES" };
  }
  return { ok: true };
}

async function obtenerInsumosLimpiezaSinSnapshot(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
  cliente: any,
  datasetVersionId: string,
): Promise<InsumosLimpiezaSinSnapshot> {
  const [filaVersion, totalContribuciones, totalSolicitudes] = await Promise.all([
    cliente.datasetVersion.findUnique({ where: { id: datasetVersionId }, select: { estado: true } }),
    cliente.datasetContribution.count({ where: { datasetVersionId } }),
    cliente.solicitudExportacionInvestigador.count({ where: { datasetVersionId } }),
  ]);
  return {
    estadoDatasetVersion: filaVersion?.estado ?? null,
    totalContribuciones,
    totalSolicitudes,
  };
}

function describirMotivoLimpiezaSinSnapshotInsegura(
  motivo: MotivoLimpiezaSinSnapshotInsegura,
  insumos: InsumosLimpiezaSinSnapshot,
): string {
  switch (motivo) {
    case "DATASET_INEXISTENTE":
      return "la DatasetVersion referenciada por el archivo de estado ya no existe en la base";
    case "ESTADO_INESPERADO":
      return `el estado actual de la DatasetVersion es ${insumos.estadoDatasetVersion} (se esperaba BORRADOR para el caso vacio)`;
    case "CONTRIBUCIONES_PRESENTES":
      return `existen ${insumos.totalContribuciones} DatasetContribution asociadas (se esperaban 0)`;
    case "SOLICITUDES_PRESENTES":
      return `existen ${insumos.totalSolicitudes} SolicitudExportacionInvestigador asociadas (se esperaban 0)`;
  }
}

async function main() {
  const ejecutar = process.argv.includes("--ejecutar");
  const procesar = process.argv.includes("--procesar");
  const limpiar = process.argv.includes("--limpiar");

  if (procesar && limpiar) {
    console.error("--procesar y --limpiar son mutuamente excluyentes -- elegir exactamente un modo. Abortado antes de conectarse a nada.");
    process.exitCode = 1;
    return;
  }
  const modo: "preparar" | "procesar" | "limpiar" = procesar ? "procesar" : limpiar ? "limpiar" : "preparar";

  const cantidadCruda = process.env.DATASET_SINTETICO_CANTIDAD_ORGANIZACIONES;
  const cantidad = cantidadCruda ? Number(cantidadCruda) : CANTIDAD_ORGANIZACIONES_DEFAULT;
  if (modo === "preparar") {
    const veredictoCantidad = validarCantidadOrganizaciones(cantidad);
    if (!veredictoCantidad.ok) {
      const mensajes: Record<MotivoCantidadInvalida, string> = {
        CANTIDAD_NO_ENTERA_POSITIVA:
          `DATASET_SINTETICO_CANTIDAD_ORGANIZACIONES debe ser un entero positivo (recibido: "${cantidadCruda}") -- abortado antes de conectarse a nada.`,
        CANTIDAD_BAJO_UMBRAL_K_ANONIMATO: `DATASET_SINTETICO_CANTIDAD_ORGANIZACIONES (${cantidad}) no puede ser menor que el umbral real de k-anonimato (${UMBRAL_K_ANONIMATO_DEFAULT}) -- un fixture mas chico nunca podria publicarse. Abortado antes de conectarse a nada.`,
      };
      console.error(mensajes[veredictoCantidad.motivo]);
      process.exitCode = 1;
      return;
    }
  }

  const DATABASE_URL = process.env.DATASET_SINTETICO_DATABASE_URL;
  if (!DATABASE_URL) {
    console.error(
      "DATASET_SINTETICO_DATABASE_URL es obligatoria (credencial chainpulse_app -- NUNCA DATABASE_URL_PLATAFORMA_ADMIN) -- abortado antes de conectarse a nada.",
    );
    process.exitCode = 1;
    return;
  }

  const { construirClientePrueba, desconectarClientePrueba } = await import(
    "../../src/infra/pruebaRevocacion/clientePrueba"
  );
  const { resumenUrl, destinoConfirmado, exigirEntornoConfirmado, verificarRolConexion, ROL_APP_ESPERADO } =
    await import("../../src/infra/pruebaRevocacion/destinoPrueba");

  const destino = resumenUrl("DATASET_SINTETICO_DATABASE_URL", DATABASE_URL);
  const destinoId = destinoConfirmado(destino);
  const etiquetaModo = { preparar: "PREPARACION", procesar: "PROCESAMIENTO", limpiar: "LIMPIEZA" }[modo];
  console.log(`Modo: ${etiquetaModo} -- ${ejecutar ? "EJECUCION (--ejecutar)" : "DIAGNOSTICO (solo lectura -- agregar --ejecutar para continuar)"}`);
  console.log(`Destino: ${destinoId} (la credencial nunca se imprime).`);
  console.log(`Marcador del fixture (huellaOrigen): ${HUELLA_ORIGEN_FIXTURE}`);
  if (modo === "preparar") {
    console.log(`Cantidad objetivo de organizaciones sinteticas: ${cantidad} (umbral real: ${UMBRAL_K_ANONIMATO_DEFAULT}).`);
  }
  console.log("");

  try {
    exigirEntornoConfirmado(destino);
    if (ejecutar) {
      if (modo === "preparar") exigirAutorizacionPreparar();
      if (modo === "procesar") exigirAutorizacionProcesar();
      if (modo === "limpiar") exigirAutorizacionLimpiar();
    }
    console.log(`Destino confirmado: ${destinoConfirmado(destino)}. Autorizacion (si aplica) confirmada.`);
  } catch (err) {
    console.error(`No se pudo confirmar destino/autorizacion -- ${etiquetaSegura(err)}. No se registró el detalle crudo del error. Abortado antes de conectarse a nada.`);
    process.exitCode = 1;
    return;
  }

  const cliente = construirClientePrueba(DATABASE_URL, "datasetSinteticoAceptacion");
  const almacenEstado = construirAlmacenEstadoArchivo(rutaArchivoEstado());
  try {
    const veredicto = await verificarRolConexion(cliente, "datasetSinteticoAceptacion", ROL_APP_ESPERADO);
    console.log(`Rol efectivo confirmado: ${veredicto.usuarioActual} (esperado: ${ROL_APP_ESPERADO}).`);

    if (modo === "limpiar") {
      await ejecutarModoLimpiar(cliente, almacenEstado, destinoId, ejecutar);
      return;
    }
    if (modo === "procesar") {
      await ejecutarModoProcesar(cliente, almacenEstado, destinoId, ejecutar);
      return;
    }
    await ejecutarModoPreparar(cliente, almacenEstado, destinoId, cantidad, ejecutar);
  } catch (err) {
    console.error(`No se pudo completar la operacion -- ${etiquetaSegura(err)}. No se registró el detalle crudo del error.`);
    process.exitCode = 1;
  } finally {
    await desconectarClientePrueba(cliente, "datasetSinteticoAceptacion");
  }
}

function describirAbortoPreparacion(motivo: Exclude<MotivoNoReutilizable, "SIN_ESTADO">): string {
  const explicacion: Record<Exclude<MotivoNoReutilizable, "SIN_ESTADO">, string> = {
    ESTADO_CORRUPTO: "el archivo de estado existe pero no se pudo interpretar (corrupto, de forma inesperada, o de una version incompatible de este script)",
    DESTINO_DISTINTO: "el archivo de estado pertenece a OTRO destino",
    HUELLA_DISTINTA: "el archivo de estado pertenece a otra version/huella de fixture",
  };
  return (
    `PREPARACION ABORTADA -- ${explicacion[motivo]} (motivo: ${motivo}). Por disciplina de fallo cerrado (Bloqueo 2, cuarta ronda de correccion), esta corrida NO crea fixture ni DatasetVersion, y NO sobrescribe el archivo de estado -- podria pertenecer a otra corrida/destino legitimo cuya unica referencia se perderia al sobrescribirlo. Usar un DATASET_SINTETICO_ARCHIVO_ESTADO distinto para este destino, o investigar/resolver manualmente (confirmar a mano si el archivo actual pertenece a otra corrida legitima) antes de volver a intentarlo.`
  );
}

function describirAbortoPreparacionPosCreacion(motivo: MotivoPreparacionAbortada): string {
  const explicacion: Record<MotivoPreparacionAbortada, string> = {
    ESTADO_CORRUPTO: "el archivo de estado no se pudo interpretar",
    DESTINO_DISTINTO: "el archivo de estado pertenece a otro destino",
    HUELLA_DISTINTA: "el archivo de estado pertenece a otra version/huella de fixture",
    REFERENCIA_INEXISTENTE:
      "el archivo de estado referencia un datasetVersionId que YA NO EXISTE en la base -- la causa mas probable es que una corrida anterior escribio el archivo de estado con exito pero el COMMIT de la transaccion que creaba esa DatasetVersion fallo despues",
  };
  return `PREPARACION ABORTADA -- ${explicacion[motivo]} (motivo: ${motivo}). Esta corrida NO crea una DatasetVersion nueva automaticamente -- investigar manualmente (confirmar si esa DatasetVersion existe de verdad en este destino) antes de continuar.`;
}

async function ejecutarModoPreparar(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003 que el resto del archivo.
  cliente: any,
  almacenEstado: AlmacenEstadoAceptacion,
  destinoId: string,
  cantidad: number,
  ejecutar: boolean,
): Promise<void> {
  const existentes: Array<{ id: string }> = await cliente.$queryRaw`
    SELECT id FROM public.evaluaciones_expres_v2 WHERE "huellaOrigen" = ${HUELLA_ORIGEN_FIXTURE}
  `;
  console.log(`Filas de fixture ya existentes (EvaluacionExpresV2 con esta huellaOrigen): ${existentes.length}.`);

  // FALLO CERRADO -- validar el archivo de estado ANTES de crear nada
  // (ni fixture ni DatasetVersion), incluso en modo diagnostico (Bloqueo
  // 2, cuarta ronda: "las filas del fixture se insertan antes de validar
  // ese estado" era exactamente el hueco que esto cierra).
  const lectura = almacenEstado.leer();
  const decisionTemprana = decidirReutilizarDatasetVersion(lectura, destinoId, HUELLA_ORIGEN_FIXTURE);
  const motivoAbortoTemprano: Exclude<MotivoNoReutilizable, "SIN_ESTADO"> | undefined =
    !decisionTemprana.reutilizar && decisionTemprana.motivo !== "SIN_ESTADO" ? decisionTemprana.motivo : undefined;
  if (motivoAbortoTemprano) {
    console.log(describirAbortoPreparacion(motivoAbortoTemprano));
  }

  if (!ejecutar) {
    console.log("");
    console.log("Modo diagnostico: no se insertó nada. Volver a correr con --ejecutar para continuar.");
    return;
  }

  if (motivoAbortoTemprano) {
    console.error(describirAbortoPreparacion(motivoAbortoTemprano));
    process.exitCode = 1;
    return;
  }

  const cuestionarioVersion: Array<{ id: string }> = await cliente.$queryRaw`
    SELECT id FROM public.cuestionario_versiones
    WHERE codigo = 'evaluacion-expres-v2' AND estado = 'PUBLICADA'
    ORDER BY numero DESC
    LIMIT 1
  `;
  const version = cuestionarioVersion[0];
  if (!version) {
    console.error(
      "No existe ninguna CuestionarioVersion PUBLICADA de 'evaluacion-expres-v2' en este destino -- este script NUNCA crea una. Abortado, no se insertó nada.",
    );
    process.exitCode = 1;
    return;
  }
  console.log(`CuestionarioVersion reutilizada (solo lectura): id=${version.id}.`);

  const faltantes = Math.max(0, cantidad - existentes.length);
  if (faltantes === 0) {
    console.log(`Ya existen >= ${cantidad} organizaciones de fixture -- no se crea ninguna fila nueva (preparacion idempotente).`);
  } else {
    const especificaciones = construirEspecificacionesFixture(faltantes, new Date());
    let creadas = 0;
    for (const espec of especificaciones) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
      await cliente.$transaction(async (tx: any) => {
        const evaluacion = await tx.evaluacionExpresV2.create({
          data: { cuestionarioVersionId: version.id, ...espec.evaluacion },
          select: { id: true },
        });
        await tx.consentimientoExpres.create({
          data: { evaluacionExpresV2Id: evaluacion.id, ...espec.consentimiento },
        });
        await tx.hallazgoExpres.create({
          data: { evaluacionExpresV2Id: evaluacion.id, ...espec.hallazgo },
        });
      });
      creadas += 1;
    }
    console.log(`Organizaciones sinteticas nuevas creadas: ${creadas} (ya existian ${existentes.length}; total ahora: ${existentes.length + creadas}).`);
  }

  const { crearDatasetVersionBorrador } = await import("../../src/infra/investigacion/construccionDataset");

  let resultado: ResultadoPreparacionDatasetVersion;
  try {
    resultado = await prepararDatasetVersionIdempotente(cliente, lectura, destinoId, HUELLA_ORIGEN_FIXTURE, async () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
      cliente.$transaction(async (tx: any) => {
        const creada = await crearDatasetVersionBorrador(tx);
        // Escribir el estado DENTRO de la misma transaccion -- Bloqueo 2,
        // cuarta ronda: si esto lanza, el throw revierte la transaccion
        // entera (la creacion de la DatasetVersion incluida), asi que
        // NUNCA queda una fila huerfana sin ningun archivo de estado que
        // la referencie.
        try {
          almacenEstado.escribir({
            huellaOrigen: HUELLA_ORIGEN_FIXTURE,
            destino: destinoId,
            datasetVersionId: creada.id,
            datasetVersionNumero: creada.numero,
            actualizadoEn: new Date().toISOString(),
          });
        } catch (err) {
          throw new Error(`FALLO_ESCRITURA_ESTADO_TRAS_CREAR_DATASETVERSION: ${etiquetaSegura(err)}`);
        }
        return creada;
      }),
    );
  } catch (err) {
    console.error("");
    console.error(
      `PREPARACION ABORTADA -- no se pudo crear la DatasetVersion de forma segura: ${etiquetaSegura(err)}. Si la causa fue un fallo al escribir el archivo de estado, la transaccion de base de datos se revirtio -- nunca queda una DatasetVersion huerfana sin estado que la referencie. Corregir el acceso/espacio del archivo de estado y reintentar.`,
    );
    process.exitCode = 1;
    return;
  }

  if (!resultado.ok) {
    console.error("");
    console.error(describirAbortoPreparacionPosCreacion(resultado.motivo));
    process.exitCode = 1;
    return;
  }

  console.log("");
  console.log(
    resultado.reutilizada
      ? `DatasetVersion REUTILIZADA (idempotente -- no se creo una segunda): id=${resultado.id}, numero=${resultado.numero}, estado actual=${resultado.estadoDatasetVersion}.`
      : `DatasetVersion BORRADOR creada: id=${resultado.id}, numero=${resultado.numero}.`,
  );
  console.log('Lista para el modo "--procesar" -- este script NUNCA la publica el mismo.');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
async function ejecutarModoProcesar(cliente: any, almacenEstado: AlmacenEstadoAceptacion, destinoId: string, ejecutar: boolean): Promise<void> {
  const lectura = almacenEstado.leer();
  const decision = decidirReutilizarDatasetVersion(lectura, destinoId, HUELLA_ORIGEN_FIXTURE);
  if (!decision.reutilizar) {
    console.error(
      `No hay ninguna DatasetVersion rastreada PARA ESTE DESTINO Y FIXTURE (motivo: ${decision.motivo}) -- correr primero el modo de preparacion (sin flags de modo) con --ejecutar contra este mismo destino. Abortado.`,
    );
    process.exitCode = 1;
    return;
  }
  if (lectura.tipo !== "valido") {
    // Nunca deberia ocurrir -- decision.reutilizar=true implica, por la
    // logica de decidirReutilizarDatasetVersion(), que lectura.tipo===
    // "valido". TypeScript no puede inferirlo entre `lectura` y `decision`
    // (son variables separadas) -- guard defensivo solamente.
    console.error("Estado inconsistente de forma inesperada (nunca deberia ocurrir) -- abortado.");
    process.exitCode = 1;
    return;
  }
  const estadoPrevio = lectura.estado;
  const datasetVersionId = decision.datasetVersionId;
  console.log(`DatasetVersion rastreada: id=${datasetVersionId}.`);

  const conteoFuentesAjenas = await contarFuentesAjenas(cliente);
  console.log(`Fuentes ELEGIBLES ajenas al fixture (HallazgoExpres con huellaOrigen distinto): ${conteoFuentesAjenas}.`);
  console.log(
    conteoFuentesAjenas === 0
      ? "Chequeo de aislamiento: OK -- ninguna fuente ajena elegible en este destino."
      : "Chequeo de aislamiento: FALLA -- existen fuentes ajenas elegibles. Este destino NO es exclusivo del fixture; --procesar se niega a continuar.",
  );

  if (!ejecutar) {
    console.log("");
    console.log("Modo diagnostico: no se proceso nada. Volver a correr con --procesar --ejecutar para continuar.");
    return;
  }

  const { construirODecidirPublicacion } = await import("../../src/infra/investigacion/construccionDataset");
  const resultado = await procesarConAislamiento(
    () => Promise.resolve(conteoFuentesAjenas),
    () => construirODecidirPublicacion(cliente, datasetVersionId, "aceptacion-manual-incremento6"),
  );

  console.log("");
  if (!resultado.ok) {
    console.error(
      `Procesamiento ABORTADO -- ${resultado.motivo} (${resultado.conteoFuentesAjenas} fuente(s) ajena(s) elegible(s)). No se invoco construirODecidirPublicacion(). Este destino no es seguro para --procesar: usar una base/branch Neon desechable y exclusiva.`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Procesamiento completado: ${JSON.stringify(resultado.resultado)}`);

  const r = resultado.resultado;
  if (!r.ok) {
    console.error(`Desviacion: la DatasetVersion no se pudo reclamar (${r.motivo}) -- no se persiste ningun snapshot.`);
    process.exitCode = 1;
    return;
  }
  if (!r.completo) {
    console.log('Procesamiento INCOMPLETO en esta invocacion (demasiados lotes para una sola llamada) -- volver a correr "--procesar --ejecutar" para continuar. No se persiste snapshot todavia.');
    return;
  }
  if (!r.publicado) {
    console.error(
      "Desviacion: el procesamiento termino completo pero NO publico (revisar manifiesto.evaluacion.detalle -- motivo probable BAJO_UMBRAL_K_ANONIMATO). Con la combinacion fija que siembra este arnes esto no deberia ocurrir. No se persiste snapshot (la DatasetVersion sigue disponible para reintentar tras agregar mas fixture).",
    );
    process.exitCode = 1;
    return;
  }

  // Momento exacto en que sabemos (aislamiento verificado + publicacion
  // exitosa) que el conteo es confiable -- Bloqueo 3: se persiste AHORA,
  // nunca se recalcula "en frio" despues.
  const [filaVersion, hallazgosFixtureAlProcesar] = await Promise.all([
    cliente.datasetVersion.findUnique({ where: { id: datasetVersionId }, select: { totalContribuciones: true } }),
    contarHallazgosFixtureActuales(cliente),
  ]);
  const contribucionesEsperadas: number = filaVersion?.totalContribuciones ?? 0;

  try {
    almacenEstado.escribir({
      ...estadoPrevio,
      destino: destinoId,
      datasetVersionId,
      actualizadoEn: new Date().toISOString(),
      contribucionesEsperadas,
      hallazgosFixtureAlProcesar,
      procesadoEn: new Date().toISOString(),
    });
  } catch (err) {
    console.error(
      `ADVERTENCIA: el procesamiento se publico correctamente (contribucionesEsperadas=${contribucionesEsperadas}, hallazgosFixtureAlProcesar=${hallazgosFixtureAlProcesar}), pero el snapshot no se pudo persistir en el archivo de estado -- ${etiquetaSegura(err)}. Sin ese snapshot, "--limpiar" fallara cerrado (SIN_PROCESAMIENTO_PREVIO) hasta que esto se corrija a mano.`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Snapshot de Bloqueo 3 persistido: contribucionesEsperadas=${contribucionesEsperadas}, hallazgosFixtureAlProcesar=${hallazgosFixtureAlProcesar}.`);
}

async function ejecutarModoLimpiar(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
  cliente: any,
  almacenEstado: AlmacenEstadoAceptacion,
  destinoId: string,
  ejecutar: boolean,
): Promise<void> {
  const existentes: Array<{ id: string }> = await cliente.$queryRaw`
    SELECT id FROM public.evaluaciones_expres_v2 WHERE "huellaOrigen" = ${HUELLA_ORIGEN_FIXTURE}
  `;
  console.log(`Filas de fixture existentes (EvaluacionExpresV2 con esta huellaOrigen): ${existentes.length}.`);

  const lectura = almacenEstado.leer();
  const decision = decidirReutilizarDatasetVersion(lectura, destinoId, HUELLA_ORIGEN_FIXTURE);
  console.log(
    decision.reutilizar
      ? `Estado utilizable para este destino: datasetVersionId=${decision.datasetVersionId}.`
      : `Estado NO utilizable para este destino (motivo: ${decision.motivo}).`,
  );

  if (!ejecutar) {
    console.log("");
    console.log(
      existentes.length === 0 && !decision.reutilizar
        ? "Modo diagnostico: no hay nada que limpiar. Idempotente -- no se escribiria nada."
        : "Modo diagnostico: --ejecutar intentaria retirar/invalidar/purgar/borrar segun corresponda (ver mensajes de arriba). Volver a correr con --limpiar --ejecutar para continuar.",
    );
    return;
  }

  if (!decision.reutilizar) {
    if (existentes.length === 0) {
      console.log("");
      console.log("Limpieza idempotente: no hay ninguna fila de fixture ni estado utilizable para este destino -- no se eliminó/retiró nada.");
      return;
    }
    console.error("");
    console.error(
      `LIMPIEZA ABORTADA -- existen ${existentes.length} fila(s) de fixture pero el estado local NO es utilizable para este destino (motivo: ${decision.motivo}). Por disciplina de fallo cerrado, esta corrida NO borra la fuente sintetica ni retira ninguna DatasetVersion -- podria dejar huerfana una DatasetVersion de otra corrida, o actuar sobre el destino equivocado. Investigar manualmente (ver limitacion documentada en la cabecera del script) antes de continuar.`,
    );
    process.exitCode = 1;
    return;
  }

  if (lectura.tipo !== "valido") {
    // Nunca deberia ocurrir -- decision.reutilizar=true implica, por la
    // logica de decidirReutilizarDatasetVersion(), que lectura.tipo===
    // "valido". TypeScript no puede inferirlo entre `lectura` y `decision`
    // (son variables separadas) -- guard defensivo solamente.
    console.error("Estado inconsistente de forma inesperada (nunca deberia ocurrir) -- abortado.");
    process.exitCode = 1;
    return;
  }
  const datasetVersionId = decision.datasetVersionId;
  const estadoActual = lectura.estado;

  if (estadoActual.contribucionesEsperadas === undefined || estadoActual.hallazgosFixtureAlProcesar === undefined) {
    // FALLO CERRADO (bloqueo unico, quinta ronda de correccion): "sin
    // snapshot" NUNCA implica "BORRADOR, sin contribuciones ni
    // solicitudes" -- se consulta el estado REAL antes de decidir nada.
    const insumosSinSnapshot = await obtenerInsumosLimpiezaSinSnapshot(cliente, datasetVersionId);
    const veredictoSinSnapshot = evaluarLimpiezaSinSnapshot(insumosSinSnapshot);

    if (!veredictoSinSnapshot.ok) {
      console.error("");
      console.error(
        `LIMPIEZA ABORTADA -- no hay snapshot de Bloqueo 3 persistido para esta DatasetVersion (id=${datasetVersionId}), y la verificacion explicita del estado real descarta que sea el caso seguro de "nunca se proceso con exito, de verdad vacio": ${describirMotivoLimpiezaSinSnapshotInsegura(veredictoSinSnapshot.motivo, insumosSinSnapshot)}. Un procesamiento incompleto tras persistir checkpoint, completo-sin-publicar, o publicado-con-fallo-posterior-al-guardar-el-snapshot puede dejar contribuciones/solicitudes reales sin que el archivo de estado lo refleje -- esta corrida NUNCA reconstruye el snapshot ausente a partir de estos conteos. NO se borra la fuente sintetica ni se toca el archivo de estado. Investigar manualmente (ver nota de Bloqueo unico, quinta ronda, en la cabecera del script) antes de continuar.`,
      );
      process.exitCode = 1;
      return;
    }

    // El chequeo de arriba (fuera de cualquier transaccion) es solo para
    // diagnostico/mensajes tempranos -- la decision irreversible la toma
    // SIEMPRE retirarDatasetVersionBorradorVacio() mas abajo, reverificando
    // todo DENTRO de su propia transaccion bajo un SELECT ... FOR UPDATE
    // (bloqueo unico, SEXTA ronda de correccion: el chequeo de arriba por
    // si solo deja un TOCTOU real -- entre ese chequeo y el retiro, el job
    // de construccion real puede insertar una DatasetContribution
    // mientras la DatasetVersion sigue BORRADOR; el FOR UPDATE dentro de
    // la transaccion de abajo bloquea precisamente esa insercion
    // concurrente hasta que termina, cerrando la ventana). Retirar
    // (BORRADOR -> RETIRADO, transicion NUEVA y acotada a este caso
    // exacto) en vez de solo limpiar el archivo de estado evita dejar la
    // DatasetVersion huerfana/acumulable -- el mismo problema de fondo que
    // el Bloqueo 2 de la cuarta ronda, ahora en el lado de --limpiar.
    // Nunca un hard-delete (append-only).
    const { retirarDatasetVersionBorradorVacio } = await import("../../src/infra/investigacion/retiroDataset");
    const ahora = new Date();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
    const retiro = await cliente.$transaction((tx: any) => retirarDatasetVersionBorradorVacio(tx, datasetVersionId, ahora));
    if (!retiro.retirado) {
      // La reverificacion ATOMICA (dentro del FOR UPDATE) encontro algo
      // distinto de lo que vio el chequeo externo de arriba -- el caso
      // central de este bloqueo: una contribucion/solicitud aparecio (o el
      // estado/la fila cambiaron) justo en la ventana entre ambos
      // chequeos. Fallar cerrado: nunca borrar la fuente ni el archivo de
      // estado sin que el retiro mismo lo confirme.
      console.error("");
      console.error(
        `LIMPIEZA ABORTADA -- el retiro atomico de la DatasetVersion BORRADOR vacia (id=${datasetVersionId}) no se confirmo (motivo: ${retiro.motivo}). La verificacion previa (fuera de transaccion) via el caso vacio, pero la reverificacion dentro de la transaccion -- bajo SELECT ... FOR UPDATE, que cierra la ventana de carrera con el job de construccion real -- encontro algo distinto (posible contribucion/solicitud concurrente, o un cambio de estado). NO se borra la fuente sintetica ni se toca el archivo de estado. Investigar manualmente.`,
      );
      process.exitCode = 1;
      return;
    }

    if (existentes.length > 0) {
      const resultado = await cliente.evaluacionExpresV2.deleteMany({ where: construirFiltroBorradoFixture() });
      console.log(`Fuente sintetica eliminada (DatasetVersion BORRADOR vacia, nunca procesada con exito): ${resultado.count} EvaluacionExpresV2.`);
    } else {
      console.log("No hay filas de fixture que borrar (DatasetVersion BORRADOR vacia, nunca procesada con exito).");
    }
    try {
      almacenEstado.escribir(null);
    } catch (err) {
      console.error(
        `ADVERTENCIA: la DatasetVersion se retiro y la fuente se borro correctamente, pero el archivo de estado no se pudo limpiar -- ${etiquetaSegura(err)}.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log("Limpieza completada (DatasetVersion BORRADOR vacia retirada -- nunca queda huerfana/acumulable).");
    return;
  }

  const { ClienteAlmacenamientoExportacionR2 } = await import("../../src/infra/investigacion/almacenamientoExportacion");
  const { invalidarExportacionesPorDatasetRetirado, limpiarObjetosExportacionCancelada } = await import(
    "../../src/infra/investigacion/exportacionMantenimiento"
  );
  const { retirarDatasetVersion } = await import("../../src/infra/investigacion/retiroDataset");
  const almacenamiento = new ClienteAlmacenamientoExportacionR2();

  const obtenerInsumos = async (): Promise<InsumosSeguridadRetiro> => {
    const [filaVersion, totalHallazgosFixtureActuales] = await Promise.all([
      cliente.datasetVersion.findUnique({ where: { id: datasetVersionId }, select: { totalContribuciones: true } }),
      contarHallazgosFixtureActuales(cliente),
    ]);
    return {
      totalContribucionesActuales: filaVersion?.totalContribuciones ?? 0,
      contribucionesEsperadas: estadoActual.contribucionesEsperadas,
      totalHallazgosFixtureActuales,
      hallazgosFixtureAlProcesar: estadoActual.hallazgosFixtureAlProcesar,
    };
  };

  const resultadoRetiro = await retirarConVerificacion(obtenerInsumos, async () => {
    const ahora = new Date();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
    const retiro = await cliente.$transaction((tx: any) => retirarDatasetVersion(tx, datasetVersionId, ahora));
    const invalidacion = await ejecutarBarridoAcotadoHastaAgotar(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
      cliente.$transaction((tx: any) =>
        invalidarExportacionesPorDatasetRetirado(tx, almacenamiento, { ahora: () => ahora, datasetVersionId }),
      ),
    );
    const limpiezaHuerfanos = await ejecutarBarridoAcotadoHastaAgotar(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mismo criterio ADR-0003.
      cliente.$transaction((tx: any) => limpiarObjetosExportacionCancelada(tx, almacenamiento, { datasetVersionId })),
    );
    // Verificacion EXPLICITA (Bloqueo 1, cuarta ronda) -- nunca se infiere
    // "no quedan candidatos" solo de que el barrido haya reportado
    // agotado=false: una ronda que proceso 0 puede deberse a que TODAS
    // las eliminaciones en R2 fallaron para los candidatos restantes
    // (se saltan, nunca se cuentan como procesadas, pero las filas
    // siguen ahi). Se consulta aparte, directamente contra la base.
    const [quedanSolicitudesPorInvalidar, quedanObjetosCanceladosPorPurgar] = await Promise.all([
      contarSolicitudesPendientesInvalidacion(cliente, datasetVersionId),
      contarSolicitudesCanceladasConObjetoPendiente(cliente, datasetVersionId),
    ]);
    return {
      retiro,
      invalidacion,
      limpiezaHuerfanos,
      quedanSolicitudesPorInvalidar,
      quedanObjetosCanceladosPorPurgar,
    };
  });

  if (!resultadoRetiro.ok) {
    console.error("");
    console.error(
      `LIMPIEZA ABORTADA -- ${resultadoRetiro.motivo}. contribuciones actuales=${resultadoRetiro.totalContribucionesActuales} (esperadas=${resultadoRetiro.contribucionesEsperadas}), hallazgos de fixture actuales=${resultadoRetiro.totalHallazgosFixtureActuales} (al procesar=${resultadoRetiro.hallazgosFixtureAlProcesar}). Algo cambio desde que "--procesar" verifico aislamiento -- no se retiro ni se borro nada. Reportar como desviacion (ver nota de Bloqueo 3: este chequeo nunca es prueba de exclusividad estructural -- investigar manualmente).`,
    );
    process.exitCode = 1;
    return;
  }

  const { invalidacion, limpiezaHuerfanos, quedanSolicitudesPorInvalidar, quedanObjetosCanceladosPorPurgar } = resultadoRetiro.resultado;
  const veredictoLimpieza = evaluarLimpiezaCompleta({
    invalidacionAgotada: invalidacion.agotado,
    limpiezaHuerfanosAgotada: limpiezaHuerfanos.agotado,
    quedanSolicitudesPorInvalidar,
    quedanObjetosCanceladosPorPurgar,
  });
  if (!veredictoLimpieza.completa) {
    const explicacion =
      veredictoLimpieza.motivo === "LIMITE_ITERACIONES_ALCANZADO"
        ? "el limite de iteraciones se alcanzo antes de agotar todo el trabajo pendiente"
        : "el barrido se detuvo (una ronda proceso 0) pero TODAVIA quedan candidatos sin invalidar/purgar segun una consulta explicita -- lo mas probable es que la eliminacion en R2 este fallando de forma persistente para esas filas (se reintenta en cada corrida, nunca se pierde la referencia, pero tampoco avanza sola)";
    console.error("");
    console.error(
      `LIMPIEZA PARCIAL -- la DatasetVersion ya fue retirada. Invalidacion de solicitudes: ${invalidacion.procesadas} procesada(s) en ${invalidacion.iteraciones} iteracion(es) (agotado=${invalidacion.agotado}, candidatos restantes verificados=${quedanSolicitudesPorInvalidar}). Limpieza de objetos huerfanos: ${limpiezaHuerfanos.procesadas} procesada(s) en ${limpiezaHuerfanos.iteraciones} iteracion(es) (agotado=${limpiezaHuerfanos.agotado}, candidatos restantes verificados=${quedanObjetosCanceladosPorPurgar}). Motivo: ${veredictoLimpieza.motivo} -- ${explicacion}. NUNCA se reporta esto como completo: no se borra la fuente sintetica ni se limpia el archivo de estado. Investigar la causa (revisar logs de 'eliminar-por-retiro'/'eliminar-objeto-cancelada' mas arriba) y volver a correr "--limpiar --ejecutar" cuando este resuelta (es seguro: el retiro y los barridos ya hechos son idempotentes).`,
    );
    process.exitCode = 1;
    return;
  }

  if (existentes.length > 0) {
    const resultado = await cliente.evaluacionExpresV2.deleteMany({ where: construirFiltroBorradoFixture() });
    console.log(`Fuente sintetica eliminada: ${resultado.count} EvaluacionExpresV2.`);
  }
  try {
    almacenEstado.escribir(null);
  } catch (err) {
    console.error(
      `ADVERTENCIA: el retiro/invalidacion/purga/borrado se completaron correctamente, pero el archivo de estado no se pudo limpiar -- ${etiquetaSegura(err)}. Una proxima preparacion reutilizaria este id, lo veria RETIRADO y crearia uno nuevo (comportamiento seguro) -- de todas formas conviene borrar el archivo a mano.`,
    );
    process.exitCode = 1;
    return;
  }
  console.log("");
  console.log(
    `Retiro: ${JSON.stringify(resultadoRetiro.resultado.retiro)}. Invalidacion: ${invalidacion.procesadas} solicitud(es). Objetos huerfanos: ${limpiezaHuerfanos.procesadas}.`,
  );
  console.log(
    'Limpieza integral completada para esta corrida: DatasetVersion retirada, solicitudes invalidadas, objetos R2 purgados, fuente sintetica borrada. Recordar (ver runbook): DatasetVersion/DatasetContribution/solicitudes CANCELADA permanecen como registro de auditoria append-only por diseno -- "cero artefactos" solo es cierto tras destruir por completo la base/branch desechable, nunca solo con --limpiar.',
  );
}

// Guard (mismo patron que restablecer-mfa-plataforma-mantenimiento.ts y
// aprovisionar-usuario-plataforma.ts): este archivo exporta funciones
// puras para scripts/investigacion/__tests__/, y un import de ES modules
// ejecuta el cuerpo del modulo entero -- sin este guard, cada prueba
// dispararia main() de verdad. Vitest define process.env.VITEST="true"
// automaticamente; fuera de pruebas esa variable nunca existe.
if (process.env.VITEST !== "true") {
  main().catch((err) => {
    console.error(`Error inesperado -- ${etiquetaSegura(err)}. No se registró el detalle crudo del error.`);
    process.exit(1);
  });
}
