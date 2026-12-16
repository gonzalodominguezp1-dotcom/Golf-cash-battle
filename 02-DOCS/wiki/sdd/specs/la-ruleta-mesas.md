---
type: spec
title: Spec — La Ruleta en las partidas de mesa
description: WHAT y WHY de meter La Ruleta en el sorteo de las partidas de mesa, con un bolsillo elegido por el servidor al crear la partida y una franja por jugador.
tags: [sdd, spec, mapas, mesas, ruleta]
timestamp: 2026-12-16T18:00:00Z
topic: sdd
slug: la-ruleta-mesas
status: approved
branch: la-chaqueta-bionica
---

# Spec — La Ruleta en las partidas de mesa

> Slug: `la-ruleta-mesas` · Status: draft (pendiente de aprobación de la persona) · Created: 2026-12-16
> Inherits: [constitution](../constitution.md) · Riesgo 2 o más: cambia la base de datos, el servidor de validación y el sorteo de las partidas.

## Problem & why
La Ruleta solo se juega en el modo local de la pantalla Mapas. Cada giro elige un bolsillo al azar en el propio cliente
y el servidor no interviene, así que no puede usarse en una mesa, donde el servidor tiene que validar los golpes de todos.

## Cost of not building it
La Ruleta queda como un mapa aparte que las mesas nunca sortean. No rompe nada hoy.

## The cheapest alternative
Añadirla con un bolsillo fijo (hoyo fijo). Se descarta: el usuario quiere que el número sea aleatorio y que cada partida
tenga el suyo.

## What the user can do
- En una partida de mesa, el sorteo puede poner La Ruleta como un hoyo más.
- Al entrar en ese hoyo, el bolsillo ya está decidido para toda la mesa (lo sortea el servidor al crear la partida).
- Cada jugador elige su franja (0, 1-12, 13-24 o 25-36) al entrar, y su salida cambia según la franja.

## What result they get
- El hoyo cae en el bolsillo que salió al crear la partida. Todos los jugadores de la mesa juegan contra el mismo bolsillo.
- Cada jugador ve el giro (la bola cae en su bolsillo) como en el modo local, pero con el número que decidió el servidor.
- El servidor valida los golpes de cada jugador con la franja que eligió y con el bolsillo de la partida.

## Goals
- La Ruleta sale en el sorteo de las partidas de mesa, locales y online, como cualquier otro hoyo.
- El bolsillo lo sortea el servidor con aleatoriedad criptográfica al crear la partida; el cliente no puede elegirlo.
- Cada jugador tiene su franja y el servidor la conoce para validar sus golpes.

## Non-goals / out of scope
- El modo local de la pantalla Mapas no cambia: sigue girando en el propio cliente, como ahora.
- No se cambian `physics.js` ni el motor de la ruleta; solo se añade el bolsillo y la franja como datos de la partida.

## Users & context
Jugadores de Golf Cash Battle en mesas locales (con bots) y online (con otros jugadores), con cuenta o invitados.

## What it must respect
- Los hoyos 0 a 21 no cambian de índice ni de máximo de golpes. La Ruleta entra como índice 22, al final.
- El servidor no confía en lo que mande el cliente sobre el bolsillo ni la franja: los toma de la partida guardada.
- Migraciones nuevas y ordenadas; ninguna migración anterior se edita.
- Los archivos compartidos con el servidor se sincronizan con `pnpm run sync:functions`, y `submit-hole` se redespliega.
- Sin cambios de producción sin permiso explícito de la persona.

## How it proves it
- Test de sorteo: el número sale entre 0 y 36 y el bolsillo elegido coincide con el de la partida guardada.
- Test de validación: una partida con franja y bolsillo conocidos acepta los golpes correctos y rechaza los de otra franja.
- `tests/sim-sync.test.js`: el sello del servidor coincide con los archivos compartidos.
- `pnpm test` completo en verde antes de cualquier despliegue.

## Behaviour
- Main path: al crear la partida, el servidor sortea el bolsillo y lo guarda. Al entrar en La Ruleta, cada jugador elige su franja; el cliente dibuja el giro hasta ese bolsillo y el servidor repite los golpes con la franja y el bolsillo guardados.
- Edge cases: franja 0 con bolsillo 0 (pleno, 0 golpes); dos jugadores con la misma franja (la salida es la misma, el juego sigue normal).
- Error paths: si el servidor no encuentra la franja del jugador, responde error controlado y no valida el hoyo (sin `invalid_shots` engañoso).

## Acceptance criteria
- Given una partida con La Ruleta en el sorteo, When se crea, Then el servidor guarda un bolsillo entre 0 y 36.
- Given una partida ya creada, When dos jugadores entran en La Ruleta con franjas distintas, Then cada uno ve su salida y el mismo bolsillo.
- Given un jugador con franja 1-12, When envía golpes válidos, Then `submit-hole` los acepta con el hoyo de su franja y el bolsillo guardado.
- Given la pantalla Mapas, When se juega La Ruleta en local, Then sigue girando como ahora.

## Decisiones (aprobadas, 2026-12-16)
- **decidido** — **Par del hoyo: 3 fijo** para cualquier franja y bolsillo. Los bots y el marcador lo usan.
- **decidido** — **Bots:** cada bot elige franja al azar.
- **decidido** — **Máximo de golpes: 8** (el valor por defecto).
- **decidido** — **Modos:** mesas locales, online y matchmaking, como el resto de hoyos.
- **decidido** — **Franja del jugador:** la elige al entrar en el hoyo. En online, el servidor la guarda por jugador; en local, la guarda la propia partida.

## Estado de la implementación
- **Hecho:** resolutor puro del hoyo de mesa, [src/game/roulette/rouletteMatch.js](../../../../src/game/roulette/rouletteMatch.js) (`drawRoulettePocket`, `rouletteMatchHole`), con tests en `tests/roulette-match.test.js`. Par 3 y 8 golpes fijos. `pnpm test`: 2534 pass, 0 fail.
- **Pendiente, en fases:**
  1. Entrada en `COURSES` como índice 22 con marca de hoyo de ruleta, y resolverla en las 8 llamadas de `src/main.js` que leen `COURSES[match.courses[i]]` (incluido el inicio de hoyo y el marcador).
  2. Cliente: pantalla de elección de franja al entrar en el hoyo de ruleta de mesa; bots con franja aleatoria.
  3. Servidor: migración con el bolsillo y la franja por partida; el sorteo del bolsillo al crear la partida; `submit-hole` valida con la franja del jugador y el bolsillo guardado.
  4. `pnpm run sync:functions` (añadir `rouletteCourse.js` y `rouletteMatch.js` a la lista compartida) y redespliegue de `submit-hole`, solo con permiso explícito.

## Points to clarify
- **suposición tomada** — El bolsillo se sortea al crear la partida, no al llegar al hoyo. *Riesgo:* si se quiere sortear al llegar, la validación cambia.
- **suposición tomada** — El modo local de Mapas no cambia. *Riesgo:* ninguno; se mantiene como ahora.

## Out of scope
- Cambios visuales de la rueda o del giro (ya están hechos).
- Desplegar en producción sin permiso.
- Torneos con pagos o ranking especial para La Ruleta.
