-- CreateTable
-- S8-05 -- ver el comentario de schema.prisma sobre RegistroAuditoria
-- (registro de auditoria transversal, a diferencia de consultas_log que
-- es especifico de Incremento 5). Mismas 2 FK con CASCADE que
-- consultas_log (empresaId, usuarioId) -- mismo criterio ya aceptado por
-- Alex para ese modelo (ver 20261015060000_incremento5_consulta_log):
-- si se borra la empresa o el usuario referenciado, sus filas de
-- auditoria se eliminan en cascada junto con ellos, en vez de
-- preservarse indefinidamente -- coherente con que hoy no existe ningun
-- flujo de borrado fisico de empresas/usuarios en el codigo.
CREATE TABLE "registros_auditoria" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "entidadTipo" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "detalle" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registros_auditoria_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "registros_auditoria" ADD CONSTRAINT "registros_auditoria_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_auditoria" ADD CONSTRAINT "registros_auditoria_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "registros_auditoria_empresaId_idx" ON "registros_auditoria"("empresaId");

-- CreateIndex
CREATE INDEX "registros_auditoria_empresaId_entidadTipo_entidadId_idx" ON "registros_auditoria"("empresaId", "entidadTipo", "entidadId");

-- RLS (docs/PATRONES.md Seccion 5, politica escrita en la MISMA migracion
-- que crea la tabla). Tiene empresaId propio: comparacion directa.
ALTER TABLE "registros_auditoria" ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_registros_auditoria ON "registros_auditoria"
  USING ("empresaId" = current_setting('app.tenant_id', true));

-- Grants -- mismo criterio que consultas_log (20261015060000_incremento5_consulta_log):
-- un registro de auditoria append-only NUNCA deberia recibir UPDATE/DELETE
-- desde la aplicacion -- se otorga SELECT/INSERT unicamente, para que un
-- error de programacion no pueda alterar ni borrar un log ya escrito.
GRANT SELECT, INSERT ON "registros_auditoria" TO chainpulse_app;
