-- CreateTable
-- S8-03 -- ver el comentario de schema.prisma sobre AccionPrioritariaAgregada
-- (fila agregada precomputada, 1 por Cadena, refrescada por el job de
-- COLA_RECOMPUTO_ACCION_PRIORITARIA). hallazgoId/dimension/resultado/
-- hallazgoCreatedAt son una copia denormalizada, a proposito SIN foreign
-- key hacia hallazgos_cadena.id (ver ese comentario para el motivo).
CREATE TABLE "acciones_prioritarias_agregadas" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "cadenaId" TEXT NOT NULL,
    "hallazgoId" TEXT,
    "dimension" "DimensionComparacionCadena",
    "resultado" "ResultadoComparacion",
    "hallazgoCreatedAt" TIMESTAMP(3),
    "totalHallazgos" INTEGER NOT NULL DEFAULT 0,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acciones_prioritarias_agregadas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acciones_prioritarias_agregadas_cadenaId_key" ON "acciones_prioritarias_agregadas"("cadenaId");

-- CreateIndex
CREATE INDEX "acciones_prioritarias_agregadas_empresaId_idx" ON "acciones_prioritarias_agregadas"("empresaId");

-- AddForeignKey
ALTER TABLE "acciones_prioritarias_agregadas" ADD CONSTRAINT "acciones_prioritarias_agregadas_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acciones_prioritarias_agregadas" ADD CONSTRAINT "acciones_prioritarias_agregadas_cadenaId_fkey" FOREIGN KEY ("cadenaId") REFERENCES "cadenas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (docs/PATRONES.md Seccion 5) -- toda tabla tenant-scoped nueva lleva
-- su politica en la MISMA migracion que la crea. Tiene empresaId propio
-- denormalizado (mismo criterio que hallazgos_cadena/cadenas/nodos).
ALTER TABLE "acciones_prioritarias_agregadas" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_acciones_prioritarias_agregadas ON "acciones_prioritarias_agregadas"
  USING ("empresaId" = current_setting('app.tenant_id', true));

-- Grants -- mismo motivo documentado en 20260920040000_incremento3_mapa_bloque_a
-- (R5-16): las migraciones corren con neondb_owner, que es dueño de toda
-- tabla nueva por defecto, pero chainpulse_app (el rol de runtime) NO
-- hereda privilegios sobre una tabla nueva solo por existir. No es un
-- "recibo" append-only (a diferencia de consentimientos_expres/
-- consentimientos_cuenta) -- esta fila se reescribe en cada recomputo --
-- asi que lleva el mismo nivel SELECT/INSERT/UPDATE/DELETE normal que
-- hallazgos_cadena, acotado por la politica RLS de arriba.
GRANT SELECT, INSERT, UPDATE, DELETE ON "acciones_prioritarias_agregadas" TO chainpulse_app;
