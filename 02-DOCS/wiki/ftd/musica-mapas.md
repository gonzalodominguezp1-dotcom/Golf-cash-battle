---
type: ftd
title: Música de los mapas
description: Música propia para los doce mapas que no tenían y grada más alta en El Gran Estadio.
tags: [ftd, audio, mapas]
timestamp: 2026-12-29T00:00:00Z
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---
# Música de los mapas

## Intent
Doce mapas solo tenían ambiente y efectos. Cada uno recibe una pista propia con el carácter acordado con el usuario.

## Scope
Dentro: volcán, selva, glaciar, roble, santuario, orbital, nubes, galaxia, cañón, runas, estanque y mansión; más volumen
para los cánticos de El Gran Estadio; prompts de Lyria por si alguna se quiere sustituir por una grabada.

Fuera: música en El Gran Estadio (decisión del usuario: ya tiene la grada), música de menús y de partida, y carreras.

## Decisiones
- **Un motor común** (`src/game/audio/pieceSynth.js`) y una partitura por archivo (`src/game/audio/pieces/<id>.js`).
- **Obra propia:** las películas son referencia de carácter e instrumentos; ninguna melodía se cita.
- **Memoria:** solo se guarda la pista que suena; antes se acumulaban durante la partida.
- **Carrera:** comparte tema con El Viejo Roble, pero no su música.
- **Grada:** ganancia propia ×3 en los cánticos (`CHANTS`), sin tocar el ambiente de los demás mapas.

## Checklist
- [ ] T1 Motor común — el Kraken sale idéntico (misma huella) y `vite build` pasa
- [ ] T2 Grada más alta — ganancia propia y tests en verde
- [ ] T3 Tanda 1: canon, mansion, volcan, selva, santuario, orbital — `tests/map-music.test.js`
- [ ] T4 Tanda 2: glaciar, roble, nubes, galaxia, runas, estanque — `tests/map-music.test.js`
- [ ] T5 Conectar en `themes.js` — test de enlace en verde
- [ ] T6 Prompts de Lyria en `02-DOCS/audio/plan-sonido.md`
- [ ] T7 Cierre — tests, build, `rsc risk` y revisor
- [ ] T8 Escucha del usuario

## Evidence

## Next
Tanda 1.
