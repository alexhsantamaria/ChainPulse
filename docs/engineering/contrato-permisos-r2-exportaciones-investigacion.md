---
tipo: contrato-infra
area: infra/investigacion (R2)
titulo: "Contrato minimo de permisos R2 para exportaciones de investigacion"
fecha: 2026-12-11
relacionado:
  - docs/engineering/diseno-pr-a-pr-b-bloqueos-aceptacion-investigador-2026-12-11.md
  - src/infra/investigacion/almacenamientoExportacion.ts
  - src/infra/investigacion/urlDescargaExportacion.ts
  - src/infra/investigacion/diagnosticoPermisosR2.ts
  - scripts/diagnosticarPermisosR2.ts
---

# Contrato minimo de permisos R2 para exportaciones de investigacion

## Necesidad funcional (verificada contra el codigo real, 2026-12-11)

Las exportaciones de investigacion (Incremento 6, PR7/PR8) leen y
escriben EXCLUSIVAMENTE bajo el prefijo:

```
research/exports/{datasetVersionId}/{solicitudId}.{csv|json}
```

(`PREFIJO_EXPORTACIONES_INVESTIGACION`,
`src/infra/investigacion/almacenamientoExportacion.ts`). Revisando cada
llamada real al SDK de S3 en todo el repositorio para este prefijo, la
credencial R2 usada por la aplicacion necesita:

| Operacion      | Quien la usa                                                                 | Necesaria |
|----------------|-------------------------------------------------------------------------------|-----------|
| `PutObject`    | `ClienteAlmacenamientoExportacionR2.subir()`                                   | Si |
| lectura (HEAD) | `ClienteAlmacenamientoExportacionR2.existe()` (`HeadObjectCommand`)            | Si |
| lectura (GET)  | `FirmadorUrlDescargaExportacionR2.firmarDescarga()` firma un `GetObjectCommand` que el NAVEGADOR del investigador ejecuta directamente contra R2 (nunca el servidor de la aplicacion) | Si |
| `DeleteObject` | `ClienteAlmacenamientoExportacionR2.eliminar()`                                | Si |
| `ListBucket`/`ListObjects` | Ninguna -- no existe ninguna llamada a `ListObjectsV2Command` (ni equivalente) en todo el repositorio | **No** |

**Nota de terminologia (correccion de Alex, revision del 2026-12-11):**
`HeadObjectCommand` es una operacion del SDK de AWS, pero normalmente se
autoriza en una politica de permisos mediante el mismo permiso que
`GetObject` ("Object Read"/`s3:GetObject`), no mediante un
`s3:HeadObject` independiente -- este documento NO afirma que exista una
accion `s3:HeadObject` separada salvo que el dashboard real de Cloudflare
la ofrezca explicitamente como tal (no se verifico esto contra el
dashboard real; ver "Decision pendiente" mas abajo). Por eso la tabla de
arriba describe la necesidad como **"lectura"** (cubre HEAD y GET) en vez
de nombrar acciones de IAM especificas.

## Resumen de la politica minima pedida

Para el access key de desarrollo (y, mas adelante, el de produccion) que
usa esta aplicacion, el permiso necesario sobre el bucket configurado
(`R2_BUCKET_NAME`) es:

- **Put** (subir objetos).
- **Lectura** (cubre tanto comprobar si un objeto existe -- HEAD -- como
  descargarlo -- GET).
- **Delete** (eliminar objetos).
- **Sin Listado** (`ListBucket`/`List` de ningun tipo).

Cloudflare R2 ofrece, en su dashboard, permisos predefinidos como
"Object Read & Write" (que normalmente cubre Put+Get+Delete, sin listado
separado) o permisos mas granulares segun el plan/version del dashboard
en el momento de configurar el token. Este documento pide el permiso que
cubra exactamente Put+lectura+Delete sin Listado -- el nombre exacto de
esa opcion en el dashboard de Cloudflare no se verifico en esta ronda
(ver "Decision pendiente").

## Checklist para Alex -- configurar/reemplazar la credencial de desarrollo

Esto se hace UNICAMENTE en el dashboard de Cloudflare R2 (o via su CLI
`wrangler`), nunca en este repositorio, y nunca por este script o por
Claude:

1. Ir a Cloudflare R2 -> el bucket configurado en `R2_BUCKET_NAME` ->
   "Manage API tokens" (o la seccion equivalente de tokens con alcance
   por bucket).
2. Crear (o editar) el token de desarrollo con el permiso mas angosto
   disponible en el dashboard que cubra Put + lectura (HEAD/GET) +
   Delete, SIN otorgar ningun permiso de listado.
3. **Decision pendiente (Alex):** si el dashboard de Cloudflare permite
   restringir el token a un prefijo de objeto especifico (por ejemplo
   `research/exports/*`) en vez de a todo el bucket, Alex decide si
   aplicar esa restriccion -- reduciria el radio de impacto de una fuga
   de esta credencial especifica al prefijo de exportaciones de
   investigacion, pero no es necesaria para que la aplicacion funcione
   (la aplicacion YA valida en codigo, antes de tocar la red, que
   ninguna clave fuera de ese prefijo se use -- `esClaveExportacionValida()`).
   No se verifico en esta ronda si esa restriccion por prefijo esta
   disponible en el dashboard real -- queda como decision/verificacion
   pendiente, nunca asumida.
4. Copiar el `Access Key ID` y el `Secret Access Key` del token nuevo/
   editado -- NUNCA pegarlos en este repositorio, en un commit, en un PR
   ni en ningun mensaje a Claude. Van directo a `.env` (local, fuera de
   git -- ver `.env.example`) o al gestor de secretos del entorno
   correspondiente.
5. Actualizar `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/
   `R2_BUCKET_NAME` en el `.env` local (o el entorno correspondiente).
6. Validar la credencial nueva corriendo el diagnostico de este PR:
   ```bash
   DIAGNOSTICAR_PERMISOS_R2=1 npx tsx scripts/diagnosticarPermisosR2.ts
   ```
   Debe reportar OK en las 4 operaciones (Put, HeadObject, GetObject,
   DeleteObject). El diagnostico sube, lee y borra una UNICA clave
   sintetica bajo `research/exports/diagnosticopermisos/` -- nunca toca
   ninguna clave real de una exportacion de un investigador, y limpia
   siempre (incluso si algo falla a mitad de camino).
7. Si el diagnostico reporta FALLO en alguna operacion, ajustar el
   permiso del token en el dashboard de Cloudflare (paso 2) y repetir el
   paso 6 -- nunca se asume que un permiso "deberia" estar ahi sin que el
   diagnostico lo confirme.

## Lo que este diagnostico NUNCA hace

- Nunca imprime la credencial (`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`)
  ni el `R2_ACCOUNT_ID` completo.
- Nunca imprime el contenido del objeto sintetico ni ninguna URL firmada.
- Nunca usa ni crea una clave fuera de
  `research/exports/diagnosticopermisos/` -- nunca toca una clave real.
- Nunca corre sin autorizacion explicita (`DIAGNOSTICAR_PERMISOS_R2=1`),
  exigida en cada ejecucion, nunca recordada de una corrida anterior.
- Nunca deja el objeto sintetico sin borrar -- la limpieza vive en un
  `finally`, corre incluso si Put/Head/Get fallan a mitad de camino.
- Nunca crea, rota ni modifica ninguna credencial -- solo LEE las
  variables de entorno ya configuradas y reporta si el permiso alcanza.
