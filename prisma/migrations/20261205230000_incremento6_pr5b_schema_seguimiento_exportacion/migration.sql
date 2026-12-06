-- Incremento 6 -- Investigacion, PR5b (schema). MVP-DEFINITIVO.md Seccion
-- 47 / Seccion 13 (S13); PLAN-DE-TRABAJO.md "Incremento 6 -- Investigacion";
-- chainpulse/auditoria-diseno-y-plan-pr-incremento6-investigacion-2026-12-04.md
-- (endpoints "POST /api/follow-ups", "POST /api/research/exports");
-- src/domain/investigacion/solicitudExportacion.ts (PR5, cabecera: "crear
-- esa tabla es una migracion nueva, fuera del alcance autorizado de PR5").
--
-- Migracion ADITIVA: 2 tablas nuevas + 3 tipos enum nuevos. No modifica ni
-- reinterpreta ninguna tabla existente (PreguntaSugerida/DatasetVersion/
-- UsuarioPlataforma solo ganan relaciones inversas, sin columnas nuevas).
-- NO EJECUTADA contra ninguna base durante su preparacion -- Alex no
-- autorizo correr prisma migrate dev/deploy ni tocar Neon en este
-- paquete; queda lista para aplicarse solo con autorizacion separada,
-- mismo criterio ya usado para el PR1 de este incremento
-- (20261204150000_incremento6_pr1_schema_investigacion).
--
-- Debe correr con la credencial neondb_owner (dueña de las tablas nuevas
-- por defecto), igual que el resto de las migraciones de este repo.
--
-- Validado contra un Postgres 16 local desechable (nunca contra Neon):
-- las 50 migraciones del repositorio (49 existentes + esta) se corrieron
-- en orden con los roles neondb_owner/chainpulse_app recreados
-- localmente -- aplican limpio de punta a punta. Ver el reporte de PR5b
-- para el detalle de las pruebas de constraints ejecutadas (GRANTs
-- append-only vs. workflow, indice unico de idempotencia, indice unico
-- parcial anti-duplicado, FK Restrict en los tres sentidos).

-- ============================================================
-- 1) Enums nuevos
-- ============================================================
CREATE TYPE "FormatoExportacionInvestigador" AS ENUM ('CSV', 'JSON');
CREATE TYPE "EstadoSolicitudExportacionInvestigador" AS ENUM ('PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'FALLIDA', 'EXPIRADA', 'CANCELADA');
CREATE TYPE "MotivoCancelacionExportacion" AS ENUM ('SOLICITADA_POR_INVESTIGADOR', 'DATASET_RETIRADO');

-- ============================================================
-- 2) seguimientos_pregunta_sugerida -- "seguimiento/accion de
--    investigacion" (ver el comentario de diseno largo en
--    prisma/schema.prisma, modelo SeguimientoPreguntaSugerida, sobre por
--    que este NO es el "Seguimiento" tenant-scoped de PLAN-DE-TRABAJO.md
--    "M16 Accion + Seguimiento", que sigue sin construirse y fuera de
--    alcance de este incremento).
-- ============================================================
CREATE TABLE "seguimientos_pregunta_sugerida" (
    "id" TEXT NOT NULL,
    "preguntaSugeridaId" TEXT NOT NULL,
    "investigadorId" TEXT NOT NULL,
    "estadoAnterior" "EstadoPreguntaSugerida",
    "estadoNuevo" "EstadoPreguntaSugerida",
    "nota" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seguimientos_pregunta_sugerida_pkey" PRIMARY KEY ("id")
);

-- Restrict (no Cascade/SetNull): refuerza a nivel de Postgres la
-- invariante ya documentada de preguntas_sugeridas ("sin DELETE, nunca se
-- borra") -- nunca se puede borrar una PreguntaSugerida que ya tiene
-- seguimiento registrado.
ALTER TABLE "seguimientos_pregunta_sugerida" ADD CONSTRAINT "seguimientos_pregunta_sugerida_preguntaSugeridaId_fkey"
  FOREIGN KEY ("preguntaSugeridaId") REFERENCES "preguntas_sugeridas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seguimientos_pregunta_sugerida" ADD CONSTRAINT "seguimientos_pregunta_sugerida_investigadorId_fkey"
  FOREIGN KEY ("investigadorId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "seguimientos_pregunta_sugerida_preguntaSugeridaId_idx" ON "seguimientos_pregunta_sugerida"("preguntaSugeridaId");
CREATE INDEX "seguimientos_pregunta_sugerida_investigadorId_idx" ON "seguimientos_pregunta_sugerida"("investigadorId");

-- Append-only -- mismo criterio que bitacora_acceso_investigador/
-- consultas_log: ninguna fila de seguimiento se edita ni se borra jamas,
-- ni siquiera por el propio investigador que la escribio.
GRANT SELECT, INSERT ON "seguimientos_pregunta_sugerida" TO chainpulse_app;

-- ============================================================
-- 3) solicitudes_exportacion_investigador -- modelo PERSISTENTE e
--    IDEMPOTENTE de solicitud de exportacion (ver el comentario de
--    diseno largo en prisma/schema.prisma, modelo
--    SolicitudExportacionInvestigador).
-- ============================================================
CREATE TABLE "solicitudes_exportacion_investigador" (
    "id" TEXT NOT NULL,
    "datasetVersionId" TEXT NOT NULL,
    "usuarioPlataformaId" TEXT NOT NULL,
    "formato" "FormatoExportacionInvestigador" NOT NULL,
    "proposito" TEXT NOT NULL,
    "estado" "EstadoSolicitudExportacionInvestigador" NOT NULL DEFAULT 'PENDIENTE',
    "claveIdempotencia" TEXT NOT NULL,
    "iniciadoEn" TIMESTAMP(3),
    "finalizadoEn" TIMESTAMP(3),
    "expiraEn" TIMESTAMP(3),
    "objetoStorageKey" TEXT,
    "errorSanitizado" TEXT,
    "canceladoEn" TIMESTAMP(3),
    "motivoCancelacion" "MotivoCancelacionExportacion",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitudes_exportacion_investigador_pkey" PRIMARY KEY ("id")
);

-- Restrict en ambos FKs -- ver el comentario de diseno en
-- schema.prisma: un DatasetVersion o un UsuarioPlataforma con alguna
-- solicitud de exportacion nunca se borra fisicamente en operacion
-- normal (DatasetVersion usa retiradoEn como soft-state); Restrict es
-- defensivo, no deberia dispararse nunca.
ALTER TABLE "solicitudes_exportacion_investigador" ADD CONSTRAINT "solicitudes_exportacion_investigador_datasetVersionId_fkey"
  FOREIGN KEY ("datasetVersionId") REFERENCES "dataset_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "solicitudes_exportacion_investigador" ADD CONSTRAINT "solicitudes_exportacion_investigador_usuarioPlataformaId_fkey"
  FOREIGN KEY ("usuarioPlataformaId") REFERENCES "usuarios_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Idempotencia: reintentar la MISMA solicitud (mismo investigador, misma
-- claveIdempotencia) nunca crea una segunda fila -- colapsa en un P2002
-- de Postgres que la ruta del endpoint (PR futuro) debe atrapar y
-- resolver con un findUnique, nunca ignorar.
CREATE UNIQUE INDEX "solicitudes_exportacion_investigador_usuarioPlataformaId_claveIdempotencia_key"
  ON "solicitudes_exportacion_investigador"("usuarioPlataformaId", "claveIdempotencia");

