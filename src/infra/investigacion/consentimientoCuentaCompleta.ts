// Infraestructura -- Incremento 6 (Investigacion). Convencion COMPARTIDA
// de ConsentimientoCuenta.textoVersion para el consentimiento AMPLIO de
// "estudios agregados de investigacion" sobre cuenta completa.
//
// Decision de Alex (2026-12-15, al construir I6-16 justo despues de
// I6-15): un solo consentimiento compartido, nunca uno por pieza de dato
// (mapas, KPIs, lo que se agregue despues) -- "una sola pantalla futura
// de consentimiento habilita mapas y KPIs a la vez". Coincide con como
// `consulta-abogado-ley29733.md` describe esto en singular: "uno para
// incluir los datos en estudios agregados de investigacion". El
// consentimiento de INVESTIGACION que YA existe en produccion
// (calibracion de algoritmos, texto legal mas angosto) nunca cuenta como
// este -- por eso toda funcion SQL SECURITY DEFINER que lea
// consentimientos_cuenta para una pieza de CUENTA_COMPLETA exige, ademas
// de finalidad='INVESTIGACION', que textoVersion empiece con este mismo
// prefijo reservado.
//
// NOTA DE HISTORIA: esta constante se llamo originalmente
// PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_MAPA (solo I6-15, "incremento6-
// mapa-") -- renombrada aca al construir I6-16 para dejar claro que es
// compartida. La migracion SQL de I6-15
// (20261215170000_incremento6_i6_15_funcion_mapa_investigacion) nunca
// hardcodeo el texto del prefijo -- lo recibe como parametro -- asi que
// este renombre NO requiere una migracion nueva ni afecta esa funcion ya
// escrita, solo el valor que esta capa de TypeScript le pasa.
//
// Unica fuente de verdad: la futura pantalla de consentimiento de cuenta
// completa debe importar esta misma constante al guardar su
// ConsentimientoCuenta.textoVersion, nunca repetir el literal.
export const PREFIJO_TEXTO_VERSION_CONSENTIMIENTO_CUENTA_COMPLETA = "incremento6-cuenta-completa-investigacion-";
