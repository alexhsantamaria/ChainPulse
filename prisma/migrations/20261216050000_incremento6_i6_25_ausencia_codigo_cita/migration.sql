-- Incremento 6, I6-25 (matriz v12 S14.2 "Notas, casos negativos y citas
-- anonimizadas", sub-parte "casos negativos", decidida por Alex via
-- AskUserQuestion el 2026-12-16): tabla NUEVA, aditiva, para registrar
-- que un investigador revisó una cita y determinó EXPLÍCITAMENTE que
-- ningún código del catálogo aplica -- distinto de una cita todavía no
-- revisada (sin fila en esta tabla NI en asignaciones_codigo_cita).
--
-- No se modifica asignaciones_codigo_cita ni ninguna otra tabla
-- existente -- una tabla propia, no un codigoId nullable ahí, para no
-- tocar su @@unique([citaId, codigoId]) ni su semántica actual.
--
-- NO EJECUTADA contra ninguna base durante su preparación -- Alex la
-- aplica con `prisma migrate dev`/`deploy`, nunca Claude. Debe correr
-- con la credencial neondb_owner, igual que el resto de las
-- migraciones de este repo.
CREATE TABLE "ausencias_codigo_cita" (
    "id" TEXT NOT NULL,
    "citaId" TEXT NOT NULL,
    "investigadorId" TEXT NOT NULL,
    "notas" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ausencias_codigo_cita_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ausencias_codigo_cita" ADD CONSTRAINT "ausencias_codigo_cita_citaId_fkey"
  FOREIGN KEY ("citaId") REFERENCES "citas_cualitativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ausencias_codigo_cita" ADD CONSTRAINT "ausencias_codigo_cita_investigadorId_fkey"
  FOREIGN KEY ("investigadorId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "ausencias_codigo_cita_citaId_investigadorId_key" ON "ausencias_codigo_cita"("citaId", "investigadorId");
CREATE INDEX "ausencias_codigo_cita_citaId_idx" ON "ausencias_codigo_cita"("citaId");
CREATE INDEX "ausencias_codigo_cita_investigadorId_idx" ON "ausencias_codigo_cita"("investigadorId");

-- Append-only, mínimo privilegio: solo se crea (INSERT) y se lista
-- (SELECT) -- sin UPDATE (la decisión no se corrige in-place, se borra
-- y se vuelve a crear si hiciera falta un "undo") y, a propósito, SIN
-- DELETE todavía: no se construye ninguna acción de borrado en este PR,
-- así que no se concede el privilegio hasta que exista el código que lo
-- use (si Alex pide un "deshacer" más adelante, ese PR amplía este
-- GRANT en su propia migración).
GRANT SELECT, INSERT ON "ausencias_codigo_cita" TO chainpulse_app;
