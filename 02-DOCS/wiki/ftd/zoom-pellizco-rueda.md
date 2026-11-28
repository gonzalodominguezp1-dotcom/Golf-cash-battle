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
- Ficheros:
  - `src/game/gestureRules.js` (nuevo) y `src/game/pointerRules.js`: reglas puras.
  - `src/game/GolfGame.js`: solo el bloque de entrada, la rueda, el zoom, `attach()` y `detach()`.
  - `src/settings/settings.js`, `src/ui/settingsPanel.js` y `src/ui/settingsPanel.css`.
  - `src/style.css`: el indicador `aim-cancel`.
  - `src/main.js`: los textos de ayuda del juego y el banner `.ov-touch` de la vista del mapa.
  - `src/screens/texts/common.js` y `src/screens/texts/tutorial.js`.
  - Tests: `tests/gesture-rules.test.js`, `tests/pointer-rules.test.js`,
    `tests/desktop-controls.test.js`, `tests/settings.test.js`, `tests/tutorial-texts.test.js` y
    `tests/aim-cancel-hint.test.js`.
- Fuera de alcance: `index.html` (el viewport ya lleva `user-scalable=no`), migraciones (el JSON
  viejo se sanea en el cliente), skins, `TournamentService`, `liveRules`, y en `GolfGame.js`
  `#buildBots`, `#prepareGhosts` y la preparación del hoyo siguiente (tarea 5).

## Decisiones
- **Giro con dos dedos: no.** El pellizco solo hace zoom. Girar sigue siendo cosa de un dedo fuera
  de la bola. Así hay menos gestos que se mezclan.
- **El zoom del pellizco es proporcional:** zoom de salida × (distancia inicial / distancia actual).
  Separar los dedos acerca la cámara. Dedos juntos (distancia 0) no cambian nada. Sin redondeo: los
  tests comparan con tolerancia.
- **Al soltar un dedo del pellizco** el pellizco acaba sin tiro. El dedo que queda no hace nada
  hasta que se levanta: así no hay salto de cámara. Si se apoya otro dedo, vuelve el pellizco.
- **Zona muerta de 14 px:** mientras el dedo no se separe más de 14 px del punto donde tocó la bola,
  la fase es `idle` y soltar no tira. Esto evita el «toque corto en la bola».
- **Cancelar a 14 px (ronda 1):** solo se cancela si el dedo ya pasó de 28 px (`maxDist > 28`) y
  vuelve a la zona muerta (`dist <= 14`), es decir, casi encima del punto de inicio. Antes bastaba
  volver a menos de 28 px, y afinar hacia atrás o corregir hacia un lado cancelaba los putts cortos
  (traza h=390: bajar 20 px, 25 px de lado y volver a 5 px daba `cancel`).
- **Potencia mínima táctil de 0.06 (ronda 1):** por debajo no se tira. Antes era 0.08, demasiado
  para putts muy cortos. `#executeShot` mantiene su 0.05 general. El ratón no cambia.
- **Fuerza en reglas puras (ronda 1):** `dragPower` (arrastre vertical sobre el 32 % del alto, ratón
  y dedo) y `aimPower` (fuera de la fase `aim` la fuerza es 0).
- **Indicador de cancelar (ronda 1):** en `idle` y en `cancel` la fuerza que se muestra es 0, así que
  el arco 3D de apuntado desaparece. En `cancel` el contenedor recibe la clase `aim-cancel`: la barra
  `.power` se ve atenuada y a su lado sale «Suelta para cancelar» (texto `common.aimCancel`, que
  GolfGame pasa al CSS con la variable `--aim-cancel-label`). La entrada anima solo `transform` y
  `opacity`, y con `prefers-reduced-motion` no anima. Además vibra 8 ms.
- **Rueda:** el zoom se multiplica por `exp(px × 0.0008)`. `deltaMode` 1 (líneas) cuenta 16 px y 2
  (páginas) 800 px, con un tope de ±160 px por evento. Una muesca de 100 px da un 8 %, lo mismo que
  el paso fijo de antes. El suavizado (`approachZoom`, tasa 14/s) lo hace en cada fotograma.
- **Ctrl + rueda (pellizco del trackpad), ronda 1:** factor propio de 0.01 por píxel. El trackpad
  manda deltas pequeños y con el factor de la rueda el pellizco apenas movía el zoom.
- **El pellizco usa el mismo suavizado** (`#zoomTarget`). Pellizco y rueda parten del objetivo si
  hay uno en curso, así que no hay tirones.
- **Captura que falla (ronda 1):** si el canvas no tiene `hasPointerCapture` o `setPointerCapture`
  lanza, un dedo cuenta como vivo mientras no llegue su `pointerup` ni su `pointercancel`. Así el
  pellizco sigue funcionando.
- **Gestos de iOS sobre el canvas (ronda 1):** `gesturestart` y `gesturechange` se escuchan en el
  canvas del juego, no en `document`. `detach()` los quita, `attach()` los vuelve a poner y al soltar
  la entrada (`dispose`) también se quitan.
- **Ajuste «Confirmar tiro»:** no se añade.

