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

## Música de los mapas: prompts Lyria para sustituir una pista

Desde 2026-12-31 siete mapas llevan una pista grabada: canon, runas, estanque, santuario, selva, roble y volcan. Los otros
cinco siguen por código (`src/game/audio/pieces/`). Estos prompts sirven para cambiar alguna. Cada uno se pega entero y va en inglés, que es como mejor responde el modelo.

- **Modelo:** Lyria 3 Pro, el de pistas largas. El modelo Clip solo da 30 segundos.
- **Entrega:** añadir la canción a `SONGS` en `scripts/make-music-loop.mjs` (primer golpe y punto de vuelta) y ejecutarlo:
  recorta, iguala el volumen y escribe `public/audio/music/<id>.mp3`. Después, poner sus segundos en `RECORDED`
  (`src/game/audio.js`) y quitar el id de las pistas por código.
- **Bucle:** no hace falta que la canción sea un bucle perfecto; el script pone la cola del final debajo del principio.
- **Voces:** los prompts con coro piden vocales sin letra. Por eso dicen «wordless» y no «no vocals».

### canon · El Gran Cañón
```
Create an 80-second instrumental. Original spaghetti-western desert theme, 108 BPM, D minor, galloping rhythm.
Lead: a lonely human whistle with natural vibrato, answered by a twangy baritone electric guitar with spring reverb and tremolo.
Support: strummed nylon guitar, muted banjo, upright bass, dry hand claps, woodblock hooves, one distant church bell.
Mood: golden late afternoon, wide open canyon, patient duel tension with a smile.
[00:00] whistle over sparse guitar. [00:18] gallop enters, main theme. [00:40] electric guitar takes a contrasting theme with distant wordless choir. [01:00] whistle and guitar together. [01:14] thins out to the opening texture so it loops.
Dry, uncluttered mix with room for sound effects. No lyrics.
```

### mansion · La Mansión Encantada
```
Create a 75-second instrumental. Original mischievous haunted-house waltz in 3/4, 150 BPM, C minor.
Lead: harpsichord with playful chromatic turns, doubled by celesta. Support: pizzicato strings, bouncing double bass, small pipe organ, xylophone bone rattles, bassoon.
Mood: spooky but funny, moonlit graveyard, creaking doors, sneaky footsteps, never horror.
[00:00] tiptoe pizzicato and celesta. [00:14] harpsichord theme. [00:36] pipe organ takes a grander contrasting theme. [00:56] theme returns with everyone, comic pauses. [01:10] tiptoes back to the opening so it loops.
Tight, dry chamber mix. No vocals.
```

### volcan · Dentro del Volcán
```
Create an 80-second instrumental. Original dark adventure march inside a volcano, 92 BPM, C minor with Phrygian colour.
Lead: low brass (trombones, tuba, French horns). Support: taiko and bass drums, struck anvil, low string ostinato, deep wordless male choir at the climax.
Mood: heat, danger, forward motion, heroic rather than frightening.
[00:00] drums and low strings. [00:16] brass theme. [00:40] quieter lava-tube section, strings and distant metal. [00:56] full theme with choir. [01:12] falls back to drums so it loops.
Powerful but controlled, no sudden volume jumps. No lyrics.
```

### selva · El Templo de la Selva
```
Create an 80-second instrumental. Original jungle exploration theme, 112 BPM, G Dorian moving to major.
Lead: wooden flutes and marimba, then a warm French horn. Support: congas, log drums, shakers, kalimba, plucked bass, light strings.
Mood: bright midday, curiosity, discovering a sandstone temple by a lagoon.
[00:00] hand percussion and kalimba. [00:14] flute and marimba theme. [00:36] horn opens a broad heroic theme over strings. [00:58] flute theme returns with counter-melody. [01:12] back to percussion so it loops.
Organic, airy mix, percussion not too loud. No vocals.
```

### santuario · El Santuario Celestial
```
Create a 90-second instrumental. Original solemn celestial theme, 66 BPM, D major with modal touches, one long crescendo.
Lead: solo cello, later violins an octave higher. Support: harp arpeggios, warm string pad, wordless mixed choir, soft timpani.
Mood: golden sunrise over a sea of clouds, serene, noble, hopeful.
[00:00] harp and distant choir. [00:18] cello theme. [00:42] violins take the theme, choir grows. [01:04] radiant peak. [01:18] recedes to harp so it loops.
Spacious cathedral reverb, smooth dynamics. No lyrics.
```

