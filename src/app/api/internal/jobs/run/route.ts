// Ruta API interna — dispara el procesamiento de jobs en segundo plano
// (ADR-0004, Bloque A del Incremento 2). Invocada por el Cron nativo de
// Vercel (cadencia diaria en el plan Hobby, vercel.json) y, de respaldo, por
// un workflow de GitHub Actions cada 15 minutos (PLAN-DE-TRABAJO.md Seccion
// 18.1.E) — nunca un proceso persistente: cada invocacion hace
// boss.fetch() + complete()/fail() y retorna.
//
// Autenticacion: encabezado "Authorization: Bearer <CRON_SECRET>", mismo
// esquema que usa Vercel Cron de forma nativa (inyecta este header solo si
// CRON_SECRET esta configurado como variable de entorno — ver
// .env.example / SEGURIDAD-credenciales.md). El workflow de GitHub Actions
// de respaldo manda el mismo header a mano con el secreto del repo.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { obtenerBoss } from "@/infra/jobs/pgBoss";
import { encolarPurgaHuellaOrigen, procesarPurgaHuellaOrigen } from "@/infra/jobs/purgaHuellaOrigenJob";
import { procesarImportacionesCsv } from "@/infra/kpis/cobertura/job";
import { procesarRecomputoAccionPrioritaria } from "@/infra/jobs/recomputoAccionPrioritariaJob";
import { procesarConstruccionDataset } from "@/infra/investigacion/construccionDatasetJob";
import { procesarGeneracionExportacion } from "@/infra/investigacion/exportacionDatasetJob";
import {
  invalidarExportacionesPorDatasetRetirado,
  expirarSolicitudesExportacionCompletadas,
  limpiarObjetosExportacionCancelada,
  reencolarExportacionesConLeaseVencido,
} from "@/infra/investigacion/exportacionMantenimiento";
import { ClienteAlmacenamientoExportacionR2 } from "@/infra/investigacion/almacenamientoExportacion";
import {
  despacharSolicitudesDerechos,
  reconciliarSolicitudesDerechosAgotadas,
  expirarSolicitudesDerechosVencidas,
  purgarSolicitudesDerechosSegunRetencion,
} from "@/infra/rf24/despachoSolicitudDerechos";
import { prisma } from "@/infra/prisma/client";
import { logError } from "@/infra/log";

export const runtime = "nodejs"; // pg-boss necesita el pool "pg" (modulo "node:net"), no corre en Edge.
// R5-14 -- el default de Vercel (10s en plan Hobby) puede no alcanzar para
// procesar varios jobs de purga en una sola invocacion; 60s da margen sin
// pasarse del limite del plan Hobby (que es 60s como maximo permitido).
export const maxDuration = 60;

function autorizado(request: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  const encabezado = request.headers.get("authorization");
  if (!secreto || !encabezado) return false; // sin CRON_SECRET configurado, la ruta queda cerrada por defecto.

  const esperado = Buffer.from(`Bearer ${secreto}`);
  const recibido = Buffer.from(encabezado);
  if (esperado.length !== recibido.length) return false; // timingSafeEqual exige el mismo largo.
  return timingSafeEqual(esperado, recibido);
}

