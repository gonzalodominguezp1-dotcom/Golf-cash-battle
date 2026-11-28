---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-tarea-07-zoom
status: in-progress
---
# Zoom con pellizco en móvil, rueda = zoom en Desktop y menos tiros sin querer

Fuente: `02-DOCS/raw/prompts-2026-11-24/07-zoom-pellizco-rueda.md`. Va después de la tarea 6
([movil-controles-bloqueados](movil-controles-bloqueados.md)).

## Intent
- Móvil: el zoom de la cámara se hace pellizcando con dos dedos. El tiro no cambia: se arrastra
  desde la bola hacia atrás y se suelta.
- Móvil: menos tiros sin querer, que les pasan sobre todo a los jugadores nuevos.
- Desktop: la rueda del ratón siempre hace zoom. El modo «rueda = fuerza» desaparece.

## Scope
- `src/game/gestureRules.js` (nuevo): funciones puras. Tiene los límites de zoom (`PLAY_ZOOM` va de
  0.65 a 1.55 y `OVERVIEW_ZOOM` de 0.55 a 1.9), `pinchZoom`, `wheelZoom`, `approachZoom` (el
  suavizado), `touchAimPhase` y `touchReleaseShoots`. Todas las constantes tienen nombre:
  `TOUCH_DEADZONE_PX = 14`, `TOUCH_CANCEL_PX = 28`, `TOUCH_MIN_POWER = 0.08`,
  `WHEEL_ZOOM_PER_PX = 0.0008`, `WHEEL_MAX_PX = 160` y `ZOOM_SMOOTH_RATE = 14`.
- `src/game/pointerRules.js`: los dedos se guardan ahora en un `Map` (id → {x, y}) y no en un `Set`.
  - `touchDownAction` puede devolver `start`, `replace`, `pinch` o `ignore` (tercer dedo).
  - `beginTouch` solo olvida los dedos sin captura (restos que se fueron sin `pointerup`) y deja los
    vivos. Si queda otro dedo vivo, cancela la carga sin tirar y empieza el pellizco (`host.pinch`).
  - Funciones nuevas: `pinchMove` y `touchGone`.
  - `releaseTouches` y `resetInput` también limpian `pinch`.
- `src/game/GolfGame.js`, solo el bloque de entrada, la rueda y el zoom:
  - Pellizco en juego y en la vista del mapa.
  - Un dedo fuera de la bola solo gira la cámara: se quitó el zoom con arrastre vertical.
  - Zona muerta, potencia mínima y cancelación al volver a la bola.
  - La rueda solo hace zoom.
  - Suavizado con `#zoomTarget` y `#stepZoom` al principio de `#placeCamera`.
  - `gesturestart` y `gesturechange` con `preventDefault` en `document` (iOS).
- `src/settings/settings.js` y `src/ui/settingsPanel.js`: se quitan `wheel`, `WHEEL_MODES`,
  `wheelPower` y el selector «Rueda del ratón».
- Textos:
  - `.hint-touch`: «Desliza: cámara · Pellizca: zoom · Arrastra la bola hacia atrás: tiro».
  - `.hint-mouse`: añade «Rueda: zoom».
  - `.desktop-controls-bar`: «Rueda Zoom».
  - `settingsPanel.js`: las teclas y la ayuda de «Invertir cámara (vertical)» en móvil.
  - Tutorial: `mobilePinch` y `desktopCamera`.
- `index.html`: no se toca. El viewport ya lleva `maximum-scale=1, user-scalable=no`.
- Fuera de alcance: migraciones (el JSON viejo se sanea en el cliente), skins, `TournamentService`,
  `liveRules` y la preparación de hoyos (tarea 5).

## Decisiones
- **Giro con dos dedos: no.** El pellizco solo hace zoom. Girar sigue siendo cosa de un dedo fuera
  de la bola. Así hay menos gestos que se mezclan.
- **El zoom del pellizco es proporcional:** zoom de salida × (distancia inicial / distancia actual).
  Separar los dedos acerca la cámara. Dedos juntos (distancia 0) no cambian nada.
- **Al soltar un dedo del pellizco** el pellizco acaba sin tiro. El dedo que queda no hace nada
  hasta que se levanta: así no hay salto de cámara. Si se apoya otro dedo, vuelve el pellizco.
- **Zona muerta de 14 px:** mientras el dedo no se separe más de 14 px del punto donde tocó la bola,
  la fase es `idle` y soltar no tira. Esto evita el «toque corto en la bola».
- **Cancelar volviendo a la bola:** si el dedo ya pasó de 28 px y vuelve a menos de 28 px del inicio,
  la fase es `cancel` y soltar no tira. Con la condición «ya pasó de 28 px» el radio de cancelar
  (28) puede ser mayor que la zona muerta (14) sin cancelar nada al salir.
- **Potencia mínima táctil de 0.08:** por debajo no se tira. `#executeShot` mantiene su 0.05 general.
  El ratón no cambia.
- **Indicador visual:** en `idle` y en `cancel` la fuerza que se muestra es 0, así que el arco de
  apuntado y la barra `.power` desaparecen. Al entrar en `cancel` hay una vibración de 8 ms y el
  contenedor recibe la clase `aim-cancel`. No hay un texto «suelta aquí para cancelar» porque
  necesita CSS, y el CSS queda fuera de los ficheros permitidos (ver Next).