## Checklist
- [x] Pellizco: zoom con los límites de juego y de la vista del mapa → `tests/gesture-rules.test.js`, `tests/pointer-rules.test.js`
- [x] Zona muerta, potencia mínima 0.06 y cancelar solo a 14 px tras pasar 28 px → `tests/gesture-rules.test.js` (corrección lateral, afinar hacia atrás, límites 14/14.01 y 28/28.01)
- [x] Un segundo dedo cancela la carga sin tirar → `tests/pointer-rules.test.js`
- [x] Captura que falla: dos dedos siguen siendo pellizco → `tests/pointer-rules.test.js` («captura que lanza…», «sin hasPointerCapture…»)
- [x] Rueda: zoom proporcional a `deltaY`, recortado y suavizado; Ctrl + rueda con su factor → `tests/gesture-rules.test.js` y `tests/desktop-controls.test.js`
- [x] Gestos de iOS en el canvas, quitados en `detach()` y al soltar la entrada → `tests/pointer-rules.test.js`
- [x] Indicador «Suelta para cancelar» y pellizco en el banner del mapa → `tests/aim-cancel-hint.test.js`
- [x] Invariante de la tarea 6: blur, ocultar la pestaña, pagehide, pausa y lostpointercapture limpian todo, también el pellizco → `tests/pointer-rules.test.js`
- [x] Un `wheel` viejo en los ajustes se ignora sin errores → `tests/settings.test.js`
- [x] `pnpm test` y `pnpm run build` en verde
- [ ] Prueba manual en un móvil real:
  - [ ] Pellizcar acerca y aleja con suavidad, sin tirar y sin salto al soltar un dedo.
  - [ ] Un toque corto en la bola no tira; un putt muy corto sí.
  - [ ] Afinar hacia atrás o corregir hacia un lado no cancela.
  - [ ] Arrastrar, devolver el dedo casi encima del inicio y soltar cancela: sale «Suelta para cancelar» y vibra.
  - [ ] Un segundo dedo mientras se carga cancela el tiro.
  - [ ] El pellizco funciona en la vista del mapa (con límites más amplios).
  - [ ] En iOS Safari no hay zoom de la página con dos dedos, también al pasar al hoyo siguiente.
  - [ ] Tras un aviso de Chrome los controles siguen respondiendo (tarea 6).
- [ ] Prueba manual en Desktop:
  - [ ] La rueda acerca y aleja, en juego y en la vista del mapa, y no cambia la fuerza.
  - [ ] Trackpad (desplazar con dos dedos y Ctrl + pellizco): el zoom es suave y responde.
  - [ ] La fuerza sigue funcionando con clic izquierdo y arrastre.

## Evidence
- Antes del cambio: `pnpm test` con 1453 pasan y 0 fallan.
- Primera entrega: `pnpm test` con 1478 tests, 1478 pasan y 0 fallan. `pnpm run build` correcto.
- Ronda 1 de arreglos (2026-11-28), RED → GREEN:
  - Cancelar: con la regla vieja fallaban 3 tests nuevos («afinar hacia atrás hasta 20 px…»,
    «corrección lateral…», «límites exactos…»). Después, 15 de 15 en `tests/gesture-rules.test.js`.
  - `dragPower`, `aimPower` y `WHEEL_PINCH_ZOOM_PER_PX`: el test fallaba porque no existían.
  - Captura que falla: 2 tests rojos (`actual: 'start'`, `expected: 'pinch'`). Después, verdes.
  - Gestos de iOS: el test fallaba porque no existía `blockPageGestures`.
  - Indicador: 4 de 4 tests rojos en `tests/aim-cancel-hint.test.js`. Después, verdes.
- Mutantes (cada uno se aplicó, se vio en rojo y se restauró):
  - M4, `dist <= TOUCH_DEADZONE_PX` → `<`: fallan «volver a la bola…» y «límites exactos…»
    (`actual: 'aim'`, `expected: 'cancel'`). 13 pasan, 2 fallan.
  - M5, `maxDist > TOUCH_CANCEL_PX` → `>=`: falla «límites exactos…» (`actual: 'cancel'`,
    `expected: 'aim'`). 14 pasan, 1 falla.
  - M10, `this.power = aimPower({ phase, raw })` → `this.power = raw`: falla «GolfGame: el tiro
    táctil pasa por la zona muerta, la potencia mínima y el cancelar». 55 pasan, 1 falla.
  - M14, el unbind solo quita `gesturestart`: falla «blockPageGestures: … unbind quita los dos
    gestos». Y `detach()` sin quitar los gestos: falla «GolfGame: los gestos de iOS van al canvas…»
    (`detach() los quita`). En los dos casos, 28 pasan y 1 falla.
- Final de la ronda 1: `pnpm test` con 1491 tests, 1491 pasan y 0 fallan (145,6 s).
  `pnpm run build` correcto, solo con el aviso de siempre del tamaño del chunk de three.
- No se abrió navegador ni Playwright: el encargo lo pide así. Los dos dedos se simulan en
  `node --test` con un canvas falso.

## Next
- Hacer la prueba manual de la checklist en un móvil real (Android Chrome e iOS Safari) y en
  Desktop con rueda y con trackpad.
- El arco de apuntado es 3D y no se puede atenuar con CSS. En `cancel` la fuerza es 0 y el arco ya
  desaparece. Solo se atenúa la barra `.power`.
- Al salir de la vista del mapa con un zoom mayor que 1.55, el zoom se queda así, como antes, hasta
  el siguiente gesto de zoom. Ese gesto lo lleva con suavidad al límite del juego. Si molesta,
  conviene ajustarlo al salir de la vista.
