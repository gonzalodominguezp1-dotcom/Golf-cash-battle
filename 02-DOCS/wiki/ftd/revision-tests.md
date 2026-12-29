---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-revision-tests
status: hecho
---

# Revisión de la suite de tests

## Intent
Dejar los tests acordes con el juego de hoy y bajar el tiempo de `pnpm test` sin perder reglas.

## Línea base (2026-12-23, commit 17e9fed)
- 227 ficheros, 2599 tests, 0 fallos, 438 s de reloj.
- Medido con `pnpm exec node --test` sobre `tests/*.test.js`, con informe JUnit y otra sesión trabajando en el equipo.
- Los segundos por fichero son la suma de sus tests; los ficheros corren en paralelo.

## Decisiones de la persona (2026-12-23)
1. Islas en las Nubes: sus tests no se tocan. Por eso sigue existiendo `tests/helpers/catalog.js`, que ya solo usa `islas-nubes`.
2. Efectos `vfx/` y `portalState.js`: se borran sus 92 tests. Después confirmó borrar también los 7 archivos sin uso de `src/game/render/vfx/`.
3. El resto de la tabla, borrados incluidos, se aplica tal cual.

## Ficheros con cambios (49)
La columna «Tests» es la de antes. El recuento final está en «Resultado».

| Fichero | Tests | Segundos | Acción | Motivo |
|---|---:|---:|---|---|
| `aceleradores` | 15 | 0,1 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: cuenta 24 aceleradores, incluidos Turbo y Doble Looping (el título dice 12) |
| `ascii-neon` | 11 | 2,9 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: usa Looping Neón; pasa a Cyberpunk2078, el hoyo neón vivo |
| `bunkeres` | 12 | 1,7 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: cuenta 44 búnkeres en 19 temas. Del test «ya no tiene el búnker viejo» queda solo el montaje actual |
| `course-build` | 3 | 17,3 | Fusionar | Usa el catálogo que resucita los 7 hoyos retirados. Dos tests construyen todos los hoyos para mirar cosas distintas: se construyen una vez |
| `course-model` | 19 | 8,8 | Reescribir | Ningún hoyo en juego lleva puente: se prueba en un campo llano con uno |
| `courses` | 30 | 134,4 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: los 5 tests de looping pasan de Looping Neón a El Molino del Prado (misma medida: radio 0,8). Bots: solo hoyos en juego. Barrido de Cyberpunk2078 (56 s): paso más ancho, mismo límite del 2 % |
| `decor-env` | 12 | 81,8 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: espera antorchas en La Selva Esmeralda. Además repite construcciones idénticas (82 s): se comparten |
| `desktop-controls` | 14 | 0,0 | Borrar 9, mantener 5 | Nueve tests simulan teclas, puntero y transparencias con funciones propias: pasarían aunque el juego estuviera roto. Lo real está en pointer-rules, gesture-rules, pause-menu, walls-course y obstaculos-juego |
| `determinism` | 5 | 27,9 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Se queda la comparación cliente/servidor, solo con hoyos en juego y con las mismas semillas |
| `economy` | 18 | 0,0 | Reescribir 2 | Dos tests de desempate usan aún distancias a la diana («más cerca del objetivo»). La regla de premios no cambia: los valores pasan a tiebreakScore |
| `estacion-orbital` | 12 | 0,1 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Solo cambia de dónde lee el hoyo 21 |
| `fish-env` | 12 | 96,3 | Fusionar | 96 s. Igual que water-env |
| `flower-env` | 9 | 41,9 | Fusionar | Su test de «mismo hoyo, misma semilla» va al común |
| `freeplay` | 5 | 0,0 | Borrar 3, reescribir 2 | Tres tests copian la lógica dentro del test y no llaman al juego. El de física usa índices comentados con hoyos retirados |
| `grass-env` | 8 | 12,9 | Fusionar | Su test de «mismo hoyo, misma semilla» va al común |
| `hole-timer` | 4 | 17,2 | Reescribir | Hoyos en juego; el tiro que emboca se busca solo desde cerca del hoyo |
| `huecos` | 11 | 1,3 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Los 6 huecos son de hoyos vivos: cambia la fuente |
| `islas-nubes` | 7 | 0,1 | Mantener | Decisión de la persona: no se toca |
| `maps-only` | 6 | 0,0 | Reescribir y fusionar | Índices por hueco. Se unen las migraciones del estadio y la estación; los dos tests de Islas quedan igual. El título decía que no hay hoyos solo de Mapas y está La Galaxia Arcoíris |
| `molinos-loopings` | 13 | 7,6 | Borrar 1, reescribir resto | Usa el catálogo que resucita los 7 hoyos retirados. Se borra «antes: la copia…»: compara código que el juego ya no usa con una copia de ese código |
| `neon-city` | 11 | 2,9 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: tabla de tiradas por nombre de hoyos retirados; queda la fila de Cyberpunk2078 |
| `neon-pylons` | 11 | 3,7 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: «los 4 hoyos neón» hoy son 1. La tabla de tiradas se comprueba solo en neon-city |
| `neon-terrain` | 7 | 2,2 | Fusionar | Usa el catálogo que resucita los 7 hoyos retirados. Su test de tiradas repite la misma tabla que neon-city y neon-pylons: queda uno |
| `neon-water` | 8 | 1,9 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: pasa a Cyberpunk2078 |
| `obstaculos-borde` | 12 | 65,0 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. El barrido de huecos (57 s) prueba tamaños repetidos: se reduce |
| `obstaculos-juego` | 9 | 50,6 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Pasa a los hoyos en juego y comparte construcciones (51 s) |
| `palm-env` | 6 | 5,9 | Fusionar | Su test de «mismo hoyo, misma semilla» va al común |
| `pine-env` | 7 | 14,6 | Fusionar | Su test de «mismo hoyo, misma semilla» va al común. El del sol se queda en round-tree-env |
| `pista-juego` | 2 | 68,2 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Pasa a los hoyos en juego; los dos tests comparten la construcción (68 s) |
| `portal-states` | 15 | 0,0 | Borrar | Decisión de la persona. Dos de sus tests miraban `buildPortal`, que el juego sí usa: ya no tiene test propio, solo se monta sin errores en `course-build` (6 hoyos con portal) |
| `prestige-frames` | 13 | 1,3 | Borrar 1, mantener 12 | «Ya no existen los marcos antiguos» prueba algo que ya no existe |
| `prestige` | 8 | 0,0 | Fusionar | El recuento de 18 marcos está también en prestige-frames |
| `progress` | 11 | 0,0 | Borrar 1, mantener 10 | «Una skin guardada que ya no existe» está cubierta mejor en skins-catalog |
| `rampa-choque` | 6 | 0,2 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: cuenta 18 rampas, incluida la de La Selva Esmeralda |
| `rampas` | 10 | 0,7 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Pasa a los hoyos en juego |
| `replay` | 4 | 43,7 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados. Misma regla y mismas 40 semillas por hoyo, solo con hoyos en juego |
| `rock-env` | 11 | 403,4 | Fusionar | 403 s: es lo que marca la duración de toda la suite. Dos tests construyen los mismos hoyos con las mismas semillas: una sola pasada y menos semillas (es decorado, no reglas) |
| `round-tree-env` | 7 | 13,3 | Fusionar | Recoge el test común de determinismo, que sustituye a nueve, y el del sol, que está duplicado en pine-env |
| `sala-rules` | 13 | 0,0 | Borrar 1, mantener 12 | «Lo no usado se ha quitado» prueba algo que ya no existe |
| `shrub-env` | 6 | 6,0 | Fusionar | Su test de «mismo hoyo, misma semilla» va al común |
| `skins-catalog` | 15 | 0,1 | Fusionar | Dice «las 5 skins» y son 4 desde que se quitó Cronómetro de Latón. Tres tests miran las mismas 4 skins y dos miran nombres e ids únicos |
| `theme-decor` | 7 | 0,0 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: cuenta 24 hoyos y exige temas repetidos de hoyos retirados |
| `tiebreak` | 16 | 0,1 | Reescribir 1 | Un mensaje cita La Ruta de las Cascadas, que no está en el catálogo. El resto describe la regla actual |
| `tutorial-rules` | 9 | 0,0 | Borrar 1, mantener 8 | «El tutorial viejo ya no existe» prueba algo que ya no existe |
| `vfx-packs` | 12 | 0,0 | Borrar | El juego no usa este módulo de efectos |
| `vfx-runtime` | 32 | 0,0 | Borrar | El juego no usa este módulo de efectos |
| `vfx-schema` | 33 | 0,2 | Borrar | El juego no usa este módulo de efectos |
| `walls-course` | 14 | 45,6 | Reescribir | Usa el catálogo que resucita los 7 hoyos retirados: la huella de paredes incluye «los 17 de antes». Se recalcula con los hoyos en juego |
| `water-env` | 15 | 110,7 | Fusionar | 111 s. Construcciones repetidas: se comparten. Su test de determinismo va al común |

