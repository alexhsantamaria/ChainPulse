-- Incremento 6 -- Investigacion, PR1 (schema). MVP-DEFINITIVO.md Seccion
-- 6.5; PLAN-DE-TRABAJO.md, bloque "Incremento 6 -- Investigacion";
-- chainpulse/auditoria-diseno-y-plan-pr-incremento6-investigacion-2026-12-04.md.
--
-- Migracion ADITIVA: 4 tablas nuevas + 4 tipos enum nuevos + un valor
-- nuevo en un enum existente. No modifica ni reinterpreta ninguna tabla
-- existente. NO EJECUTADA contra ninguna base durante su preparacion --
-- Alex no autorizo correr prisma migrate dev/deploy ni tocar Neon en este
-- paquete; queda lista para aplicarse solo con autorizacion separada,
-- mismo criterio ya usado para ConsultaLog (Incremento 5) y RF24 PR-A.
--
-- Debe correr con la credencial neondb_owner (dueña de las tablas nuevas
-- por defecto), igual que el resto de las migraciones de este repo.

-- ============================================================
-- 1) Enum existente: un valor nuevo (Incremento 6 unicamente --
--    COMPRADOR_ESTADISTICAS de Incremento 7 se agrega en su propia
--    migracion separada, nunca en la misma transaccion que esta).
-- ============================================================
ALTER TYPE "RolUsuarioPlataforma" ADD VALUE 'INVESTIGADOR';

-- ============================================================
-- 2) Enums nuevos
-- ============================================================
CREATE TYPE "EstadoPreguntaSugerida" AS ENUM ('RECIBIDA', 'AGRUPADA', 'CANDIDATA', 'EN_PRUEBA', 'APROBADA', 'RECHAZADA', 'ESPECIALIZADA');
CREATE TYPE "RazonPreguntaSugerida" AS ENUM ('RIESGO', 'DEPENDENCIA', 'COORDINACION', 'DESEMPENO', 'SECTOR', 'OTRA');
CREATE TYPE "EstadoDatasetVersion" AS ENUM ('BORRADOR', 'PUBLICADO', 'RETIRADO');
CREATE TYPE "OrigenDatasetContribution" AS ENUM ('EVALUACION_ANONIMA', 'CUENTA_COMPLETA');

-- ============================================================
-- 3) preguntas_sugeridas
-- ============================================================
CREATE TABLE "preguntas_sugeridas" (
    "id" TEXT NOT NULL,
    "evaluacionExpresV2Id" TEXT,
    "texto" TEXT NOT NULL,
    "razon" "RazonPreguntaSugerida" NOT NULL,
    "rolSugerido" TEXT,
    "decisionAyuda" TEXT,
    "estado" "EstadoPreguntaSugerida" NOT NULL DEFAULT 'RECIBIDA',
    "contextoSnapshot" JSONB,
    "curadorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estadoCambiadoEn" TIMESTAMP(3),

    CONSTRAINT "preguntas_sugeridas_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "preguntas_sugeridas" ADD CONSTRAINT "preguntas_sugeridas_evaluacionExpresV2Id_fkey"
  FOREIGN KEY ("evaluacionExpresV2Id") REFERENCES "evaluaciones_expres_v2"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "preguntas_sugeridas" ADD CONSTRAINT "preguntas_sugeridas_curadorId_fkey"
  FOREIGN KEY ("curadorId") REFERENCES "usuarios_plataforma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "preguntas_sugeridas_estado_idx" ON "preguntas_sugeridas"("estado");
CREATE INDEX "preguntas_sugeridas_evaluacionExpresV2Id_idx" ON "preguntas_sugeridas"("evaluacionExpresV2Id");
CREATE INDEX "preguntas_sugeridas_curadorId_idx" ON "preguntas_sugeridas"("curadorId");

-- Workflow table, no de "recibo" append-only -- el Curador metodologico
-- mueve el estado a mano (UPDATE legitimo). Sin DELETE: una sugerencia
-- rechazada se queda como ESTADO=RECHAZADA, nunca se borra.
GRANT SELECT, INSERT, UPDATE ON "preguntas_sugeridas" TO chainpulse_app;

-- ============================================================
-- 4) dataset_versiones
-- ============================================================
CREATE TABLE "dataset_versiones" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "estado" "EstadoDatasetVersion" NOT NULL DEFAULT 'BORRADOR',
    "umbralOrganizaciones" INTEGER NOT NULL DEFAULT 20,
    "totalOrganizaciones" INTEGER NOT NULL DEFAULT 0,
    "totalContribuciones" INTEGER NOT NULL DEFAULT 0,
    "manifiesto" JSONB,
    "construidoPorJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publicadoEn" TIMESTAMP(3),
    "retiradoEn" TIMESTAMP(3),

    CONSTRAINT "dataset_versiones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dataset_versiones_numero_key" ON "dataset_versiones"("numero");