export async function GET(request: Request) {
  if (!autorizado(request)) {
    return NextResponse.json({ ok: false, error: "NO_AUTORIZADO" }, { status: 401 });
  }

  try {
    const boss = await obtenerBoss();
    await encolarPurgaHuellaOrigen(boss);
    const resultadoPurga = await procesarPurgaHuellaOrigen(boss);
    // Cola de importaciones CSV (Cobertura, Incremento 4 Bloque B) -- via
    // de respaldo para cuando el disparo inmediato del route de
    // confirmar falla o el proceso se reinicia antes de completarlo. No
    // hay "encolar" aca: encolarImportacionCsv() solo se llama una vez,
    // desde el route de confirmar, con singletonKey=importId (nunca se
    // duplica el job de una misma importacion).
    let resultadoImportacionesCsv: { procesados: number } = { procesados: 0 };
    try {
      resultadoImportacionesCsv = await procesarImportacionesCsv(boss);
    } catch (err) {
      // No perder el resultado de la purga (que ya se completo) por un
      // fallo aislado en la cola de importaciones -- se registra y la
      // respuesta lo refleja, pero no se propaga como error 500 general.
      logError("api/internal/jobs/run (importacionesCsv)", err);
    }

    // Cola de construccion de dataset (Investigacion, PR3) -- via de
    // respaldo del mismo tipo que importacionesCsv de arriba:
    // iniciarRecomputacionDataset() encola UNA vez (singletonKey=
    // datasetVersionId), este GET solo retira y procesa lo ya encolado.
    // Confirmado como un hueco preexistente (nunca estaba conectado a
    // esta ruta interna) -- se conecta aqui como parte de PR7 porque el
    // Objetivo 5 de Alex lista explicitamente "construccion de datasets"
    // entre las colas que esta ruta debe integrar sin romper las demas.
    let resultadoConstruccionDataset: { procesados: number } = { procesados: 0 };
    try {
      resultadoConstruccionDataset = await procesarConstruccionDataset(boss);
    } catch (err) {
      logError("api/internal/jobs/run (construccionDataset)", err);
    }

    // PR7 -- exportaciones de investigador: generacion (cola de pg-boss)
    // + los dos lotes de mantenimiento (invalidacion por retiro,
    // expiracion por retencion de 24h). Un cliente R2 REAL unico,
    // reutilizado por las tres llamadas (nunca credenciales de Neon en
    // este archivo, nunca mas de un cliente). Cada pieza en su PROPIO
    // try/catch -- un fallo aislado de exportaciones (generacion,
    // invalidacion o expiracion) nunca debe ocultar los resultados ya
    // obtenidos de purga/importaciones/construccion de arriba, y el
    // fallo de una no debe impedir que las otras dos corran.
    const almacenamientoExportacion = new ClienteAlmacenamientoExportacionR2();

    let resultadoGeneracionExportacion: { procesados: number } = { procesados: 0 };
    try {
      resultadoGeneracionExportacion = await procesarGeneracionExportacion(boss, almacenamientoExportacion);
    } catch (err) {
      logError("api/internal/jobs/run (generacionExportacion)", err);
    }

    let resultadoInvalidacionExportacion: { procesadas: number } = { procesadas: 0 };
    try {
      resultadoInvalidacionExportacion = await invalidarExportacionesPorDatasetRetirado(prisma, almacenamientoExportacion);
    } catch (err) {
      logError("api/internal/jobs/run (invalidacionExportacion)", err);
    }

    let resultadoExpiracionExportacion: { procesadas: number } = { procesadas: 0 };
    try {
      resultadoExpiracionExportacion = await expirarSolicitudesExportacionCompletadas(prisma, almacenamientoExportacion);
    } catch (err) {
      logError("api/internal/jobs/run (expiracionExportacion)", err);
    }

    // Limpieza de objetos huerfanos recuperables (correccion de Alex,
    // 2026-12-06): una fila CANCELADA cuyo objetoStorageKey quedo
    // persistido porque la eliminacion fallo en el momento de la carrera
    // (generacionExportacion.ts, liberarObjetoTrasCarreraPerdida) -- su
    // propio try/catch, igual criterio que las demas piezas de arriba.
    let resultadoLimpiezaExportacionCancelada: { procesadas: number } = { procesadas: 0 };
    try {
      resultadoLimpiezaExportacionCancelada = await limpiarObjetosExportacionCancelada(prisma, almacenamientoExportacion);
    } catch (err) {
      logError("api/internal/jobs/run (limpiezaExportacionCancelada)", err);
    }

    // Reencolado de solicitudes con lease vencido (segunda correccion de
    // Alex, 2026-12-06): recupera un worker colgado/crasheado cuyo
    // ultimo resultado conocido fue RECLAMADA_POR_OTRO_WORKER de otro
    // intento -- su propio try/catch, igual criterio que las demas
    // piezas de arriba.
    let resultadoReencoladoLeaseVencido: { procesadas: number } = { procesadas: 0 };
    try {
      resultadoReencoladoLeaseVencido = await reencolarExportacionesConLeaseVencido(prisma, boss);
    } catch (err) {
      logError("api/internal/jobs/run (reencoladoLeaseVencido)", err);
    }

    // S8-03 -- cola de recomputo de AccionPrioritariaAgregada: via de
    // respaldo del mismo tipo que las demas (encolarRecomputoAccionPrioritaria()
    // solo se llama una vez, desde responder/route.ts, con
    // singletonKey=cadenaId). Su propio try/catch, igual criterio que el
    // resto de las piezas de esta ruta.
    let resultadoRecomputoAccionPrioritaria: { procesados: number } = { procesados: 0 };
    try {
      resultadoRecomputoAccionPrioritaria = await procesarRecomputoAccionPrioritaria(boss);
    } catch (err) {
      logError("api/internal/jobs/run (recomputoAccionPrioritaria)", err);
    }

    // RF24 (derechos ARCO / Ley 29733), PR-B -- despacho del correo de
    // confirmacion + los 3 lotes de mantenimiento (reconciliacion de
    // workers muertos, expiracion, retencion/purga). Sin cola de pg-boss
    // propia (ver cabecera de despachoSolicitudDerechos.ts); cada pieza
    // en su PROPIO try/catch, mismo criterio que todo lo demas en esta
    // ruta -- un fallo aislado de RF24 nunca debe ocultar los resultados
    // ya obtenidos de las colas de arriba, ni al reves.
    let resultadoDespachoDerechos: { procesados: number; enviados: number; fallidos: number } = {
      procesados: 0,
      enviados: 0,
      fallidos: 0,
    };
    try {
      resultadoDespachoDerechos = await despacharSolicitudesDerechos(prisma);
    } catch (err) {
      logError("api/internal/jobs/run (despachoDerechos)", err);
    }

    let resultadoReconciliacionDerechos: { canceladas: number } = { canceladas: 0 };
    try {
      resultadoReconciliacionDerechos = await reconciliarSolicitudesDerechosAgotadas(prisma);
    } catch (err) {
      logError("api/internal/jobs/run (reconciliacionDerechos)", err);
    }

    let resultadoExpiracionDerechos: { expiradasConToken: number; expiradasSinToken: number } = {
      expiradasConToken: 0,
      expiradasSinToken: 0,
    };
    try {
      resultadoExpiracionDerechos = await expirarSolicitudesDerechosVencidas(prisma);
    } catch (err) {
      logError("api/internal/jobs/run (expiracionDerechos)", err);
    }

    let resultadoPurgaDerechos: { secretosPurgados: number; filasEliminadas: number; intentosDescartadosPurgados: number } = {
      secretosPurgados: 0,
      filasEliminadas: 0,
      intentosDescartadosPurgados: 0,
    };
    try {
      resultadoPurgaDerechos = await purgarSolicitudesDerechosSegunRetencion(prisma);
    } catch (err) {
      logError("api/internal/jobs/run (purgaDerechos)", err);
    }

    return NextResponse.json({
      ok: true,
      ...resultadoPurga,
      importacionesCsv: resultadoImportacionesCsv,
      recomputoAccionPrioritaria: resultadoRecomputoAccionPrioritaria,
      construccionDataset: resultadoConstruccionDataset,
      generacionExportacion: resultadoGeneracionExportacion,
      invalidacionExportacion: resultadoInvalidacionExportacion,
      expiracionExportacion: resultadoExpiracionExportacion,
      limpiezaExportacionCancelada: resultadoLimpiezaExportacionCancelada,
      reencoladoLeaseVencido: resultadoReencoladoLeaseVencido,
      despachoDerechos: resultadoDespachoDerechos,
      reconciliacionDerechos: resultadoReconciliacionDerechos,
      expiracionDerechos: resultadoExpiracionDerechos,
      purgaDerechos: resultadoPurgaDerechos,
    });
  } catch (err) {
    logError("api/internal/jobs/run", err);
    return NextResponse.json({ ok: false, error: "ERROR_INTERNO" }, { status: 500 });
  }
}
