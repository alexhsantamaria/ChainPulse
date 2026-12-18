-- Incremento 6 (Investigacion) -- I6-24/I6-25, "codificacion cualitativa
-- con sugerencias de IA" + "notas, casos negativos y citas anonimizadas"
-- (chainpulse/diseno-i6-24-i6-25-citas-cualitativas-2026-12-16.md, en el
-- Proyecto). SOLO schema en esta migracion -- sin dominio, sin infra, sin
-- UI todavia (capa 1 del plan de construccion por capas del diseno).
--
-- Migracion ADITIVA: 3 tablas nuevas + 2 tipos enum nuevos. No modifica
-- ni reinterpreta ninguna tabla existente. NO EJECUTADA contra ninguna
-- base durante su preparacion -- mismo criterio que el resto de las
-- migraciones de Investigacion: Alex la aplica el mismo con
-- `prisma migrate dev`/`deploy`, nunca Claude.
--
-- Debe correr con la credencial neondb_owner, igual que el resto de las
-- migraciones de este repo.

-- ============================================================
-- 1) Enums nuevos
-- ============================================================
CREATE TYPE "EstadoCitaCualitativa" AS ENUM ('PENDIENTE_REVISION', 'PUBLICADA', 'RECHAZADA');
CREATE TYPE "OrigenAsignacionCodigo" AS ENUM ('SUGERENCIA_ACEPTADA', 'SUGERENCIA_EDITADA', 'MANUAL');

