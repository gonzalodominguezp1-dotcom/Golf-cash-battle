---
type: spec
title: Spec — El Santuario Celestial en las partidas de mesa
description: WHAT y WHY de sacar El Santuario Celestial del modo solo Mapas y meterlo en el sorteo de las partidas de mesa (locales y online), con el hoyo a ras del césped.
tags: [sdd, spec, mapas, mesas]
timestamp: 2026-12-09T12:00:00Z
topic: sdd
slug: santuario-celestial-mesas
status: draft
branch: la-chaqueta-bionica-mapas
---

# Spec — El Santuario Celestial en las partidas de mesa

> Slug: `santuario-celestial-mesas` · Status: draft · Created: 2026-12-09
> Inherits: [constitution](../constitution.md) · Promovida desde [ftd/mapa-santuario-celestial](../../ftd/mapa-santuario-celestial.md) porque cambia una configuración de la base de datos (`course_count`, `course_max_strokes`), que es riesgo 2.

## Problem & why
El Santuario Celestial ya está hecho y jugable, pero está marcado «solo Mapas»: únicamente sale en la práctica
(Modo Libre desde la pantalla Mapas). Las partidas de mesa, locales y online, sortean solo los hoyos anteriores.
Además, el hoyo de los campos del Viejo Roble y del Santuario estaba hundido en un embudo, y eso hacía el hoyo en
uno demasiado fácil; ahora queda a ras del césped, y el campo ya puede entrar a jugar con dinero de por medio.

## Cost of not building it
Un mapa terminado que los jugadores de mesa nunca ven. La variedad de las mesas se queda en 19 hoyos y el trabajo
del Santuario solo lo disfruta quien practica. No rompe nada hoy.

## The cheapest alternative
Dejar el Santuario solo en Mapas. Cuesta cero, pero el mapa no entra en las mesas. Se descarta porque el motivo de
dejarlo fuera («hasta que se active») era esperar al ajuste del hoyo, que ya está hecho.

## Goals
- El Santuario Celestial sale en el sorteo de las partidas de mesa, locales y online.
- El servidor acepta y repite los golpes de ese hoyo con las mismas reglas que el cliente.
- El Gran Estadio también entra en las mesas (decidido después; ver [gran-estadio-mesas](gran-estadio-mesas.md)).

## Non-goals / out of scope
- Cambiar la física, el antibots o la economía de las mesas.
- Rediseñar el campo del Santuario (el hoyo a ras ya se hizo en el cambio anterior).
- Sacar El Gran Estadio de «solo Mapas»: se hizo aparte, en [gran-estadio-mesas](gran-estadio-mesas.md).

## Users & context
Jugadores de Golf Cash Battle en mesas locales (con bots) y online (con otros jugadores), con cuenta o invitados.

## What the user can do
- Jugar El Santuario Celestial en una mesa, igual que cualquier otro hoyo del sorteo.
- Seguir jugándolo en la práctica desde la pantalla Mapas.

## What result they get
- El hoyo puede tocarles en el sorteo de una mesa, con su límite de golpes y su resultado como el resto.

## What it must respect
- El sorteo de los hoyos sigue siendo el mismo para todos los jugadores de una mesa.
- El límite de golpes del hoyo en el servidor coincide con el del juego (20).
- La migración solo cambia dos claves de `app_config` (`course_count` y `course_max_strokes`) y se puede deshacer
  volviendo a los valores anteriores (19 hoyos; sin la entrada «19» en `course_max_strokes`).
- Las partidas que ya están en curso no cambian: el torneo guarda sus hoyos al crearse.

## How it proves it
- `tests/maps-only.test.js`: los hoyos solo de Mapas van al final y El Gran Estadio es el primero.
- `tests/courses.test.js`, `tests/obstaculos-juego.test.js` y `tests/oak-tree.test.js` en verde.
- Tras aplicar la migración: `supabase migration list --linked` la muestra aplicada.

## Behaviour
- Main path: el servidor sortea entre los primeros `course_count` hoyos (ahora 20, con el Santuario en el índice 19) y el cliente usa `MATCH_COURSE_COUNT`, que ya cuenta el Santuario.
- Edge cases: la copia de `courses.js` de la función `submit-hole` coincide con la del juego (`pnpm run sync:functions`); si no, el servidor no repetiría bien los golpes.
- Error paths: si la migración no se aplica, las mesas online siguen sorteando 19 hoyos y las locales 20; nada se rompe.

## Acceptance criteria
- Given el juego actualizado, When se crea una partida local, Then el Santuario puede salir en el sorteo.
- Given `course_count` = 20, When el servidor crea un torneo, Then puede incluir el índice 19 y `submit-hole` valida sus golpes con un máximo de 20.
- Given la pantalla Mapas, When el jugador elige El Santuario, Then sigue pudiendo practicarlo.
- Given El Gran Estadio, Then sigue sin salir en las mesas.

## Points to clarify
- **suposición tomada** — El límite de 20 golpes del hoyo es el de `courses.js`. *Base:* es lo que ya trae el hoyo. *Riesgo:* si se quiere más estricto, se cambia en `course_max_strokes`.
- **decidido** — Sacar El Gran Estadio de «solo Mapas»: hecho en [gran-estadio-mesas](gran-estadio-mesas.md) (2026-12-10).

## Estado (2026-12-10)

- Migración `20261209120000_santuario_celestial_online.sql` aplicada: `course_count` 20 y `course_max_strokes` `"19": 20`.
- Hoy el sorteo incluye también El Gran Estadio (índice 20, `course_count` 21). Ver [gran-estadio-mesas](gran-estadio-mesas.md).
- El tope de golpes de `submit-hole` pasó de 20 fijo a `MAX_SHOTS_PER_HOLE` (ver `tests/sim-sync.test.js`). Hay que redesplegar `submit-hole`.
