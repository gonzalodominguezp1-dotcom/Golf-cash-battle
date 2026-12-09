---
type: spec
title: Spec — El Gran Estadio en las partidas de mesa
description: WHAT y WHY de sacar El Gran Estadio del modo solo Mapas y meterlo en el sorteo de las partidas de mesa (locales y online).
tags: [sdd, spec, mapas, mesas, estadio]
timestamp: 2026-12-09T20:00:00Z
topic: sdd
slug: gran-estadio-mesas
status: approved
branch: la-chaqueta-bionica-estadio
---

# Spec — El Gran Estadio en las partidas de mesa

> Slug: `gran-estadio-mesas` · Status: approved (aprobada por el usuario el 2026-12-09) · Created: 2026-12-09
> Inherits: [constitution](../constitution.md) · Promovida desde [ftd/mapa-gran-estadio](../../ftd/mapa-gran-estadio.md) porque cambia una configuración de la base de datos (`course_count`, `course_max_strokes`), que es riesgo 2. Mismo patrón que [santuario-celestial-mesas](santuario-celestial-mesas.md).

## Problem & why
El Gran Estadio está hecho y subido a main, pero marcado «solo Mapas». El usuario quiere jugarlo online («Actualiza la bbdd para jugarlo online»).

## Cost of not building it
Un mapa terminado que las mesas no sortean.

## The cheapest alternative
Dejarlo solo en Mapas. Se descarta: el usuario pide jugarlo online.

## Goals
- El Gran Estadio sale en el sorteo de las partidas de mesa, locales y online.
- El servidor acepta y repite los golpes del hoyo con las mismas reglas que el cliente (copia de `courses.js` en `submit-hole` sincronizada y la función desplegada).

## Non-goals / out of scope
- Cambiar la física, el antibots o la economía de las mesas.
- Rediseñar el campo del estadio.

## Users & context
Jugadores de Golf Cash Battle en mesas locales (con bots) y online.

## What the user can do
- Jugar El Gran Estadio en una mesa, como cualquier otro hoyo del sorteo, y seguir practicándolo desde Mapas.

## What result they get
- El hoyo puede tocarles en el sorteo, con su límite de 30 golpes y su resultado como el resto.

## What it must respect
- El sorteo es el mismo para todos los jugadores de una mesa.
- El límite de golpes del servidor coincide con el del juego (30).
- La migración `20261209200000_gran_estadio_online.sql` solo cambia `course_count` (20 → 21) y `course_max_strokes` (añade «20»: 30); se deshace volviendo a 20 y quitando la entrada «20».
- Las partidas en curso no cambian: el torneo guarda sus hoyos al crearse.

## How it proves it
- `tests/maps-only.test.js`: El Gran Estadio es el último hoyo de mesa (índice 20), `MATCH_COURSE_COUNT` = 21 y su máximo es 30.
- Tras aplicar: `supabase migration list --linked` muestra `20261209200000` aplicada y `submit-hole` desplegada.

## Behaviour
- Main path: el servidor sortea entre los primeros 21 hoyos; el cliente usa `MATCH_COURSE_COUNT` (sin hoyos mapsOnly = todos).
- Edge cases: `pnpm run sync:functions` antes de desplegar `submit-hole`.
- Error paths: si la migración no se aplica, las mesas online siguen con 20 hoyos; nada se rompe.

## Acceptance criteria
- Given `course_count` = 21, When el servidor crea un torneo, Then puede incluir el índice 20 y `submit-hole` valida sus golpes con un máximo de 30.
- Given la pantalla Mapas, When el jugador elige El Gran Estadio, Then sigue pudiendo practicarlo.

## Points to clarify
- **suposición tomada** — Máximo 30 golpes, el de `courses.js` (par 18). *Riesgo:* si se quiere más estricto, se cambia en `course_max_strokes`.
