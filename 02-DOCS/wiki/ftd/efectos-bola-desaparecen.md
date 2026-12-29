---
type: feature
title: Los efectos de la bola desaparecen en algunas partidas
description: El control de rendimiento bajaba los efectos al mínimo y en pantallas de 60 Hz no los volvía a subir.
tags: [ftd, skins, rendimiento]
timestamp: 2026-12-28T13:00:00Z
author: Chakets
branch: la-chaqueta-bionica
status: superseded
---

# Intent
Los efectos de la bola equipada no deben desaparecer para toda la partida por un tirón.

# Scope
Solo `src/game/render/perfGovernor.js`.

# Checklist
- [x] Fallo reproducido con reloj falso (tras 2,6 s lentos seguía en `low` 2 min a 60 fps).
- [x] Umbral de subida 18 ms, 4 s sin medir tras cargar, espera doble en cada bajada: `tests/perf-governor.test.js`.
- Sin comprobar en el juego: el control se retiró el mismo día.

# Evidence
Las dos pruebas de recuperación fallaban antes del arreglo.

# Next
Nada: `perfGovernor.js` ya no existe. Los efectos van siempre al máximo, ver [[pantalla-carga-mapas]].

# Related
[[bolas-legendarias-efectos]]
