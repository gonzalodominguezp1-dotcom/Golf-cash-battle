---
type: spec
title: Spec — La Estación Orbital en las partidas de mesa
description: WHAT y WHY de sacar La Estación Orbital (hoyo 22) del modo solo Mapas y meterla en el sorteo de las partidas de mesa, con su migración de base de datos.
tags: [sdd, spec, mapas, mesas]
timestamp: 2026-12-16T12:00:00Z
topic: sdd
slug: estacion-orbital-mesas
status: approved
branch: mapa-ronda1-main
---

# Spec — La Estación Orbital en las partidas de mesa

> Slug: `estacion-orbital-mesas` · Status: approved (pedido por el usuario el 2026-12-16: «escribe la spec y procede») · Created: 2026-12-16
> Inherits: [constitution](../constitution.md) · Promovida desde [ftd/mapa-estacion-orbital](../../ftd/mapa-estacion-orbital.md) porque cambia la base de datos (`course_count`, `course_max_strokes`), que es riesgo 2.

## Problem & why
La Estación Orbital ya está hecha, revisada por el usuario y dada por buena. Sigue marcada «solo Mapas», así que
las partidas de mesa, locales y online, sortean solo los 21 hoyos anteriores.

## Cost of not building it
Un mapa terminado que los jugadores de mesa nunca ven. No rompe nada hoy.

## The cheapest alternative
Dejarla solo en Mapas. Se descarta: el usuario lo ha pedido expresamente.

## What the user can do
- Juega La Estación Orbital como hoyo 22 en las partidas de mesa, locales y online, con el mismo sorteo que el resto.
- En las partidas online, el sorteo puede caer en ese hoyo; su máximo de golpes es 22.

## What result they get
- `course_count` pasa de 21 a 22 y `course_max_strokes` gana la entrada del hoyo 21 con valor 22.
- El hoyo deja de tener `mapsOnly` en `src/game/courses.js` y en su espejo del servidor.

## Goals
- La Estación Orbital sale en el sorteo de las partidas de mesa, locales y online.
- El servidor acepta y repite los golpes de ese hoyo con las mismas reglas que el cliente.

## Non-goals / out of scope
Ver "Out of scope" más abajo.

## Users & context
Jugadores de Golf Cash Battle en mesas locales (con bots) y online (con otros jugadores), con cuenta o invitados.

## What it must respect
- Los hoyos 0 a 20 no cambian de índice ni de máximo de golpes.
- No se toca `physics.js` ni el motor del juego: solo el sorteo y el máximo de golpes.
- Migración nueva y ordenada: `supabase/migrations/20261216120000_estacion_orbital_online.sql`. Ninguna migración
  anterior se edita.
- El espejo del servidor se sincroniza con `pnpm run sync:functions`.

## How it proves it
- `tests/estacion-orbital.test.js`: el hoyo no tiene `mapsOnly` y `MATCH_COURSE_COUNT` es 22.
- `tests/maps-only.test.js`: el último hoyo de mesa es La Estación Orbital, con 22 golpes, y la migración activa 22.
- `tests/sim-sync.test.js`: el sello del servidor coincide con el de los archivos compartidos.
- `pnpm test` completo: 2525 pass, 0 fail (2026-12-16).

## Behaviour
- Main path: el servidor sortea entre los primeros `course_count` hoyos (ahora 22, con La Estación Orbital en el índice 21) y el cliente usa `MATCH_COURSE_COUNT`, que ya la cuenta.
- Edge cases: la copia de `courses.js` del servidor coincide con la del juego (`pnpm run sync:functions`).
- Error paths: si la migración no se aplica, las mesas siguen sorteando 21 hoyos; nada se rompe.

## Acceptance criteria
- Given el juego actualizado, When se crea una partida local, Then La Estación Orbital puede salir en el sorteo.
- Given `course_count` = 22, When el servidor crea un torneo, Then puede incluir el índice 21 y `submit-hole` valida sus golpes con un máximo de 22.
- Given la pantalla Mapas, When el jugador elige La Estación Orbital, Then sigue pudiendo practicarla.

## Out of scope
- Cambios visuales del hoyo (ya dados por buenos).
- El harness rsc y sus permisos de git: van en otro cambio.
- Desplegar la migración en la base de datos de producción: la aplica el flujo normal del proyecto al subir a `main`.

## Points to clarify
- **decidido** — Sacar La Estación Orbital de «solo Mapas»: pedido por el usuario el 2026-12-16.
- **suposición tomada** — El límite de 22 golpes del hoyo 21 es el de `courses.js`. *Riesgo:* si se quiere más estricto, se cambia en `course_max_strokes`.
