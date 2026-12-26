---
type: ftd
title: Salón Arcade — tema neón unificado y mapa nuevo
description: Unifica neon y neonPink en un tema de máquina recreativa, con piezas, sonido y música propios, y un mapa con ciudad arcade de Blender.
tags: [ftd, mapas, temas, audio]
timestamp: 2026-12-26T00:00:00Z
author: Chakets
branch: la-chaqueta-bionica-neon
status: in-progress
---
# Salón Arcade

Referencias del usuario: `02-DOCS/attachments/salon-arcade/`. 1 isométrica, 2 planta (manda en el trazado), 3 alzado
(alturas), 4 salida, 5 entorno (manda en el estilo), 6 hoja de piezas, 7 salida con entorno, 8 planta del entorno, 9 pinball.

## Intent
Un solo tema neón con aspecto de recreativa retro, y un mapa que lo estrena: un pinball flotando sobre una ciudad arcade.

## Scope
Dentro:
- `neon` absorbe a `neonPink`, que desaparece. Ningún hoyo usaba ninguno de los dos.
- Muros de metal oscuro con tubo de neón encima, también en curva, con ciclo de color continuo.
- Rebotes, aceleradores, bloque móvil, borde del hoyo y motas de recreativa.
- Efectos, ambiente y música propios del tema.
- Mapa «Salón Arcade» con escenario de Blender. Objetivo: 4 golpes perfecto, 6 de media, 10 de máximo.

Fuera:
- `cyber2078` y su hoyo: se ven y suenan igual que hoy.
- Mesas online (`mapsOnly`), migraciones y despliegue.
- Flippers que golpeen: son muros fijos con forma de flipper.

## Decisiones
- **Ciclo de color:** una vuelta lenta del espectro (unos 12 s), desfasada a lo largo del muro. Sin parpadeos bruscos.
- **Curvas:** el muro es una sola pieza barrida por toda la cadena de tramos, sin postes en los empalmes suaves.
- **Contrato del tema:** `THEMES.neon` lleva `sound: 'arcade'`, `sfxSet: 'arcade'`, `music: 'arcade'`;
  `THEME_DECOR.neon` lleva `walls.kind`, `obstacles.kind`, `boost.kind` y `cupRim.kind` = `'arcade'`.
- **Música:** compuesta por código (WebAudio). Sin descargas ni licencias.
- **Puente (usuario, 2026-12-26):** sin bordes, para que el atajo tenga riesgo: la bola puede caer a los dos lados. Solo
  líneas de luz ámbar a ras de suelo. Sin acelerador nuevo en la zona de bumpers.

## Checklist
- [ ] T1 Tema unificado y muros con curva y ciclo de color — tests de muros y temas en verde; captura
- [ ] T2 Rebotes, aceleradores y bloque móvil — tests de obstáculos y aceleradores en verde; captura
- [ ] T3 Efectos, ambiente y música — tests de audio en verde; el usuario lo escucha
- [ ] T4 Trazado del mapa — tests propios; los rivales lo terminan
- [ ] T5 Ciudad arcade en Blender — hasta 150.000 triángulos y 5 MB; capturas frente a las referencias
- [ ] T6 Dificultad — `difficulty-lab`: media cercana a 6 y 4 golpes posible
- [ ] T7 `rsc risk`, revisor, `pnpm test`, `pnpm build` y copia del servidor al día

## Evidence

## Next
T1, T2 y T3 en paralelo, con archivos separados. Después T4 y T5.
