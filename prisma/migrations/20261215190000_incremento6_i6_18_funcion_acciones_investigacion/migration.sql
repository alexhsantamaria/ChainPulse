-- I6-18 -- Accion elegida (MVP-DEFINITIVO.md Seccion 14.2). Interpretacion
-- (Alex, 2026-12-15, el literal no da mas detalle): por cada par
-- (prioridadOrigen, estado) de AccionDecisionKpi (Incremento 4 PR3),
-- publica cuantas organizaciones distintas tienen al menos una accion con
-- esa combinacion -- mismo patron de conteo categorico que I6-15 (Opcion
-- A), nunca "descripcionAccion" (texto libre escrito por una persona,
-- igual criterio que "contextoLibre" de Q5 -- jamas se lee para
-- Investigacion).
--
-- Mismo bloqueo real que I6-15/I6-16: "acciones_decision_kpi" tiene RLS
-- real de Postgres (USING ("empresaId" = current_setting('app.tenant_id',
-- true)), migracion 20261111090000_incremento4_pr3_acciones_decision_kpi)
-- -- una lectura cruzada de tenants via el cliente prisma base siempre
-- devolveria cero filas. Misma solucion: funcion SQL SECURITY DEFINER
-- nueva, sin revocar el acceso normal de la tabla.
--
-- Consentimiento COMPARTIDO con I6-15/I6-16 (mismo prefijo reservado de
-- textoVersion -- ver src/infra/investigacion/consentimientoCuentaCompleta.ts).
--
-- Nunca devuelve cadenaId, observacionKpiId/importacionCsvId,
-- responsableId, descripcionAccion, fechaObjetivo ni ningun otro campo --
-- solo empresaId (se hashea a orgAnonimaId en TypeScript), prioridadOrigen
-- y estado.

DROP FUNCTION IF EXISTS public.obtener_acciones_decision_para_investigacion(text);

CREATE FUNCTION public.obtener_acciones_decision_para_investigacion(p_prefijo_texto_version text)
RETURNS TABLE("empresaId" text, "prioridadOrigen" text, estado text)
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  WITH consentimiento_mas_reciente AS (
    SELECT DISTINCT ON ("empresaId", "usuarioId")
      "empresaId", "usuarioId", aceptado, "retiradoEn"
    FROM public.consentimientos_cuenta
    WHERE finalidad = 'INVESTIGACION'
      AND "textoVersion" LIKE (p_prefijo_texto_version || '%')
    ORDER BY "empresaId", "usuarioId", "createdAt" DESC
  ),
  empresa_vigente AS (
    SELECT "empresaId"
    FROM consentimiento_mas_reciente
    GROUP BY "empresaId"
    HAVING bool_and(aceptado = true AND "retiradoEn" IS NULL)
  )
  SELECT DISTINCT
    adk."empresaId",
    adk."prioridadOrigen"::text AS "prioridadOrigen",
    adk.estado::text AS estado
  FROM public.acciones_decision_kpi adk
  WHERE adk."empresaId" IN (SELECT "empresaId" FROM empresa_vigente);
$$;

ALTER FUNCTION public.obtener_acciones_decision_para_investigacion(text) OWNER TO neondb_owner;
REVOKE ALL ON FUNCTION public.obtener_acciones_decision_para_investigacion(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_acciones_decision_para_investigacion(text) TO chainpulse_app;
