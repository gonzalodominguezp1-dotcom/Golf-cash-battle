# Créditos de audio

Anota aquí el origen y la licencia de cada archivo de `public/audio/`.

Todos los efectos vienen de packs de Kenney (https://kenney.nl), licencia **CC0** (dominio público; el crédito es opcional).

## Efectos del juego (`sfx/<efecto>.ogg`)

Archivo de origen exacto de cada efecto: `sfx/SOURCES.txt`.

| efecto | origen |
|---|---|
| putt, cup, wall, sand, lip, lava, bumper | Impact Sounds (y Sci-Fi Sounds para lava) |
| portal, fall, rivalCup | Digital Audio (boost: síntesis, como antes) |
| coins | Casino Audio |
| tick, full | Interface Sounds (tap de menús: síntesis, como antes) |

## Alternativas para comparar (`sfx/candidates/<efecto>/{a,b,c}.ogg`)

Las alternativas de cup, wall, bumper, lip, sand y lava. Sirven solo para escuchar en el laboratorio y elegir; el juego usa `sfx/<efecto>.ogg`.

Licencia de todo: CC0 (https://kenney.nl).

## Tema neón: efectos, ambiente y música de recreativa (sin archivos)

Síntesis y composición propias, hechas por código para este proyecto. Sin samples, descargas ni licencia externa.

| qué | dónde está |
|---|---|
| Efectos `arcade` (putt, wall, bumper, boost, cup, fall, portal, tick) | `src/game/audio/arcadeSfx.js` |
| Ambiente `arcade` | `synthAmbient` en `src/game/audio.js` |
| Música `arcade` (synthwave original, la menor, 105 bpm, 48 compases) | `src/game/audio/arcadeScore.js` y `arcadeMusic.js` |

## Cánticos de la grada (`ambient/chants/01..12.ogg`)

Grabaciones propias (carpeta "Cánticos mapa estadio"), convertidas a Ogg Vorbis mono y normalizadas en volumen. Sin licencia externa: son del autor del proyecto.
