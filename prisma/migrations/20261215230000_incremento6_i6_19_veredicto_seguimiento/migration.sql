-- Incremento 6 (Investigacion), I6-19 ("Confirmacion o contradiccion
-- posterior", matriz v12 S14.2): agrega un veredicto OPCIONAL al
-- seguimiento de una PreguntaSugerida, independiente de la transicion de
-- estado (estadoAnterior/estadoNuevo) que ya existia desde PR6.
--
-- Decision de producto (consultada con Alex, 2026-12-15): un campo nuevo,
-- nullable, en SeguimientoPreguntaSugerida -- nunca una maquina de estados
-- restrictiva sobre PreguntaSugerida.estado (ver el comentario ya
-- existente en seguimientoPregunta.ts citando a Alex sobre ese punto,
-- PR6: "No inventes una maquina de estados restrictiva si el producto
-- todavia no la define"). "Confirma" / "contradice" es un eje
-- completamente distinto del estado del flujo de curaduria (RECIBIDA /
-- CANDIDATA / APROBADA / etc.) -- una nota de seguimiento puede llevar un
-- veredicto sin pedir NINGUNA transicion de estado, y viceversa.
--
-- Alcance de esta entrega: solo la capa de datos (igual que el resto de
-- /api/follow-ups, que ya existe desde PR6 sin ninguna pantalla que lo
-- consuma). Una UI para que el investigador la use de verdad queda como
-- tarea aparte, por decision explicita de Alex.
CREATE TYPE "VeredictoSeguimientoPregunta" AS ENUM ('CONFIRMA', 'CONTRADICE');

ALTER TABLE "seguimientos_pregunta_sugerida"
  ADD COLUMN "veredicto" "VeredictoSeguimientoPregunta";
