---
title: Orquestación de tareas pendientes (prompts 2026-11-24)
status: in-progress
date: 2026-11-28
---

# Orquestación 2026-11-28

Las tareas vienen de `02-DOCS/raw/prompts-2026-11-24/`. Cada tarea se trabaja en su propio worktree, en una rama que sale de `la-chaqueta-bionica`. Todo se fusiona en **`la-chaqueta-bionica-integracion`** (`.worktrees/integracion`). **No se ha hecho push y no se ha aplicado ninguna migración.**

## Estado

| # | Tarea | Estado | Rama | Tests / build |
|---|---|---|---|---|
| 1 | Verificación de email | Hecha antes (FTD `done`) | — | verde |
| 2 | Tutorial de bienvenida | **Fusionada en la integración** (3 rondas de revisión + seguridad) | `la-chaqueta-bionica-tarea-02-tutorial` | verde |
| 3 | Marcador de golpes | FTD `in-progress`: falta probarla en partida real. No se reimplementa | — | verde |
| 4 | Avatares y marcos | Hecha antes (FTD `done`) | — | verde |
| 5 | Skins de rivales | **Fusionada en la integración** (2 rondas + 2 de seguridad) | `la-chaqueta-bionica-tarea-05-skins` | verde |
| 6 | Móvil: controles bloqueados | **Fusionada en la integración** (2 rondas) | `la-chaqueta-bionica-tarea-06-movil` | verde |
| 7 | Pellizco, rueda y menos tiros sin querer | **Fusionada en la integración** (2 rondas) | `la-chaqueta-bionica-tarea-07-zoom` | verde |
| 8 | Spec de muros y farolas | Ya escrita, sin commitear (Paso M, F2), en `.worktrees/la-chaqueta-bionica`. Es trabajo de otra sesión y no se ha tocado | — | — |
| 9 | Pausa y resultado único | El diseño está aprobado y commiteado (`ad207be`). La implementación está en curso | `la-chaqueta-bionica-tarea-09-pantallas` | pendiente |

**Integración** con las tareas 2, 5, 6 y 7, comprobada por el orquestador: `pnpm test` da **1527/1527** y `pnpm run build` sale **en verde**.

La integración incluye además `c0776bd`, que restaura `hubScene.js`, `hubFlag.js` y `hubAmbient.js` con sus tests. El commit `c125499` los borró por error y `main.js` seguía importándolos, así que el build fallaba.

## Por qué no se ha tocado `la-chaqueta-bionica`

Esa rama está sacada en `.worktrees/la-chaqueta-bionica`, que tiene unos 72 cambios sin commitear: muros, Paso M/V y cambios en `GolfGame.js` y `main.js`. Fusionar ahí chocaría con esos ficheros, y mover la rama a la fuerza dejaría esos cambios descolocados.

**Pasos para llevar la integración a `la-chaqueta-bionica`**, cuando esos cambios estén commiteados:

```
git -C .worktrees/la-chaqueta-bionica merge la-chaqueta-bionica-integracion
```

Si al fusionar sale conflicto en `GolfGame.js` o `main.js`, hay que resolverlo. La restauración de `hubScene.js` choca con el `main.js` sin commitear, que ya no importa ese fichero: si el hub viejo ya no se usa, se pueden borrar los tres ficheros en ese merge.

## Migraciones escritas y sin aplicar

| Fichero | Qué hace | Antes de aplicar |
|---|---|---|
| `20261128120000_welcome_tutorial.sql` | Añade la columna `profiles.tutorial_seen_at` y la función `claim_welcome_tutorial()`, que dice si el tutorial ya se vio | Ejecutar las consultas 2 y 3 de `supabase/audit/auth_security_audit.sql`. Confirmar que existe la fila de `profiles` al registrarse |
| `20261128150000_skins_rivales.sql` | `_tournament_json` publica `{id, seed}` de la skin. Las skins de ranking se validan con `ranking_awards` y las de prestigio con la XP del servidor. `_level_of_xp` se acota para que una XP enorme no tumbe la mesa | Ninguno. No se ha probado en Postgres |

Se aplican en orden, solo con permiso de la persona: `pnpm dlx supabase db push --linked --yes`.

## Riesgos y decisiones abiertas

- **T6:** falta comprobar en un Android real si, tras el aviso de Chrome sin cambiar de app, el siguiente toque responde. Es el caso 5 de la checklist.
- **T5:** la XP del primer `save_progress` no tiene tope y el inventario lo declara el cliente. Por eso todavía se pueden lucir skins de prestigio y cosméticas sin haberlas ganado. Ranking sí queda cerrado. Trabajo futuro: un tope de XP en el primer guardado.
- **T7:** sin captura de puntero, si un dedo lleva más de 500 ms quieto y baja otro, se toma como un toque nuevo, no como pellizco.
- **Sincronización de la wiki (`rsc/knowledge`):** hay choques en `decisions.md`, `tutorial-bienvenida.md`, `index.md` y `reglas-y-economia.md`. Se resuelven a mano al fusionar en `la-chaqueta-bionica`.

## Checklist manual

Cada FTD tiene su checklist:
- `movil-controles-bloqueados.md`
- `tutorial-bienvenida.md`
- `zoom-pellizco-rueda.md`
- `skins-rivales.md`
- `pantallas-partida-rediseno.md` (cuando termine la 9)

## Si se corta la sesión

1. Mira `git -C .worktrees/tarea-09-pantallas log --oneline la-chaqueta-bionica-integracion..` para ver hasta qué pieza llegó la 9.
2. Termina la 9 siguiendo `pantallas-partida-rediseno.md`.
3. Pásale una revisión.
4. Fusiónala en `la-chaqueta-bionica-integracion` y ejecuta `pnpm test` y `pnpm run build`.