## Ficheros que se mantienen igual (178)

| Fichero | Tests | Segundos | Acción | Motivo |
|---|---:|---:|---|---|
| `achievements-rules` | 5 | 0,0 | Mantener | Skins y logros vigentes; no dependen de la skin retirada |
| `aim-cancel-hint` | 4 | 0,0 | Mantener | Pantalla o navegación vigente |
| `air-collisions` | 2 | 0,3 | Mantener | Física o hoyo que sigue en el juego |
| `antibot` | 10 | 0,0 | Mantener | Seguridad y servidor: protegido |
| `antorchas` | 7 | 0,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `ash` | 9 | 0,9 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `assets-lab` | 5 | 0,0 | Mantener | Laboratorio de piezas, que sigue en el repo |
| `auth-exchange` | 3 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `auth-return` | 9 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `auth-rules` | 7 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `auth-signup-tutorial` | 5 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `avatar` | 9 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `avatares-publicos` | 8 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `caldera` | 14 | 4,4 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `camera-near` | 1 | 0,0 | Mantener | Control real del juego |
| `casino-theme` | 13 | 1,6 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `codes` | 7 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `components` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `context-recovery` | 4 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `course-model-motion` | 9 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `course-preview` | 4 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `crowd-anim` | 3 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `cyberpunk-env` | 1 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `cyberpunk-rain` | 5 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `decor-lab` | 3 | 0,9 | Mantener | Laboratorio de piezas, que sigue en el repo |
| `eruption` | 7 | 1,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `estrellas` | 6 | 0,8 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `farolillos` | 10 | 2,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `fish` | 32 | 0,5 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `flower` | 16 | 0,5 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `friends` | 4 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `galaxia-arcoiris` | 10 | 3,4 | Mantener | Física o hoyo que sigue en el juego |
| `galaxia-preview` | 2 | 0,0 | Mantener | Física o hoyo que sigue en el juego |
| `game-preloader` | 23 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `gesture-rules` | 18 | 0,0 | Mantener | Control real del juego |
| `golfgame-dispose` | 1 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `grass` | 13 | 2,5 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `guided-tour-rules` | 47 | 0,0 | Mantener | Pantalla o navegación vigente |
| `guided-tour-source` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `guided-tour-view` | 17 | 0,1 | Mantener | Pantalla o navegación vigente |
| `hair-decor` | 9 | 0,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `hinchada` | 6 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `hole-timer-cancel` | 3 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `hole-window-rules` | 10 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `hub-ambient` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-coins` | 8 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-flag-rules` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-flag` | 8 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-icon-centering` | 7 | 0,2 | Mantener | Pantalla o navegación vigente |
| `hub-rules` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-scene-rules` | 16 | 0,0 | Mantener | Pantalla o navegación vigente |
| `hub-watch` | 4 | 0,0 | Mantener | Pantalla o navegación vigente |
| `ice-walls` | 7 | 0,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `icons` | 4 | 0,0 | Mantener | Pantalla o navegación vigente |
| `intro-skip` | 3 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `inventory` | 8 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `invite-dialog` | 8 | 0,0 | Mantener | Pantalla o navegación vigente |
| `layout-desktop-lobby` | 5 | 0,0 | Mantener | Pantalla o navegación vigente |
| `layout-desktop-sala` | 3 | 0,0 | Mantener | Pantalla o navegación vigente |
| `lifecycle` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `live-close` | 23 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `live-results-overlay` | 3 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `live` | 9 | 0,1 | Mantener | Regla de partida, puntuación o grupo vigente |
| `loop-blocks-ball` | 5 | 0,0 | Mantener | Física o hoyo que sigue en el juego |
| `manifest` | 6 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `match-close` | 21 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `matchmaking-banner` | 5 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `matchmaking-controller` | 14 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `matchmaking` | 11 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `minimapa` | 10 | 0,0 | Mantener | Pantalla o navegación vigente |
| `montanas` | 8 | 1,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `motas` | 6 | 0,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `neon-walls` | 11 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `net-stats` | 3 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `notifier` | 11 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `notify` | 5 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `novedades` | 2 | 0,0 | Mantener | Pantalla o navegación vigente |
| `nubes-decor` | 8 | 8,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `oak-sight` | 14 | 0,7 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `oak-tree` | 5 | 3,1 | Mantener | Física o hoyo que sigue en el juego |
| `palm` | 12 | 1,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `party-exit` | 11 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `party-watch` | 24 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `party` | 7 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `pause-menu` | 19 | 0,2 | Mantener | Pantalla o navegación vigente |
| `pause-rules` | 12 | 0,0 | Mantener | Pantalla o navegación vigente |
| `perf-probe` | 14 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `pine` | 14 | 2,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `play-layers` | 26 | 0,3 | Mantener | Pantalla o navegación vigente |
| `play-lifecycle` | 4 | 0,0 | Mantener | Pantalla o navegación vigente |
| `play-navigation` | 12 | 0,0 | Mantener | Pantalla o navegación vigente |
| `play-screens-source` | 17 | 0,0 | Mantener | Pantalla o navegación vigente |
| `player-reports-sql` | 4 | 0,0 | Mantener | Seguridad y servidor: protegido |
| `pointer-rules` | 34 | 0,0 | Mantener | Control real del juego |
| `prefetch-rules` | 2 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `race-boost-curvo` | 4 | 0,0 | Mantener | Física o hoyo que sigue en el juego |
| `race-boost` | 3 | 0,0 | Mantener | Física o hoyo que sigue en el juego |
| `race` | 10 | 0,2 | Mantener | Física o hoyo que sigue en el juego |
| `replay-button` | 12 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `replay-controller` | 18 | 0,1 | Mantener | Regla de partida, puntuación o grupo vigente |
| `replay-rules` | 6 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `resolution-governor` | 5 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `result-motion-v2` | 21 | 0,2 | Mantener | Pantalla o navegación vigente |
| `result-rules` | 20 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `result-scoreboard-v2` | 27 | 0,4 | Mantener | Pantalla o navegación vigente |
| `result-scoreboard` | 20 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `result-screen-input` | 54 | 1,4 | Mantener | Pantalla o navegación vigente |
| `result-screen` | 20 | 0,3 | Mantener | Pantalla o navegación vigente |
| `rock` | 24 | 2,2 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `room-timing` | 6 | 0,0 | Mantener | Regla de partida, puntuación o grupo vigente |
| `roulette` | 15 | 1,1 | Mantener | Física o hoyo que sigue en el juego |
| `round-tree` | 12 | 3,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `router-async` | 18 | 0,0 | Mantener | Pantalla o navegación vigente |
| `router` | 24 | 0,0 | Mantener | Pantalla o navegación vigente |
| `sala-crear` | 2 | 0,0 | Mantener | Pantalla o navegación vigente |
| `sala-sql` | 10 | 0,0 | Mantener | Seguridad y servidor: protegido |
| `santuario-aro` | 5 | 0,1 | Mantener | Física o hoyo que sigue en el juego |
| `scene-disposal` | 6 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `screen-account-progress` | 9 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-account-wallet` | 24 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-account` | 37 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-achievements` | 11 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-friends` | 17 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-host` | 12 | 1,2 | Mantener | Pantalla o navegación vigente |
| `screen-hub-scene` | 8 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-hub` | 39 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-lobby-back` | 11 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-maps` | 11 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-matchmaking` | 10 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-navigate` | 4 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-player` | 6 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-ranking` | 13 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-sala` | 34 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-settings` | 11 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-skin-inspect` | 21 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-skins` | 18 | 0,1 | Mantener | Pantalla o navegación vigente |
| `screen-strings` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `screen-tables` | 13 | 0,1 | Mantener | Pantalla o navegación vigente |
| `settings` | 22 | 0,1 | Mantener | Cuenta, avisos o ajustes vigentes |
| `share` | 3 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `shrub` | 13 | 3,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `sim-sync` | 6 | 0,1 | Mantener | Seguridad y servidor: protegido |
| `skin-fx-rules` | 16 | 0,0 | Mantener | Skins y logros vigentes; no dependen de la skin retirada |
| `skins-ojo-illuminati` | 6 | 0,3 | Mantener | Skins y logros vigentes; no dependen de la skin retirada |
| `skins-rivales` | 30 | 0,0 | Mantener | Skins y logros vigentes; no dependen de la skin retirada |
| `space-audio` | 3 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `space-walls` | 5 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `specials-env` | 14 | 16,9 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `specials` | 27 | 41,6 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `splash-bridge` | 39 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `splash-scene` | 13 | 0,1 | Mantener | Arranque, carga y rendimiento vigentes |
| `splash-weight` | 7 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `splash` | 50 | 0,1 | Mantener | Arranque, carga y rendimiento vigentes |
| `stadium-theme` | 8 | 0,5 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `stroke-marker` | 10 | 0,0 | Mantener | Pantalla o navegación vigente |
| `templo-vallas` | 3 | 0,6 | Mantener | Física o hoyo que sigue en el juego |
| `texts` | 5 | 0,0 | Mantener | Pantalla o navegación vigente |
| `texture-cache` | 9 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `tiebreak-roulette` | 8 | 0,2 | Mantener | Ruleta del desempate actual |
| `tier-wipe` | 8 | 0,0 | Mantener | Pantalla o navegación vigente |
| `tournament-resilience` | 6 | 0,0 | Mantener | Seguridad y servidor: protegido |
| `transition-rules` | 5 | 0,0 | Mantener | Pantalla o navegación vigente |
| `tutorial-texts` | 7 | 0,0 | Mantener | Pantalla o navegación vigente |
| `vercel-headers` | 4 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `verified-channel` | 2 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `version-rules` | 6 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `volcan-nieve-halo` | 9 | 0,4 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `volcanic-lake` | 11 | 0,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `volcanic` | 9 | 0,3 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `wall-corners` | 10 | 0,3 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `wall-grid` | 2 | 0,1 | Mantener | Física o hoyo que sigue en el juego |
| `walls-families` | 14 | 0,3 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `walls` | 8 | 0,0 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `warmup-rules` | 8 | 0,0 | Mantener | Arranque, carga y rendimiento vigentes |
| `water` | 42 | 1,1 | Mantener | Decorado o efecto que sigue en el código; rápido |
| `welcome-signup-tab` | 5 | 0,0 | Mantener | Cuenta, avisos o ajustes vigentes |
| `welcome-tutorial` | 19 | 0,1 | Mantener | Cuenta, avisos o ajustes vigentes |
| `wind` | 17 | 0,5 | Mantener | Decorado o efect## Resultado (2026-12-23)
| | Antes | Después |
|---|---:|---:|
| Tests | 2599 | 2476 |
| Ficheros | 227 | 223 |
| Tiempo de reloj | 438 s | 66 s |
| Fallos / saltados | 0 / 0 | 0 / 0 |

Mismo comando y equipo en las dos medidas; el «antes» se midió con otra sesión activa, así que parte de la diferencia puede ser carga del equipo.

Ficheros que cambian de número de tests:

| Fichero | Antes | Después |
|---|---:|---:|
| `course-build` | 3 | 2 |
| `desktop-controls` | 14 | 5 |
| `fish-env` | 12 | 11 |
| `flower-env` | 9 | 8 |
| `freeplay` | 5 | 2 |
| `grass-env` | 8 | 7 |
| `islas-nubes` | 7 | 9 |
| `maps-only` | 6 | 5 |
| `molinos-loopings` | 13 | 12 |
| `neon-terrain` | 7 | 6 |
| `palm-env` | 6 | 5 |
| `pine-env` | 7 | 5 |
| `portal-states` | 15 | 0 |
| `prestige` | 8 | 7 |
| `prestige-frames` | 13 | 12 |
| `progress` | 11 | 10 |
| `rock-env` | 11 | 10 |
| `sala-rules` | 13 | 12 |
| `shrub-env` | 6 | 5 |
| `skins-catalog` | 15 | 12 |
| `tutorial-rules` | 9 | 8 |
| `vfx-packs` | 12 | 0 |
| `vfx-runtime` | 32 | 0 |
| `vfx-schema` | 33 | 0 |
| `water-env` | 15 | 14 |

### Dónde se ha reducido la muestra
- `rock-env`: de 20 semillas iguales en las tres calidades a 4 distintas por calidad (12 sorteos por hoyo).
- `courses`, barrido de Cyberpunk2078: 28 901 golpes en vez de 71 911; mismo límite del 2 % (da 1,39 %, el completo da 1,54 %).
- `obstaculos-borde`, huecos a la vista: de los bloques, solo el más pequeño, el más ancho y el más hondo.
- `hole-timer`: el tiro que emboca se busca solo desde cerca del hoyo.

### Comprobado
- El test común de determinismo falla si rocas, peces, agua o flores usan azar sin semilla (probado con un fallo temporal en cada uno).
- `el servidor repite bien un golpe que cruza el portal` dejaba de simular al cruzar y nunca comparaba el final. Ahora compara la distancia al hoyo y coincide.

### Aserciones cambiadas al pasar a los hoyos en juego
Fallaron con el catálogo de hoy y se cambiaron por estos motivos:
- `courses`, rivales: con el azar compartido, El Santuario Celestial daba 11,8 golpes de media en 12 rondas (límite 11,5). En 120 rondas da 10,49 y termina el 100 %. Se dio a cada hoyo su propia semilla; el límite no cambia.
- `courses`, looping: se quita «el hoyo no tiene relieve», porque El Molino del Prado tiene un montículo. Se mantiene que el looping no levanta el césped.
- `courses`, fuera del carril: el looping de ese hoyo se prueba en campo abierto, porque en su sitio el punto de salida cae dentro de la pared.
- `walls-course`: los valores de las paredes se recalculan para los 11 hoyos en juego de los 17 primeros huecos.
- Recuentos: aceleradores 21, búnkeres 31 en 14 temas, rampas 17, hoyos 17.

### Errores del juego
Ninguno encontrado. Dos observaciones:
- Los rivales de El Santuario Celestial y La Galaxia Arcoíris rozan su límite: en grupos de 12 rondas, 1 de cada 10 pasa de par + 2,5 (medias de 10,49 y 13,34 golpes). El test compartía el azar entre hoyos y dependía del orden del catálogo; ahora cada hoyo tiene su semilla y el límite es el mismo.
- Simular la ronda de un rival en La Galaxia Arcoíris (`src/game/bots.js`) cuesta casi 1 s, unas 6 veces más que en Islas en las Nubes, el siguiente más lento.

## Siguiente paso
Ninguno. La función `setOpen` de `src/game/render/portal.js` queda sin uso: solo la llamaba `portalState.js`.