### orbital · La Estación Orbital
```
Create a 90-second instrumental. Original weightless space ambient theme, 72 BPM, A minor to C major.
Lead: expressive vintage analog synth with slow vibrato. Support: soft pipe organ, ticking clock pulse, delayed synth arpeggio, deep sub bass, airy pads.
Mood: calm awe, Earth turning below, hard sunlight, silence.
[00:00] ticking pulse and pad. [00:20] synth lead. [00:46] organ crescendo. [01:06] lead returns, higher. [01:20] fades to the pulse so it loops.
Wide, clean, gentle highs. No vocals, no heavy drums.
```

### glaciar · El Glaciar
```
Create a 75-second instrumental. Original crystalline winter theme, 76 BPM, E minor to G major.
Lead: celesta with music-box clarity. Support: glockenspiel, harp, muted strings, soft wordless children's choir, sparse sleigh bells.
Mood: cold clear morning, snow light, delicate wonder.
[00:00] celesta alone. [00:14] theme with harp. [00:36] strings and choir open a warmer second theme. [00:56] celesta theme returns. [01:08] dissolves so it loops.
Delicate, no piercing highs. No lyrics.
```

### roble · El Viejo Roble
```
Create a 75-second instrumental. Original cheerful countryside folk tune, 116 BPM, D major, lilting dance feel.
Lead: tin whistle, then fiddle. Support: fingerpicked acoustic guitar, mandolin, accordion drone, light bodhran, upright bass.
Mood: sunny meadow, old oak, picnic, friendly and unhurried.
[00:00] guitar intro. [00:10] whistle tune. [00:32] fiddle answers with a second tune. [00:52] both together. [01:08] guitar alone so it loops.
Warm, intimate acoustic recording. No vocals.
```

### nubes · Islas en las Nubes
```
Create a 75-second instrumental. Original airy waltz in 3/4, 138 BPM, F major.
Lead: felt piano, then accordion. Support: pizzicato and light legato strings, double bass, glockenspiel touches, clarinet counter-melody.
Mood: floating islands, breeze, nostalgic smile, gentle flight.
[00:00] piano alone. [00:12] waltz theme. [00:34] accordion and strings swirl in a brighter second theme. [00:54] theme returns full. [01:08] piano alone so it loops.
Light and dancing, soft dynamics. No vocals.
```

### galaxia · La Galaxia Arcoíris
```
Create an 80-second instrumental. Original cosmic disco-funk, 112 BPM, E Dorian.
Lead: bright retro analog synth hook. Support: slap-tinged electric bass, clean wah rhythm guitar, clavinet, tight drums with claps, sparkling arpeggios, string-machine pads.
Mood: rainbow road through deep space, colourful, confident, fun.
[00:00] bass and drums groove. [00:16] synth hook. [00:36] spacey breakdown with pads and arpeggio. [00:52] hook returns with harmony. [01:12] groove only so it loops.
Punchy, clear mids for sound effects. No vocals.
```

### runas · El Umbral Rúnico
```
Create an 85-second instrumental. Original mysterious lullaby in 3/4, 84 BPM, B minor.
Lead: a soft wordless female hum, close and fragile. Support: low strings, solo viola, distant frame drum, hammered dulcimer, bowed metal shimmer.
Mood: ruined stones in a night forest, cold moon, glowing runes, ancient but not hostile.
[00:00] low strings and drum. [00:14] hummed lullaby. [00:38] viola and dulcimer darker second theme. [01:00] hum returns over full strings. [01:16] fades to drum so it loops.
Intimate, dark, soft highs. No lyrics.
```

### estanque · El Estanque de las Luciérnagas
```
Create an 85-second instrumental. Original tranquil Japanese garden night piece, 69 BPM, D pentatonic with gentle major-seventh harmony.
Lead: koto, then shakuhachi with breathy bends. Support: soft felt piano, light strings, small bells, very sparse low drum.
Mood: summer night, paper lanterns, koi pond, fireflies, stillness.
[00:00] koto and bells. [00:16] koto theme with piano. [00:40] shakuhachi sings a second theme. [01:02] both together. [01:16] single koto notes so it loops.
Lots of silence and space, natural reverb. No vocals.
```

### Negative prompt para todos
```
lyrics, spoken words, quotations of existing film themes, abrupt ending, long silences, harsh highs, heavy distortion, sudden volume jumps
```

## Estado de las fases 2 y 3
Pendientes: necesitan oír los sonidos reales (no se pueden valorar a ciegas) y los samples siguen
sin poder descargarse desde el entorno.
