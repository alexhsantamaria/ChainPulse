-- A pedido de Alex (2026-12-18): agrega "cargo" (puesto especifico de
-- quien responde, ej. "Gerente de Operaciones") a EvaluacionExpresV2.
-- Distinto de "rolParticipante" (area/funcion general, ej. "Operaciones"),
-- ya existente. Mismo patron que region/sector/subsector/rolParticipante:
-- columna nullable, texto libre, opcional, sin migrar datos historicos.
-- Objetivo: poder cruzar el informe general (identificados vs. no
-- identificados) por industria/ubicacion/cargo -- ver
-- chainpulse/entrega-cargo-informe-general-2026-12-18.md.
ALTER TABLE "evaluaciones_expres_v2" ADD COLUMN "cargo" TEXT;
