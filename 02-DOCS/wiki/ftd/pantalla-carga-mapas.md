---
type: feature
title: Pantalla de carga de Mapas y efectos de la bola siempre completos
description: Cada tarjeta de Mapas (hoyos, circuitos y ruleta) se carga entera detrás de una pantalla con progreso real; los efectos de la bola ya no se recortan nunca.
tags: [ftd, mapas, carga, skins, rendimiento]
timestamp: 2026-12-28T18:00:00Z
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---

# Intent
Entrar a un mapa desde «Mapas» sin tirones: no se entra hasta que campo, texturas, bola, efectos y shaders están listos.
Los efectos de la bola van siempre al máximo.

# Scope
- Pantalla: las 18 tarjetas de «Mapas» (15 hoyos, 2 circuitos y la ruleta), por `loadMap()` en `src/main.js`. Empezó solo en
  La Mansión Encantada; la persona lo aprobó el 2026-12-28. Reiniciar, repetir, «hoyo siguiente» y la carrera con amigos entran
  como antes.
- Efectos al máximo: todos los mapas y modos, en cualquier calidad.
- Fuera: física, simulación, tiempos de juego, resto de la calidad automática y movimiento reducido.

# Decisions
- No existía un SVG del campo: la persona eligió la foto de la tarjeta.
- A los 15 s se entra con lo que haya. Sin el motor del juego no hay a dónde entrar: aviso con Reintentar y Volver.
- El trabajo lo hace el calentado que ya había (`gamePreloader` y `GolfGame.prepare`), con un límite común (`deadline`).
- La barra solo avanza con pasos terminados y bytes descargados. Los shaders no informan de su avance: ahí se queda quieta.
- Se retira `perfGovernor.js`. El material de la bola sigue la calidad elegida; los efectos (`SkinFX`), no.
- Ruleta: la pantalla sale tras elegir la franja, y el giro empieza al entrar. Circuitos: se preparan también las skins de los rivales.
- Con el tutorial guiado activo se entra como antes, sin pantalla.

# Checklist
- [x] Efectos fijos al máximo y control por FPS retirado: `tests/map-load.test.js`.
- [x] Precarga: texturas que aún bajan, banderín, rocas de Galaxia y efectos que nacen ocultos.
- [x] Volver, atrás, fallo, falta de motor y tope de tiempo: `tests/map-load.test.js`.
- [x] Vista: `tests/map-loading-view.test.js`.
- [x] La Mansión vista en local por la persona («en local va bien»).
- [x] Propagado a todas las tarjetas: `tests/map-load.test.js`.
- [ ] Los demás mapas, los circuitos y la ruleta vistos en el juego, en móvil y en escritorio.

# Evidence
- 2026-12-28: suite completa, 2807 pasan y 0 fallan. Trazabilidad: todo lo nuevo sale de «aplica las pantallas de carga a todos los mapas».
- No ejecutado, por decisión de la persona: build y prueba en navegador. Seguridad: no aplica (sin entradas, permisos ni claves).

# Next
La persona lo prueba en el juego. Vigilar los FPS en móviles modestos: en Bajo la bola lleva ahora todos sus efectos.

# Related
[[efectos-bola-desaparecen]] [[carga-partida-progreso]] [[mapa-mansion-encantada]]
