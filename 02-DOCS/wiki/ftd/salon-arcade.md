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
- [x] T1 Tema unificado y muros con curva y ciclo de color — tests en verde; visto en el juego
- [x] T2 Rebotes, aceleradores y bloque móvil — tests en verde; rebotes vistos en el laboratorio
- [ ] T3 Efectos, ambiente y música — código y 17 tests hechos; falta que el usuario lo escuche
- [x] T4 Trazado del mapa — tests propios en verde; los rivales lo terminan
- [x] T5 Ciudad arcade en Blender — 95.077 triángulos, 3,74 MB; `comprobar.py` «todo bien»
- [ ] T6 Dificultad — media y 4 golpes cumplidos; la ruta de los bumpers no compensa
- [ ] T7 Cierre — build y copia del servidor hechos; faltan un test, `rsc risk` y el revisor

## Evidence
Estado final, 2026-12-26:
- `pnpm test`: 2622 tests, 2621 bien, 1 mal (`getCoursePreview`: falta la miniatura del hoyo 27).
- `vite build`: correcto. Tests de copia del servidor y sello de versión en verde.
- Dificultad, puente sin bordes (2000 partidas simuladas): media 6,15; sin embocar 3,1 %; 0,63 caídas por partida.
  Casi perfecto: media 3,99. Flojo: 7,34 y 12,8 % sin embocar. El 99,5 % va por el puente.
- Rivales automáticos: 60 de 60 embocan, siempre por el puente.
- Rendimiento en este PC (informe del agente): unos 144 FPS, el tope; 74 llamadas de dibujo.
- Capturas del juego: `02-DOCS/attachments/salon-arcade/juego-*.webp`.
- `cyber2078`: mismas huellas antes y después (tema, muros, esquina y hoyo).

## Falta
1. Miniatura: `public/courses/course-27.webp` y su línea en `src/game/render/coursePreviewStatic.js`. Pone en verde el
   único test en rojo.
2. En `PREVIEW_SCENERY` de `src/game/render/courseModelRules.js`, ocultar la ciudad en la tarjeta de Mapas:
   `'Salón Arcade': Object.freeze(['ciudad', 'railes', 'vidrio', 'garra', 'coche', 'water_fall', 'nofog_'])`.
3. Poste de esquina suelto en el borde suroeste del green (3.96, 11.2).
4. Ruta de los bumpers: forzándola, media 8,37 y 16,6 % sin embocar. Decidir si se acepta o se cambia la mesa. El
   usuario descartó un acelerador nuevo ahí.
5. Escuchar efectos, ambiente y música (`audio-lab.html`), también en iPhone.
6. Mirar en el juego: caída por los dos lados del puente, arenas, minimapa, calidad baja, movimiento de río, coches y
   garra, y el último retoque de `vestirCiudad`.
7. Medir rendimiento en un móvil real.
8. `rsc risk`, revisor de código y auditoría de seguridad: no ejecutados.
9. Diferencias con las imágenes: suelo y chevrones más violetas, arena marrón, estrellas por delante del sol. El tubo
   recorre el espectro en vez de un color por zona, como pidió el usuario.

## Next
Hacer los puntos 1 a 3 y jugar el mapa: `VITE_BACKEND=local pnpm dev`, abrir `/#hoyo27` y pulsar PRÁCTICA.