-- ============================================================
-- 2) citas_cualitativas -- el texto ORIGINAL sin redactar NUNCA se
--    persiste aqui ni en ninguna otra tabla (ver comentario de diseno en
--    prisma/schema.prisma, modelo CitaCualitativa). Solo el resultado ya
--    redactado, invisible fuera del curador hasta su aprobacion.
-- ============================================================
CREATE TABLE "citas_cualitativas" (
    "id" TEXT NOT NULL,
    "datasetVersionId" TEXT NOT NULL,
    "textoRedactado" TEXT NOT NULL,
    "dimensionSegmento" TEXT,
    "valorSegmento" TEXT,
    "estado" "EstadoCitaCualitativa" NOT NULL DEFAULT 'PENDIENTE_REVISION',
    "curadorId" TEXT,
    "revisadaEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "citas_cualitativas_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "citas_cualitativas" ADD CONSTRAINT "citas_cualitativas_datasetVersionId_fkey"
  FOREIGN KEY ("datasetVersionId") REFERENCES "dataset_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "citas_cualitativas" ADD CONSTRAINT "citas_cualitativas_curadorId_fkey"
  FOREIGN KEY ("curadorId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "citas_cualitativas_datasetVersionId_idx" ON "citas_cualitativas"("datasetVersionId");
CREATE INDEX "citas_cualitativas_estado_idx" ON "citas_cualitativas"("estado");
CREATE INDEX "citas_cualitativas_curadorId_idx" ON "citas_cualitativas"("curadorId");

-- Fallar cerrado (mismo criterio que chk_dataset_version_umbral_minimo,
-- PR1 de Investigacion): nunca se publica ni se rechaza una cita sin que
-- un curador identificado y una fecha de revision queden registrados en
-- la propia fila -- no alcanza con que la app lo exija en TypeScript.
ALTER TABLE "citas_cualitativas"
  ADD CONSTRAINT "chk_cita_cualitativa_revisada_requiere_curador"
  CHECK ("estado" = 'PENDIENTE_REVISION' OR ("curadorId" IS NOT NULL AND "revisadaEn" IS NOT NULL));

ALTER TABLE "citas_cualitativas"
  ADD CONSTRAINT "chk_cita_cualitativa_pendiente_sin_revision"
  CHECK ("estado" <> 'PENDIENTE_REVISION' OR ("curadorId" IS NULL AND "revisadaEn" IS NULL));

-- Riesgo de reidentificacion de una cita individual (n=1, ver comentario
-- de diseno en schema.prisma): a diferencia de dataset_contribuciones,
-- que combina hasta 7 dimensiones, una cita nunca lleva mas de UNA
-- dimension de segmentacion amplia adjunta, y esa dimension viene de un
-- catalogo cerrado -- ambos reforzados aqui, no solo en dominio.
ALTER TABLE "citas_cualitativas"
  ADD CONSTRAINT "chk_cita_cualitativa_segmento_par_completo"
  CHECK (("dimensionSegmento" IS NULL) = ("valorSegmento" IS NULL));

ALTER TABLE "citas_cualitativas"
  ADD CONSTRAINT "chk_cita_cualitativa_segmento_catalogo_cerrado"
  CHECK ("dimensionSegmento" IS NULL OR "dimensionSegmento" IN ('pais', 'sector', 'tecnologia', 'periodo'));

-- Workflow table (no append-only puro): el curador transiciona el estado
-- a mano (PENDIENTE_REVISION -> PUBLICADA/RECHAZADA). Sin DELETE: una
-- cita rechazada se queda como ESTADO=RECHAZADA, nunca se borra -- mismo
-- criterio que preguntas_sugeridas.
GRANT SELECT, INSERT, UPDATE ON "citas_cualitativas" TO chainpulse_app;

-- ============================================================
-- 3) codigos_cualitativos -- taxonomia ABIERTA (decision de Alex): el
--    investigador crea codigos sobre la marcha, sin lista cerrada.
-- ============================================================
CREATE TABLE "codigos_cualitativos" (
    "id" TEXT NOT NULL,
    "etiqueta" TEXT NOT NULL,
    "creadoPorId" TEXT NOT NULL,
    "ruleVersion" TEXT NOT NULL DEFAULT 'investigacion-citas-cualitativas-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_cualitativos_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "codigos_cualitativos" ADD CONSTRAINT "codigos_cualitativos_creadoPorId_fkey"
  FOREIGN KEY ("creadoPorId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "codigos_cualitativos_etiqueta_key" ON "codigos_cualitativos"("etiqueta");
CREATE INDEX "codigos_cualitativos_creadoPorId_idx" ON "codigos_cualitativos"("creadoPorId");

-- Append-only en la practica (un codigo no deberia editarse una vez
-- creado -- renombrar una categoria analitica a mitad de analisis
-- invalidaria comparaciones anteriores), pero se deja UPDATE habilitado
-- por si el investigador necesita corregir un typo de etiqueta antes de
-- que otra cita lo use -- nunca DELETE.
GRANT SELECT, INSERT, UPDATE ON "codigos_cualitativos" TO chainpulse_app;

-- ============================================================
-- 4) asignaciones_codigo_cita -- cita<->codigo. origen preserva si la
--    sugerencia del motor deterministico acerto o no.
-- ============================================================
CREATE TABLE "asignaciones_codigo_cita" (
    "id" TEXT NOT NULL,
    "citaId" TEXT NOT NULL,
    "codigoId" TEXT NOT NULL,
    "investigadorId" TEXT NOT NULL,
    "origen" "OrigenAsignacionCodigo" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asignaciones_codigo_cita_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "asignaciones_codigo_cita" ADD CONSTRAINT "asignaciones_codigo_cita_citaId_fkey"
  FOREIGN KEY ("citaId") REFERENCES "citas_cualitativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asignaciones_codigo_cita" ADD CONSTRAINT "asignaciones_codigo_cita_codigoId_fkey"
  FOREIGN KEY ("codigoId") REFERENCES "codigos_cualitativos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asignaciones_codigo_cita" ADD CONSTRAINT "asignaciones_codigo_cita_investigadorId_fkey"
  FOREIGN KEY ("investigadorId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "asignaciones_codigo_cita_citaId_codigoId_key" ON "asignaciones_codigo_cita"("citaId", "codigoId");
CREATE INDEX "asignaciones_codigo_cita_citaId_idx" ON "asignaciones_codigo_cita"("citaId");
CREATE INDEX "asignaciones_codigo_cita_codigoId_idx" ON "asignaciones_codigo_cita"("codigoId");
CREATE INDEX "asignaciones_codigo_cita_investigadorId_idx" ON "asignaciones_codigo_cita"("investigadorId");

-- Append-only -- una asignacion no se edita, se borra y se vuelve a crear
-- si el investigador se equivoca (UI, PR futuro); nunca UPDATE.
GRANT SELECT, INSERT, DELETE ON "asignaciones_codigo_cita" TO chainpulse_app;
