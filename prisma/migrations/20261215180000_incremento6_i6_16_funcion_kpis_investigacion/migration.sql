-- I6-16 -- KPIs agregados y calidad (MVP-DEFINITIVO.md Seccion 14.2).
-- Interpretacion (Alex, 2026-12-15, el literal de requirements.md no da
-- mas detalle que esas 4 palabras): "KPIs" = valor de ObservacionKpi
-- (Incremento 4 -- OTIF, Fill Rate, Cobertura, etc., identificado por
-- DefinicionKpi.codigo, catalogo estable); "calidad" = EstadoDato
-- (DECLARADO/INFERIDO/VERIFICADO) de cada observacion, de donde vino el
-- dato. Mismo bloqueo real que I6-15: "observaciones_kpi" SI tiene RLS
-- real de Postgres (USING ("empresaId" = current_setting('app.tenant_id',
-- true)), migracion 20260924020000_incremento4_kpis_bloque_a) -- una
-- lectura cruzada de tenants via el cliente prisma base siempre devolveria
-- cero filas. Misma solucion: funcion SQL SECURITY DEFINER nueva, sin
-- revocar el acceso normal de la tabla (el flujo tenant-scoped del
-- producto principal de KPIs sigue necesitandolo).
--
-- Consentimiento COMPARTIDO con I6-15 (decision de Alex, 2026-12-15, al
-- construir esta pieza justo despues): el mismo prefijo reservado de
-- textoVersion que usa obtener_pares_mapa_para_investigacion -- "un solo
-- consentimiento compartido... una sola pantalla futura habilita mapas y
-- KPIs a la vez" -- nunca un prefijo nuevo por pieza de dato. Ver
-- src/infra/investigacion/consentimientoCuentaCompleta.ts (unica fuente
-- de verdad del valor exacto del prefijo, pasado como parametro).
--
-- "definicion_kpis" NO lleva RLS (catalogo de plataforma, tenant nulo --
-- ver comentario de su propia migracion), asi que el JOIN contra ella es
-- seguro de todas formas; se filtra ademas a estado='PUBLICADA' (nunca
-- agregar sobre un KPI todavia en BORRADOR o ya RETIRADA -- formula
-- inestable o deprecada).
--
-- Nunca devuelve cadenaId, periodoInicio/Fin, numerador/denominador, ni
-- ningun otro campo de ObservacionKpi -- solo empresaId (se hashea a
-- orgAnonimaId en TypeScript, via calcularOrgAnonimaIdCuentaCompleta),
-- el codigo del KPI, su valor y su estado de calidad. "valor" nulo se
-- excluye aca mismo (nunca se agrega sobre un numero ausente).

DROP FUNCTION IF EXISTS public.obtener_observaciones_kpi_para_investigacion(text);

CREATE FUNCTION public.obtener_observaciones_kpi_para_investigacion(p_prefijo_texto_version text)
RETURNS TABLE("empresaId" text, "kpiCodigo" text, valor double precision, estado text)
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
  SELECT
    ok."empresaId",
    dk.codigo AS "kpiCodigo",
    ok.valor,
    ok.estado::text AS estado
  FROM public.observaciones_kpi ok
  JOIN public.definicion_kpis dk ON dk.id = ok."definicionKpiId"
  WHERE dk.estado = 'PUBLICADA'
    AND ok.valor IS NOT NULL
    AND ok."empresaId" IN (SELECT "empresaId" FROM empresa_vigente);
$$;

ALTER FUNCTION public.obtener_observaciones_kpi_para_investigacion(text) OWNER TO neondb_owner;
REVOKE ALL ON FUNCTION public.obtener_observaciones_kpi_para_investigacion(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_observaciones_kpi_para_investigacion(text) TO chainpulse_app;
