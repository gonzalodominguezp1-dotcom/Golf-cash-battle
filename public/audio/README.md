# Sonidos del juego

Esta carpeta contiene los archivos de audio externos que el juego carga con `src/game/audio.js`.
Todo es opcional: si un archivo no existe, el juego usa la síntesis actual en el navegador, sin errores.

## Dónde va cada archivo

### Música (`music/`)

| Ruta | Uso | Formato y tamaño |
|---|---|---|
| `music/lobby.mp3` | Menús, lobby, ranking, tienda | Bucle de 60-90 s, menos de 1 MB |
| `music/game.mp3` | Dentro de la partida | Bucle de 60-90 s, menos de 1 MB |
| `music/<id>.mp3` | Un mapa concreto (canon, runas, estanque, santuario, selva, roble, volcan) | Lo genera `scripts/make-music-loop.mjs`, alrededor de 1 MB; sus segundos van en `RECORDED` (`src/game/audio.js`) |

### Ambiente (`ambient/`)

Bucles de 20-30 s, entre 40 y 150 KB cada uno, en formato `.ogg`:

- `ambient/stadium.ogg`
- `ambient/casino.ogg`
- `ambient/birds.ogg`
- `ambient/waves.ogg`
- `ambient/wind.ogg`
- `ambient/crickets.ogg`

### Efectos (`sfx/`)

- `sfx/crowd-cheer.ogg`: aplauso y vítores de público, 2-4 s.

## Sonido propio de un tema

Un tema de `src/game/themes.js` puede llevar, además de `sound` (ambiente):

- `sfxSet`: conjunto que sustituye efectos globales. Hoy solo existe `'arcade'`. Lo que el conjunto no tenga suena con el global.
- `music`: pista del hoyo. Las de `COMPOSED` (`src/game/audio.js`) se componen por código; otro nombre busca `music/<nombre>.mp3`. Sin `music`, suena `game`.

Todo se escucha en `/audio-lab.html`.

## Si falta un archivo

No pasa nada. Si un archivo no está, el juego sigue sonando con la síntesis actual, sin error en consola ni fallo visible.
Puedes añadir los archivos uno a uno; cada uno empieza a sonar en cuanto está en su sitio.

## Licencias y créditos

Cada archivo que añadas debe tener su origen y licencia anotados en `public/audio/CREDITS.md`
(archivo, origen, URL, licencia y fecha). No subas audio sin una licencia que permita su uso en el juego.

## Carpetas

Las carpetas `music/`, `ambient/` y `sfx/` tienen un `.gitkeep` para que existan en el repositorio aunque estén vacías.
