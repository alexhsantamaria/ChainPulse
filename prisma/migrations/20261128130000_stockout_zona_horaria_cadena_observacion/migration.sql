-- Incremento 5 (Stockout), autorizado por Alex 2026-11-28 -- ver
-- docs/engineering/diseno-stockout-zonahoraria-2026-11-28.md.
--
-- Agrega DOS columnas opcionales (NULL permitido, SIN DEFAULT) -- ninguna
-- reescribe ni interpreta datos existentes:
--
--   1. cadenas.zonaHoraria: configuracion opcional por cadena, usada por
--      resolverZonaHorariaEfectiva() (src/domain/zonaHoraria.ts) como
--      primera fuente antes de caer al fallback de
--      definicion_kpis.zonaHoraria (columna YA existente, sin cambios).
--      null = "sin configurar para esta cadena", nunca un valor invalido
--      silencioso.
--
--   2. observaciones_kpi.zonaHorariaReferencia: zona horaria EFECTIVA ya
--      resuelta y usada al confirmar una observacion sensible a zona
--      (hoy, solo Stockout) -- se persiste para auditoria/recalculo,
--      mismo criterio que observaciones_cobertura.zonaHorariaReferencia
--      (columna ya existente en esa tabla, sin relacion con esta
--      migracion). null para toda observacion de un KPI que no la
--      necesita (OTIF, Fill Rate, Lead time) -- nunca se infiere ni se
--      backfillea para filas existentes.
--
-- Migracion puramente ADITIVA: ambas columnas son NULLABLE sin DEFAULT,
-- ninguna fila existente se modifica, ninguna restriccion NOT NULL se
-- introduce. Reversible con un simple DROP COLUMN de cada una si hiciera
-- falta revertir (ningun dato se perderia salvo el de estas dos columnas
-- nuevas). No ejecutada en este entorno -- queda preparada para revision
-- manual, `prisma migrate` real y despliegue por separado.
ALTER TABLE "cadenas"
  ADD COLUMN "zonaHoraria" TEXT;

ALTER TABLE "observaciones_kpi"
  ADD COLUMN "zonaHorariaReferencia" TEXT;
