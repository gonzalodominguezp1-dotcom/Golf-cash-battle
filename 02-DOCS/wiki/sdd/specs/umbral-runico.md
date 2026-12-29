---
type: spec
title: Spec — El Umbral Rúnico
description: Mapa nuevo de ruinas rúnicas en un bosque lúgubre, con dos portales de arco, tres rutas y tema propio.
tags: [sdd, spec, mapas]
timestamp: 2026-12-24T12:00:00Z
topic: sdd
slug: umbral-runico
status: implemented
branch: la-chaqueta-bionica-runas
---

# Spec — El Umbral Rúnico

> Slug: `umbral-runico` · Status: approved (el usuario, 2026-12-24: «Apruebo, constrúyelo») · Created: 2026-12-24
> Inherits: [constitution](../constitution.md)
> Referencias del usuario: `02-DOCS/attachments/umbral-runico/` (1 alzado, 2 cenital, 3 isométrica)

## Problem & why
El usuario quiere un mapa lúgubre y misterioso, parecido a sus tres imágenes, y un tema rúnico dedicado. Rechazó dos
mapas anteriores por baja calidad: el listón es el parecido con las referencias, no solo que se pueda jugar.

## Cost of not building it
No hay ningún mapa de este ambiente. No rompe nada hoy.

## The cheapest alternative
Recolorear un mapa existente con otro tema. Se descarta: no daría ni el trazado ni los portales de las imágenes.

## What the user can do
- Elegir El Umbral Rúnico en la pantalla Mapas y jugarlo entero.
- Desde la salida, ir por el oeste (largo y con muros), entrar en el portal (preciso y corto) o pasar junto al portal y
  subir por el este (bloques rúnicos y bordes rotos).
- Entrar por el portal inferior y salir por el superior, sobre la plataforma, mirando a la rampa del hoyo.

## What result they get
- Un anillo de calles de piedra alrededor de una plaza hundida con el hoyo, como en la imagen 2.
- Dos arcos de piedra en pie, con runas y vórtice vertical, como en la imagen 3.
- Piedra oscura con musgo, césped apagado, runas cian y magenta, braseros de fuego azul y violeta, niebla baja,
  arroyo, cascadas y bosque de árboles retorcidos.

## Goals
- Que se reconozcan las tres imágenes al ver el mapa desde arriba y desde la salida.
- Que las tres rutas sirvan: ninguna gana siempre y ninguna sobra.
- Que el tema `runas` y sus piezas valgan para más mapas rúnicos.

## Non-goals / out of scope
- Mesas online: sale solo en Mapas (`mapsOnly`), sin migración ni despliegue.
- Portal de vuelta, enemigos, puzles de runas y modo carrera.
- Cambiar el aspecto de los portales de otros hoyos.

## Users & context
Jugadores en móvil y escritorio, y los rivales automáticos.

## What it must respect
- Los índices de los demás hoyos no cambian; los mapas nuevos van al final.
- El Gran Cañón está en curso en otra rama y querrá el mismo índice (24): el segundo en integrarse se renumera.
- Física determinista y copia del servidor al día (`pnpm run sync:functions`).
- Los portales actuales se comportan y se ven igual que hoy.

## How it proves it
- Capturas desde la salida, cada portal, la plaza y la vista cenital, comparadas con las tres referencias.
- Dificultad medida con `scripts/difficulty-lab.mjs`, con y sin el portal.
- Tests del mapa, `pnpm test` completo y `pnpm build` en verde, con su salida anotada en la ficha.
- El usuario lo juega y da el visto bueno final.

## Behaviour
- Main path: salida, calle inferior, una de las tres rutas, plataforma, rampa y plaza del hoyo.
- La bola que cae al arroyo vuelve al sitio del golpe.
- La bola que entra en el portal conserva la rapidez y sale hacia el sur, sin volver a entrar.

## Acceptance criteria
- AC1: cada ruta llega al hoyo con golpes posibles, y los rivales automáticos lo terminan.
- AC2: media simulada entre 8 y 12 golpes, y menos del 2 % sin embocar en 20.
- AC3: la ruta del este se puede jugar aunque se falle el portal.
- AC4: una bola que entra en el portal a cualquier velocidad de tiro sale por el superior sin rebote entre portales.
- AC5: no hay escalones en el césped fuera de los bordes previstos.
- AC6: modelo de hasta 150.000 triángulos y 5 MB; en calidad Baja se quitan hiedra, niebla baja y sombras.
- AC7: la bola, el hoyo y los bordes se distinguen en toda la pista pese al ambiente oscuro.
- AC8: en los demás hoyos, los tests de portales siguen en verde sin cambiarlos.

## Assumptions
- El portal inferior es la entrada y el superior la salida: en las imágenes 2 y 3 hay una bola en la plataforma de arriba.
- Las cotas de la imagen 1 (0 a 14,2 m) se comprimen: la pista va de 0 a 2,4 m, y la sensación de altura la dan los
  muros y el barranco. La imagen no es ortográfica y sus cotas no cuadran entre sí.
- El trazado se endereza a los ejes: las cuestas del motor son rectángulos sin girar.

## Points to clarify
- **suposición tomada** — Lectura del recorrido (tres rutas, entrada por el portal de la derecha y salida por el de arriba): confirmada por el usuario el 2026-12-24.
