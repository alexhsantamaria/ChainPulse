-- Dominio comun para Tiempo de deteccion, Tiempo de decision y Tiempo de
-- recuperacion. Migracion aditiva: crea una tabla nueva, sin modificar ni
-- reinterpretar datos existentes. No ejecutada durante su preparacion.

CREATE TABLE "incidentes_operativos" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "cadenaId" TEXT NOT NULL,
    "referencia" TEXT NOT NULL,
    "referenciaClave" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "ocurrioEn" TIMESTAMP(3) NOT NULL,
    "interrumpioEn" TIMESTAMP(3),
    "detectadoEn" TIMESTAMP(3),
    "decididoEn" TIMESTAMP(3),
    "recuperadoEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidentes_operativos_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "incidentes_operativos" ADD CONSTRAINT "incidentes_operativos_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "incidentes_operativos" ADD CONSTRAINT "incidentes_operativos_cadenaId_fkey"
  FOREIGN KEY ("cadenaId") REFERENCES "cadenas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "incidentes_operativos_cadenaId_referenciaClave_key"
  ON "incidentes_operativos"("cadenaId", "referenciaClave");
CREATE INDEX "incidentes_operativos_empresaId_idx" ON "incidentes_operativos"("empresaId");
CREATE INDEX "incidentes_operativos_cadenaId_idx" ON "incidentes_operativos"("cadenaId");
CREATE INDEX "incidentes_operativos_ocurrioEn_idx" ON "incidentes_operativos"("ocurrioEn");

ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_interrupcion"
  CHECK ("interrumpioEn" IS NULL OR "interrumpioEn" >= "ocurrioEn");
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_deteccion"
  CHECK ("detectadoEn" IS NULL OR "detectadoEn" >= "ocurrioEn");
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_decision"
  CHECK ("decididoEn" IS NULL OR ("detectadoEn" IS NOT NULL AND "decididoEn" >= "detectadoEn"));
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_recuperacion"
  CHECK ("recuperadoEn" IS NULL OR ("interrumpioEn" IS NOT NULL AND "recuperadoEn" >= "interrumpioEn"));
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_referencia_no_vacia"
  CHECK (length(btrim("referencia")) > 0 AND length("referencia") <= 120);
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_referencia_clave_no_vacia"
  CHECK (length(btrim("referenciaClave")) > 0 AND length("referenciaClave") <= 120);
ALTER TABLE "incidentes_operativos"
  ADD CONSTRAINT "chk_incidente_titulo_no_vacio"
  CHECK (length(btrim("titulo")) > 0 AND length("titulo") <= 240);

ALTER TABLE "incidentes_operativos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_incidentes_operativos ON "incidentes_operativos"
  USING ("empresaId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "incidentes_operativos" TO chainpulse_app;
