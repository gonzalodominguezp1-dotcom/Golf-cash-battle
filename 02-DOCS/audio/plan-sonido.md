# Plan de sonido en 3 fases

Estado de partida: todo el audio se sintetiza en el navegador (`src/game/audio.js`), sin archivos.
Las pistas externas se cargan con fallback: si el archivo no existe, sigue sonando la síntesis actual.

## Fase 1 · Lo que más se nota (ambiente y hinchada)
Sustituir por samples reales en bucle (ogg/m4a, 20-30 s, 40-150 KB):
- Grada de estadio (murmullo constante) + `crowdCheer` (aplauso/ovación al embocar).
- Casino (sala con murmullo y fichas), olas, pájaros, grillos, viento.
- Música: canción del lobby/pantallas y canción de partida (ver prompts abajo).
Cómo: `setAmbient(kind)` carga `/audio/ambient/<kind>.ogg` y, si falla, usa la síntesis de hoy.
Fuentes gratuitas donde buscar: Kenney.nl (CC0), OpenGameArt (filtrar CC0), Freesound (filtrar CC0).
Aceptación: A/B por hoyo (síntesis vs sample) con 3 personas; se queda el que gane.

## Fase 2 · Retocar, sustituir o quitar
Revisar uno a uno los efectos de `DEFS` y `SKIN_SETS`:
- Sustituir probablemente: `putt`, `cup`, `wall`, `sand` (impactos reales suenan mejor).
- Mantener sintéticos: `tick`, `tap`, `full`, `coins`, jingles y sonidos de skins.
- Candidatos a quitar: `rivalHit` (ruido en mesas con muchos jugadores), `lip` si no aporta.
- Retocar: normalizar volúmenes entre efectos; ducking del ambiente al sonar la hinchada.

## Fase 3 · Análisis general con todo mezclado
- Medir niveles (LUFS aproximado) de música, efectos y ambiente y fijar la mezcla por defecto.
- Probar en móvil con altavoz y con auriculares; en Safari/iPhone (interruptor de silencio).
- Revisar peso total cargado (objetivo < 1,5 MB de audio) y tiempo hasta primer sonido.
- Ajustar valores por defecto de los deslizadores (música 70, efectos 100, ambiente 60).
- Decidir qué se queda sintetizado y borrar el código muerto de `audio.js`.

## Prompts para generar música (Suno / Udio / similar)

### 1. Lobby y pantallas (menús, ranking, tienda)
> Instrumental upbeat chiptune-meets-lounge track, 105 BPM, major key, instrumental only, no vocals, no spoken words.
> Playful and catchy hook of 4 bars that repeats, warm marimba and pizzicato lead, soft synth pad, light finger snaps and brushed drums,
> a subtle bright "arcade casino" sparkle. Friendly, rewarding, relaxed mini-golf vibe. Clean loop: starts and ends on the tonic so it
> repeats seamlessly. 60-90 seconds, mellow dynamics so it works under menus without tiring the listener.

### 2. Dentro de la partida
> Instrumental light-hearted driving track, 118 BPM, major key, no vocals, no lyrics. Tight playful groove: plucked guitar and ukulele
> riff, bouncy bass, crisp percussion, hand claps, a small catchy melodic motif every 4 bars. Focused but fun, a little tension
> like a putt for the win, never aggressive. Sparse mix with space in the mid frequencies so sound effects stay clear.
> Seamless loop, 60-90 seconds, ends on the tonic.

Entrega: exportar mp3 a `public/audio/music/lobby.mp3` y `public/audio/music/game.mp3`.

## Estado

- Ajustes de música y efectos: hechos.
- Carga de archivos con fallback: hecha (en revisión).
- Descarga de samples: pendiente, porque la red del entorno bloquea kenney.nl y opengameart.org.
- Fases 2 y 3: pendientes de tener los samples.

## Música «casino» de alta energía (fase de pruebas, sin dinero real)

Decisión de producto: mientras no haya dinero real, la música del lobby y de la partida va en
estilo casino con escalada y premio, para probar cuánto engancha.

**Antes de activar el dinero real hay que retirarla o suavizarla.** Checklist:
- Sustituir `public/audio/music/lobby.mp3` y `game.mp3` por pistas neutras (o borrarlas: el juego no falla sin ellas).
- Revisar que ningún efecto de premio (`coins`, jingles) se dispare por casi-victorias.
- Dejar el deslizador de Música visible en Ajustes y la opción de silenciar a un toque.

### Prompt Lyria · lobby y pantallas
```
Genre: glamorous Las Vegas casino-floor swing meets modern electro-swing. Instrumental only, no vocals, no choir.
Tempo: 118 BPM, major key, bouncy swung groove with a strong backbeat.
Instrumentation: punchy brass stabs and fanfares, slap upright bass, bright vibraphone and glockenspiel runs, rolling snare, hand claps, jazzy piano comping, slot-machine-style chimes and rising bell arpeggios as sparkle.
Mood: euphoric, flashy, jackpot-night energy, big-win celebration, irresistible and feel-good.
Structure: 4-bar fanfare intro, then a catchy 8-bar brass hook; every 8 bars a 2-bar rising arpeggio build with snare roll that releases into the hook with a cymbal hit and bell shower. Resolves on the tonic so it loops seamlessly.
Length: about 80 seconds. Mix: bright and loud but clean, space in the mid frequencies for interface sounds.
```

### Prompt Lyria · dentro de la partida
```
Genre: high-energy big-band swing fused with electronic casino arcade music. Instrumental only, no vocals.
Tempo: 128 BPM, major key, driving swung rhythm, constant forward momentum.
Instrumentation: tight horn riffs with call-and-response, walking bass, snare rolls, hand claps, bright piano stabs, glockenspiel and bell accents on the downbeats, ascending synth arpeggios, short slot-machine win-chime flourishes.
Mood: thrilling anticipation and rewarding release, "one more spin" excitement, competitive, sparkling, winning feeling.
Structure: 4-bar groove intro, 8-bar hook, 4-bar tension build (rising pitch, snare roll, accelerating hi-hats) that pays off into a triumphant return of the hook with bell shower. Loops seamlessly on the tonic.
Length: about 90 seconds. Mix: punchy, clear mids so impacts and crowd cheers cut through.
```

### Negative prompt
```
vocals, lyrics, choir, dark or ominous tones, sirens, long silences, abrupt ending, off-key notes
```

## Estado de las fases 2 y 3
Pendientes: necesitan oír los sonidos reales (no se pueden valorar a ciegas) y los samples siguen
sin poder descargarse desde el entorno.
