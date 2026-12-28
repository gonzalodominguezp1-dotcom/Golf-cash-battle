# El Barco del Kraken (hoyo 30, índice 29)

## Intención
Mapa sobre un galeón pirata atacado por un kraken: salida en la proa, hoyo delante del timón en la popa.

## Alcance
- Al final de `COURSE_SLOTS`. Nació solo en Mapas; desde el 2026-12-28 entra también en las mesas (ver «En las mesas»).
- Trazado, tema, modelo de Blender y kraken según las referencias de `01-TOOLS/blender/barco/refs/`.

## Zonas
Proa (dos caminos), cubierta principal (esquivar tentáculos), brecha (saltar el tentáculo o cruzar por la pasarela), castillo de popa (subida y hoyo).

## Decisiones
- Reutilizar las mecánicas existentes (movers, rampas, niveles, agua) antes que añadir física nueva.
- Los tentáculos que golpean son dos `windmills` con las fases cambiadas: nunca cierran las dos calles a la vez. Único cambio de física: campo opcional `half` (medio grueso de la puerta); sin él, nada cambia.
- El dibujo del tentáculo (`src/game/render/assets/kraken.js`) usa la misma cuenta que `windmillBlocks`, y su sombra avisa antes. El golpe es una onda (`strikePose(wm, t, u)`): se echa atrás, la borda toca la cubierta 0,16 s antes del cierre, el final de la calle justo al cerrarse y la punta 0,07 s después, sobre el islote. Empieza a levantarse al abrirse el paso y a los 0,4 s la bola cabe por debajo. Esa es toda la diferencia entre lo que se ve y lo que choca; la física no ha cambiado.
- Los tentáculos se colocan por metros recorridos, no por punto de la curva: antes la punta salía encogida y con pinzamientos. Ventosas y púas miden según el grueso de cada sitio.
- Salpicaduras, polvo y astillas dependen solo del tiempo desde el golpe (sin estado); con movimiento reducido no salen, ni tiembla la cámara.
- Sonido del golpe: conjunto `barco` (`src/game/audio/krakenSfx.js`), según la distancia a la bola; en silencio a más de 20 m y con el hoyo acabado.
- Música propia (`src/game/audio/krakenScore.js`): 32 compases en 12/8, mi menor, 80 s. Compuesta para este hoyo, sin citar temas existentes. Dos capas en un solo búfer (canal 0 calma, canal 1 tormenta); la segunda sube con `setMusicTension` según lo cerca que esté la bola de la brecha. Se calcula en un Worker, así que tarda unos segundos en entrar.
- El mar, la cabeza y los tentáculos sueltos son solo dibujo; con movimiento reducido no se mueven.
- Velas, cabos, mástiles, vergas y cofas se ven siempre, también en el mapa completo. Ahí las velas (`nocast_velas_*`, una malla por palo) son translúcidas: casi enteras si no tapan nada, a la mitad sobre el recorrido y al 30 % sobre la bola o el hoyo (`SAIL` en `kraken.js`); jugando son opacas. En la tarjeta de Mapas se ve solo el barco: sin mar, kraken, velas ni lo alto de los palos (`PREVIEW_SCENERY`). Lo alto de los palos es `nocast_arboladura` y los pies llevan `solido`, que los deja opacos en el mapa completo. Jugando, los pies de los palos, el timón y los bordillos se transparentan si tapan la bola.
- Solo hay tela en las vergas de los tres palos (petición del usuario): sin foques; entre palos y al bauprés quedan solo cabos finos.
- Moqueta verde en la calle y tablas fuera, para que se lea por dónde se juega.
- Las mallas se calculan con Python y Blender solo monta: su Python no trae shapely.

## Medida (`difficulty-lab`, 600 partidas, semilla 1)
Media 11,68; mediana 11; p95 17; mejor 6, peor 22; ninguna llega al máximo de 24. Par 11. Agua: 0,57 caídas por partida. Brecha: 58,7 % por la rampa y el resto por la pasarela.
Los rivales van por la pasarela y terminan siempre (media 10,6 en 60 partidas).

## En las mesas (2026-12-28)
Lo pidió el compañero de Gonzalo. No cambian trazado, par ni máximo. `MATCH_COURSE_COUNT` = 30.
- [x] Sin `mapsOnly` en `courses.js`, `trazado.py` y `trazado.json`; copia del servidor `17b5984020a8`.
- [x] Migración `20261228200000_barco_kraken_online.sql` escrita (`course_count` 30, máximo 24). Tests en `maps-only` y `tiebreak`.
- [x] Suite completa: 2808 pasan, 0 fallan. 36 rondas de bots (habilidad 0,5 / 0,75 / 0,9) repetidas en la copia del servidor con los mismos golpes; mediana 10 golpes y 45 s. Build y navegador no ejecutados en local, por decisión de la persona: el build lo hace la CI.
- [x] Publicado el 2026-12-28 con el OK de la persona: CI en verde, web y submit-hole (versión 24) con sim_version 17b5984020a8, y después la migración.
- [x] Migración ejecutada sola (un db push relanzaría la 20261207120000, sin anotar, que deja course_count en 19) y anotada con migration repair. Leído en la base de datos: course_count 30 y máximo 24; retirados, límite de 30 s y play_minutes sin cambios.
- [ ] Jugar una mesa con este mapa.

Vuelta atrás: `course_count` a 29 y quitar la clave `"29"` de `course_max_strokes`; después, revertir el commit.

## Lista
- [x] Trazado y mecánica
- [x] Tema y modelo (72 000 triángulos, 2,6 MB), miniatura `course-30.webp`
- [x] Tests (`tests/barco-kraken.test.js` y el resto de `pnpm test`)
- [x] Golpes medidos con `difficulty-lab`
- [x] Ajustes tras probarlo: tentáculos y golpe nuevos, mástiles en el mapa completo, sonido del golpe y música (`tests/barco-audio.test.js`)
- [x] Revisión visual en el navegador: aviso de la vista del mapa sin cortarse a 375 px, tentáculo gigante 30 cm por debajo de la pasarela, mar sin manchas finas desde lejos, moqueta sin rendija al pie de las escaleras, foques fuera
- [ ] Verificación jugando (la hace el usuario): cámara, sonido y música de oído, ritmo de los tentáculos y móvil
