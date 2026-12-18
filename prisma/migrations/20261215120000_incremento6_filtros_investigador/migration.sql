-- Incremento 6 -- Investigacion, ampliacion de filtros (I6-14/I6-21/I6-23,
-- requerimiento ampliado por Alex 2026-12-15: "agregar los filtros...
-- debemos ser mas exactos con la informacion"). MVP-DEFINITIVO.md
-- Seccion 13 §7.1.1 ("Filtros por pais, sector, tamano, rol, tecnologia
-- y periodo").
--
-- Migracion ADITIVA: 2 columnas nuevas, ambas nullable, en una tabla
-- existente (dataset_contribuciones). No modifica ni reinterpreta
-- ninguna columna existente -- pais/sector/subsector/rangoTamano/
-- rolParticipante ya estaban en esta tabla desde el PR1 de Incremento 6
-- (20261204150000_incremento6_pr1_schema_investigacion) y no cambian.
--
-- NO EJECUTADA contra ninguna base durante su preparacion -- mismo
-- criterio que el resto de las migraciones de este repo (Alex no
-- autorizo correr prisma migrate dev/deploy ni tocar Neon desde una
-- sesion de Claude; la corre Alex mismo, en su terminal nativa).
--
-- Debe correr con la credencial neondb_owner (dueña de dataset_contribuciones),
-- igual que el resto de las migraciones de este repo.

ALTER TABLE "dataset_contribuciones" ADD COLUMN "tecnologia" TEXT;
ALTER TABLE "dataset_contribuciones" ADD COLUMN "periodo" TEXT;