- **Rueda:** el zoom se multiplica por `exp(px × 0.0008)`. `deltaMode` 1 (líneas) cuenta 16 px y 2
  (páginas) 800 px, con un tope de ±160 px por evento. Una muesca de 100 px da un 8 %, lo mismo que
  el paso fijo de antes. Diez deltas de 10 px de un trackpad suman lo mismo que una muesca. El
  suavizado (`approachZoom`, tasa 14/s) lo hace en cada fotograma.
- **El pellizco usa el mismo suavizado** (`#zoomTarget`). Pellizco y rueda parten del objetivo si
  hay uno en curso, así que no hay tirones.
- **Ctrl + rueda** (el pellizco del trackpad en Chrome) también es zoom. Antes Ctrl era el atajo
  para hacer zoom en el modo fuerza.
- **Ajuste «Confirmar tiro»:** no se añade.

## Checklist
- [x] Pellizco: zoom con los límites de juego y de la vista del mapa → `tests/gesture-rules.test.js`, `tests/pointer-rules.test.js` («pellizco: el zoom sigue…», «pellizco en la vista del mapa»)
- [x] Zona muerta, potencia mínima y cancelación al volver a la bola → `tests/gesture-rules.test.js`
- [x] Un segundo dedo cancela la carga sin tirar → `tests/pointer-rules.test.js` («segundo dedo mientras se carga el tiro…»)
- [x] Rueda: zoom proporcional a `deltaY`, recortado y suavizado → `tests/gesture-rules.test.js` y `tests/desktop-controls.test.js`
- [x] Invariante de la tarea 6: blur, ocultar la pestaña, pagehide, pausa y lostpointercapture limpian todo, también el pellizco. Un gesto colgado no hace que se ignore el toque siguiente → `tests/pointer-rules.test.js`
- [x] El cableado de GolfGame usa las reglas → tests de código fuente en `tests/pointer-rules.test.js`
- [x] Un `wheel` viejo en los ajustes se ignora sin errores → `tests/settings.test.js` («migración suave»)
- [x] Textos de ayuda y del tutorial → `tests/tutorial-texts.test.js` y `tests/desktop-controls.test.js`
- [x] `pnpm test` y `pnpm run build` en verde
- [ ] Prueba manual en un móvil real:
  - [ ] Pellizcar acerca y aleja con suavidad, sin tirar y sin salto al soltar un dedo.
  - [ ] Un toque corto en la bola no tira.
  - [ ] Arrastrar hacia atrás, volver a la bola y soltar cancela. El arco y la barra desaparecen y vibra.
  - [ ] Un segundo dedo mientras se carga cancela el tiro.
  - [ ] El pellizco funciona en la vista del mapa (con límites más amplios).
  - [ ] En iOS Safari no hay zoom de la página con dos dedos ni con doble toque.
  - [ ] Tras un aviso de Chrome los controles siguen respondiendo (tarea 6).
- [ ] Prueba manual en Desktop:
  - [ ] La rueda acerca y aleja, en juego y en la vista del mapa, y no cambia la fuerza.
  - [ ] Trackpad (desplazar con dos dedos y Ctrl + pellizco): el zoom es suave, sin saltos.
  - [ ] La fuerza sigue funcionando con clic izquierdo y arrastre.

## Evidence
- Antes del cambio: `pnpm test` con 1453 pasan y 0 fallan.
- RED → GREEN:
  - `tests/gesture-rules.test.js` fallaba porque el módulo no existía. Después, 12 de 12 pasan.
  - `tests/pointer-rules.test.js` fallaba porque faltaban `pinchMove` y `touchGone`, y después por el
    cableado de GolfGame (6 tests). Después, 25 de 25 pasan.
  - `tests/settings.test.js` tenía 3 tests en rojo. Después, 22 de 22 pasan.
- Final: `pnpm test` con 1478 tests, 1478 pasan y 0 fallan. `pnpm run build` correcto, solo con el
  aviso de siempre del tamaño del chunk de three.
- No se abrió navegador ni Playwright: el encargo lo pide así. Los dos dedos se simulan en
  `node --test` con un canvas falso.

## Next
- Hacer la prueba manual de la checklist en un móvil real (Android Chrome e iOS Safari) y en
  Desktop con rueda y con trackpad.
- Falta un texto visible «suelta aquí para cancelar». La clase `aim-cancel` del contenedor ya está;
  solo falta su CSS (por ejemplo en `style.css`), que estaba fuera de los ficheros permitidos.
- El banner de la vista del mapa en móvil (`.ov-touch` en `src/main.js`: «Desliza para girarla») no
  dice nada del pellizco. Estaba fuera de los textos permitidos.
- El helper `segmented` y su manejador de `settingsPanel.js` se quedan sin usarse tras quitar la
  rueda. Se dejaron porque son genéricos y tienen CSS propio.
- Al salir de la vista del mapa con un zoom mayor que 1.55, el zoom se queda así, como antes, hasta
  el siguiente gesto de zoom. Ese gesto lo lleva con suavidad al límite del juego. Si molesta,
  conviene ajustarlo al salir de la vista.