-- Fail-closed (regla de Alex: "Market Signals debe fallar cerrado si no
-- cumple el umbral" -- aplicado aqui tambien a Investigacion, mismo
-- umbral de 20 organizaciones): un CHECK en Postgres, no solo una
-- validacion de dominio en TypeScript, para que ningun camino de
-- escritura (incluido un bug futuro) pueda dejar PUBLICADO un dataset
-- bajo el umbral declarado en su propia fila.
ALTER TABLE "dataset_versiones"
  ADD CONSTRAINT "chk_dataset_version_umbral_minimo"
  CHECK ("estado" <> 'PUBLICADO' OR "totalOrganizaciones" >= "umbralOrganizaciones");

GRANT SELECT, INSERT, UPDATE ON "dataset_versiones" TO chainpulse_app;

-- ============================================================
-- 5) dataset_contribuciones -- SIN FK hacia ninguna fila identificable
--    (HallazgoExpres, EvaluacionExpresV2, Empresa, Usuario). Ver el
--    comentario de diseno en prisma/schema.prisma, modelo
--    DatasetContribution.
-- ============================================================
CREATE TABLE "dataset_contribuciones" (
    "id" TEXT NOT NULL,
    "datasetVersionId" TEXT NOT NULL,
    "origen" "OrigenDatasetContribution" NOT NULL,
    "dimension" TEXT NOT NULL,
    "sector" TEXT,
    "subsector" TEXT,
    "rangoTamano" TEXT,
    "rolParticipante" TEXT,
    "pais" TEXT NOT NULL,
    "preguntaCodigos" TEXT[],
    "ruleVersion" TEXT NOT NULL,
    "estadoCategoria" TEXT,
    "orgAnonimaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dataset_contribuciones_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "dataset_contribuciones" ADD CONSTRAINT "dataset_contribuciones_datasetVersionId_fkey"
  FOREIGN KEY ("datasetVersionId") REFERENCES "dataset_versiones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "dataset_contribuciones_datasetVersionId_idx" ON "dataset_contribuciones"("datasetVersionId");
CREATE INDEX "dataset_contribuciones_orgAnonimaId_idx" ON "dataset_contribuciones"("orgAnonimaId");

-- Append-only -- el job de construccion solo inserta; el Investigador
-- solo lee. Nunca UPDATE/DELETE.
GRANT SELECT, INSERT ON "dataset_contribuciones" TO chainpulse_app;

-- ============================================================
-- 6) bitacora_acceso_investigador -- append-only, mismo criterio que
--    consultas_log (Incremento 5).
-- ============================================================
CREATE TABLE "bitacora_acceso_investigador" (
    "id" TEXT NOT NULL,
    "usuarioPlataformaId" TEXT NOT NULL,
    "datasetVersionId" TEXT,
    "accion" TEXT NOT NULL,
    "filtrosUsados" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bitacora_acceso_investigador_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "bitacora_acceso_investigador" ADD CONSTRAINT "bitacora_acceso_investigador_usuarioPlataformaId_fkey"
  FOREIGN KEY ("usuarioPlataformaId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bitacora_acceso_investigador" ADD CONSTRAINT "bitacora_acceso_investigador_datasetVersionId_fkey"
  FOREIGN KEY ("datasetVersionId") REFERENCES "dataset_versiones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "bitacora_acceso_investigador_usuarioPlataformaId_idx" ON "bitacora_acceso_investigador"("usuarioPlataformaId");
CREATE INDEX "bitacora_acceso_investigador_datasetVersionId_idx" ON "bitacora_acceso_investigador"("datasetVersionId");

GRANT SELECT, INSERT ON "bitacora_acceso_investigador" TO chainpulse_app;
