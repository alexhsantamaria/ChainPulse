# Nota técnica — generación del cliente de Prisma en entornos de Claude

**Fecha:** 2026-12-15
**Alcance:** reproducibilidad del proceso de instalación/validación entre entornos (punto 8 del plan de cierre).

## Síntoma

Dentro de cualquier sesión de Claude (contenedor en la nube, o el puente de dispositivo hacia
Mac/Windows), `prisma generate` — ya sea invocado directo o como `postinstall` de `npm install` —
falla con:

```
Error: Failed to fetch sha256 checksum at https://binaries.prisma.sh/.../schema-engine.sha256
- 403 host is not on the allow list
```

y, si se ignora el checksum (`PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING=1`), falla igual al intentar
descargar el binario (`libquery_engine.so.node.gz`) del mismo host.

## Causa raíz (confirmada, no hipótesis)

`binaries.prisma.sh` no está en la lista de dominios permitidos del proxy de salida que usan las
sesiones de Claude — ni el contenedor en la nube ni el puente a una computadora del usuario
(confirmado con `curl` directo: `403` del proxy en ambos casos, mientras que `registry.npmjs.org` y
`github.com` sí responden `200`). Esto ocurre **independientemente de la máquina física** a la que
esté enlazada la sesión (se reprodujo igual en el puente al Mac y, antes de eso, ya estaba
documentado en el propio historial del proyecto — ver `docs/engineering/HISTORIAL-DESARROLLO.md`,
sección "Prisma sin motor Rust (Windows ARM64)" — como una limitación conocida de estos entornos
desde el inicio del proyecto).

No es un problema de:
- Dependencias incompatibles (`npm ls` no mostró conflictos reales de peer-deps en
  `@prisma/client`/`@prisma/adapter-pg`/`prisma`/`typescript`).
- El código del proyecto o el `schema.prisma` (válido; `engineType = "client"`, ver ADR-0003, evita
  que el *cliente generado* necesite un binario nativo en runtime — pero la CLI de Prisma igual
  necesita red para generarlo la primera vez en cada máquina).
- Una configuración rota de ninguna de las dos máquinas de desarrollo.

## Solución reproducible

`prisma generate` (y por lo tanto `npm install`, que lo dispara vía `postinstall`) debe ejecutarse
**desde una terminal nativa, fuera de cualquier sesión de Claude**, en una máquina con acceso normal
a internet:

```bash
cd <carpeta del proyecto>
npx prisma generate
```

Una vez generado, el cliente queda escrito en disco (`node_modules/@prisma/client`) y no hace falta
volver a generarlo en esa máquina hasta el próximo cambio de `schema.prisma` o `npm install` limpio.
Confirmado el 2026-12-15 en Windows (`C:\Users\alx\Documents\BigDevelopment\Proyectos\ChainPulse`),
con Node 22 x64 portátil (ver README, sección "Entorno de desarrollo").

## Verificación posterior (2026-12-15, con el cliente ya generado correctamente)

Corrido en Windows, con red real, sobre el mismo commit (`b918f287`):

| Validación | Resultado |
|---|---|
| `npm run lint` | 0 errores, 1 advertencia preexistente (`scripts/auditoria/generar-matriz-209-v12.mjs`, no relacionada con código de la app) |
| `npm run typecheck` | 0 errores |
| `npm run test` | 279/279 archivos, **3029/3029 pruebas** pasando |
| `npm run build` | build de producción exitoso, 89 rutas generadas |

Esto confirma que los 49-55 errores de `typecheck` y los 23 fallos de `test` observados previamente
en sesiones de Claude (cloud/Mac) eran enteramente artefacto de un cliente de Prisma incompleto por
esta misma causa de red — no defectos reales de código. No fue necesaria ninguna corrección de
código a partir de este hallazgo.

## Recomendación operativa

Mantener el criterio ya documentado en el README ("Entorno de desarrollo — dónde correr qué"): el
Mac/sesión de Claude se usa para escribir código, `typecheck`, `lint` y pruebas unitarias sin red;
toda operación que dependa de `prisma generate`/`migrate`/`.env` real se corre siempre desde la
carpeta de Windows, en una terminal nativa fuera de Claude.
