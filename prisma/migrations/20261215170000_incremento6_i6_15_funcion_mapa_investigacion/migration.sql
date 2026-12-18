-- I6-15 -- Mapas reducidos a tipos de nodo y conexion (nunca nombres reales)
-- (ver chainpulse/diseno-i6-15-mapas-anonimizados-2026-12-15.md, Opcion A).
--
-- Bloqueo real descubierto al disenar esta pieza: "cadenas", "nodos" y
-- "conexiones_cadena" SI tienen RLS real de Postgres
-- (USING ("empresaId" = current_setting('app.tenant_id', true)),
-- migracion 20260920040000_incremento3_mapa_bloque_a) -- a diferencia de
-- las tablas Expres V2 que usan I6-12/I6-13/I6-21 (esas son "tenant nulo",
-- nunca llevan RLS -- ver prisma/rls.sql). El rol de aplicacion unico
-- (chainpulse_app) nunca tiene BYPASSRLS (regla explicita de rls.sql), asi
-- que una lectura cruzada de tenants via el cliente prisma base siempre
-- devuelve cero filas en produccion. Mismo patron ya resuelto para RF19/
-- RF24 (login_lookup_plataforma, resolver_solicitud_por_soporte): una
-- funcion SECURITY DEFINER, duena de neondb_owner, ejecutable solo via
-- GRANT EXECUTE explicito -- nunca un REVOKE de acceso directo a estas
-- tablas, porque el flujo tenant-scoped normal (RF27-34) sigue
-- necesitando leerlas/escribirlas directo bajo su propio RLS.
--
-- Decision de alcance (Alex, 2026-12-15): el "ConsentimientoCuenta" con
-- finalidad=INVESTIGACION que YA existe en produccion es el consentimiento
-- angosto de "calibracion de algoritmos" (texto legal ya aprobado, ver
-- requirements.md), NO el consentimiento amplio de investigacion agregada
-- que pide este incremento -- y requirements.md prohibe expresamente tratar
-- el primero como habilitante del segundo. Por eso esta funcion NUNCA debe
-- filtrar solo por finalidad: exige ademas que "textoVersion" empiece con
-- un prefijo reservado (parametro p_prefijo_texto_version), que la pantalla
-- de consentimiento de Incremento 6 (todavia no construida) debera usar al
-- guardar su propio texto legal nuevo. Mientras esa pantalla no exista,
-- esta funcion devuelve siempre cero filas -- correcto y "fallar cerrado",
-- no un bug.
--
-- Semantica de "empresa vigente" cuando hay varios usuarios con consentimiento
-- propio: se toma, por cada (empresaId, usuarioId), su fila mas reciente que
-- matchee finalidad+prefijo; la empresa cuenta como vigente solo si TODAS esas
-- filas mas recientes estan aceptadas y sin retirar, y existe al menos una.
-- Un solo usuario con un "no" o un retiro basta para excluir a toda la
-- empresa (mismo criterio "fallar cerrado" que el resto de Investigacion).
--
-- Nunca devuelve nombre, ni ningun campo de negocio de ConexionCadena
-- (requerimientos, criticidad, etc.) -- solo empresaId (se hashea a
-- orgAnonimaId en TypeScript, via calcularOrgAnonimaIdCuentaCompleta) y los
-- dos TipoNodo de cada conexion.

DROP FUNCTION IF EXISTS public.obtener_pares_mapa_para_investigacion(text);

CREATE FUNCTION public.obtener_pares_mapa_para_investigacion(p_prefijo_texto_version text)
RETURNS TABLE("empresaId" text, "tipoOrigen" text, "tipoDestino" text)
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
    cc."empresaId",
    no."tipo"::text AS "tipoOrigen",
    nd."tipo"::text AS "tipoDestino"
  FROM public.conexiones_cadena cc
  JOIN public.nodos no ON no.id = cc."origenNodoId"
  JOIN public.nodos nd ON nd.id = cc."destinoNodoId"
  WHERE cc."empresaId" IN (SELECT "empresaId" FROM empresa_vigente);
$$;

ALTER FUNCTION public.obtener_pares_mapa_para_investigacion(text) OWNER TO neondb_owner;
REVOKE ALL ON FUNCTION public.obtener_pares_mapa_para_investigacion(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_pares_mapa_para_investigacion(text) TO chainpulse_app;
