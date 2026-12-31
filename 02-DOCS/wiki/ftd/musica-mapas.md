---
type: ftd
title: Música de los mapas
description: Música propia para los doce mapas que no tenían y grada más alta en El Gran Estadio.
tags: [ftd, audio, mapas]
timestamp: 2026-12-29T00:00:00Z
author: Chakets
branch: la-chaqueta-bionica-musica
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
- **Grabadas (usuario, 2026-12-31):** siete mapas pasan a pistas generadas con Gemini, porque por código sonaban sintéticos.
  Siguen por código Galaxia, Orbital, Glaciar, Mansión y Nubes. Nubes se rediseñó sin instrumentos de arco: piano, arpa,
  vibráfono, celesta, pizzicato y acordeón.
- **Bucle:** la cola del final suena debajo del principio, que vuelve a entrar a compás (`scripts/make-music-loop.mjs`).
- **Obra propia:** las películas son referencia de carácter e instrumentos; ninguna melodía se cita.
- **Memoria:** solo se guarda la pista que suena; antes se acumulaban durante la partida.
- **Carrera:** sin música nueva; `themeOf` ya le da otro tema (`goldenHour`), que no tiene pista.
- **Grada:** ganancia propia ×3 en los cánticos (`CHANTS`), sin tocar el ambiente de los demás mapas.

## Checklist
- [x] T1 Motor común — el Kraken sale idéntico (misma huella en las dos capas) y `vite build` pasa
- [x] T2 Grada más alta — ganancia propia y tests en verde; falta oírla
- [x] T3 Tanda 1: canon, mansion, volcan, selva, santuario, orbital — `tests/map-music.test.js`
- [x] T4 Tanda 2: glaciar, roble, nubes, galaxia, runas, estanque — `tests/map-music.test.js`
- [x] T5 Conectar en `themes.js` — test de enlace en verde
- [x] T6 Prompts de Lyria en `02-DOCS/audio/plan-sonido.md`
- [x] T7 Cierre — tests, build, `rsc risk` (nivel 1) y revisor
- [x] T8 Siete pistas grabadas en su mapa — bucle medido sobre el mp3 final y tests en verde
- [x] T9 Nubes rediseñada por código — -17,1 dB, 464 ms de cálculo, punto alto en el regreso y su test en verde
- [ ] T10 Escucha del usuario en el juego: grada, bucles y volumen

## Evidence
2026-12-29. Todas entre -17,1 y -17,7 dB, sin saturar. «Cálculo» es en este PC; en un móvil no está medido.

| Pista | Duración | Tonalidad y compás | Cálculo |
|---|---|---|---|
| mansion | 72,0 s | re menor, 3/4 | 376 ms |
| orbital | 80,0 s | mi mayor lidio, 4/4 | 480 ms |
| glaciar | 88,4 s | mi mayor lidio, 4/4 | 610 ms |
| nubes | 80,0 s | re mayor, 3/4 | 445 ms |
| galaxia | 85,7 s | fa mixolidio, 4/4 | 449 ms |

Grabadas (2026-12-31), mp3 de 112 kbps a -18 LUFS; las originales venían a unos -11 y pesaban el doble:

| Pista | Original | Bucle | Peso |
|---|---|---|---|
| canon | Where the Canyon Breathes | 77,89 s | 1073 KB |
| runas | Lullaby for the Stone | 83,98 s | 1156 KB |
| estanque | Summer Night at the Koi Pond | 79,00 s | 1088 KB |
| santuario | Cathedral of First Light | 80,15 s | 1104 KB |
| selva | Lagoon of the Ancients | 69,06 s | 952 KB |
| roble | Gold in the Orchard | 76,74 s | 1057 KB |
| volcan | Across the Molten Ridge | 77,31 s | 1065 KB |

Costura: el salto entre muestras queda muy por debajo del normal de cada pista. Estanque hace un respiro de 1 s casi en silencio.

- 2026-12-31, sobre `main` (92dd3fd2) con las doce pistas: 2990 tests, 2990 bien; `vite build` correcto; `rsc risk` nivel 1 y
  revisor sin fallos de funcionamiento. No se ha abierto el juego.
- Grada: los cánticos quedaban a unos -37 dB y la música a -26 dB con los volúmenes de fábrica; con ×3 suben 9,5 dB.
- Timbres que más ganarían con una grabación, según cada autor (nadie lo ha juzgado de oído): silbido (canon), tarareo
  (runas), flauta japonesa (estanque), voz solista (santuario), órgano (mansion, orbital), violín (roble).
- Revisor (contexto limpio): si el Worker fallaba, la pista se quedaba muda para siempre; corregido y con prueba. Quitado
  un caso especial de la carrera que no hacía falta. Asumido: cambiar de mapa muy deprisa calcula una pista que ya no se
  usa (menos de 1 s en este PC).
- Para oír una sin abrir el juego: `node scripts/music-lab.mjs <id>`.

## Next
Escuchar las doce dentro del juego, también en un móvil.