-- Anti-duplicado de solicitud ACTIVA -- indice UNICO PARCIAL, no
-- representable en schema.prisma (mismo caso ya documentado para
-- uq_cuestionario_version_publicada/uq_ciclo_abierto_unico, ver el
-- comentario en el modelo SolicitudExportacionInvestigador de
-- schema.prisma). No lo borres en un futuro `prisma migrate dev` por
-- "drift" -- es intencional: impide que DOS claves de idempotencia
-- distintas abran dos solicitudes vivas en paralelo para el mismo
-- dataset+investigador.
CREATE UNIQUE INDEX "uq_solicitud_exportacion_investigador_activa"
  ON "solicitudes_exportacion_investigador"("datasetVersionId", "usuarioPlataformaId")
  WHERE "estado" IN ('PENDIENTE', 'PROCESANDO');

CREATE INDEX "solicitudes_exportacion_investigador_datasetVersionId_idx" ON "solicitudes_exportacion_investigador"("datasetVersionId");
CREATE INDEX "solicitudes_exportacion_investigador_usuarioPlataformaId_idx" ON "solicitudes_exportacion_investigador"("usuarioPlataformaId");
CREATE INDEX "solicitudes_exportacion_investigador_estado_idx" ON "solicitudes_exportacion_investigador"("estado");

-- Integridad del workflow reforzada en Postgres, no solo en dominio --
-- mismo criterio que chk_dataset_version_umbral_minimo (PR1). Cada CHECK
-- impide UNICAMENTE una contradiccion interna del propio renglon (no fija
-- ninguna duracion de retencion, no valida nada cross-tabla). Ver el
-- comentario correspondiente en el modelo SolicitudExportacionInvestigador
-- de schema.prisma.
ALTER TABLE "solicitudes_exportacion_investigador"
  ADD CONSTRAINT "chk_solicitud_exportacion_cancelada_requiere_motivo"
  CHECK ("estado" <> 'CANCELADA' OR ("canceladoEn" IS NOT NULL AND "motivoCancelacion" IS NOT NULL));

ALTER TABLE "solicitudes_exportacion_investigador"
  ADD CONSTRAINT "chk_solicitud_exportacion_motivo_solo_si_cancelada"
  CHECK ("estado" = 'CANCELADA' OR "motivoCancelacion" IS NULL);

ALTER TABLE "solicitudes_exportacion_investigador"
  ADD CONSTRAINT "chk_solicitud_exportacion_completada_requiere_campos"
  CHECK ("estado" <> 'COMPLETADA' OR ("finalizadoEn" IS NOT NULL AND "expiraEn" IS NOT NULL AND "objetoStorageKey" IS NOT NULL));

ALTER TABLE "solicitudes_exportacion_investigador"
  ADD CONSTRAINT "chk_solicitud_exportacion_fallida_requiere_campos"
  CHECK ("estado" <> 'FALLIDA' OR ("finalizadoEn" IS NOT NULL AND "errorSanitizado" IS NOT NULL));

ALTER TABLE "solicitudes_exportacion_investigador"
  ADD CONSTRAINT "chk_solicitud_exportacion_procesando_requiere_inicio"
  CHECK ("estado" <> 'PROCESANDO' OR "iniciadoEn" IS NOT NULL);

-- Workflow table (no append-only puro): el estado SI se actualiza en el
-- tiempo (PENDIENTE -> PROCESANDO -> COMPLETADA/FALLIDA, o -> CANCELADA
-- en cualquier punto) -- igual que preguntas_sugeridas/dataset_versiones,
-- nunca DELETE.
GRANT SELECT, INSERT, UPDATE ON "solicitudes_exportacion_investigador" TO chainpulse_app;
