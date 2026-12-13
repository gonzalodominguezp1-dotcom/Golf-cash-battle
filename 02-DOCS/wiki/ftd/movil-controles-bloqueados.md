---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-tarea-06-movil
status: in-progress
---
# Móvil: los controles dejan de responder tras un aviso de Chrome

## Intent
En el móvil, a mitad de partida, Chrome enseña un aviso (del cursor, de un permiso o una
notificación) y después la cámara, el apuntado y el tiro dejan de responder. En Desktop no pasa, y
en Desktop no debe cambiar nada: el clic oculta el ratón (Pointer Lock), `Esc` abre los ajustes y la
carga con clic izquierdo + rueda sigue igual.

Hay dos causas en `src/game/GolfGame.js`:
1. El `click` que el navegador genera tras un toque pedía Pointer Lock. En Chrome Android eso saca
   el aviso del cursor.
2. En táctil, `#onPointerDown` hacía `if (this.drag) return;`. Si el aviso se come el `pointerup`,
   `this.drag` queda con el dedo viejo y todos los toques siguientes se ignoran. `blur` no limpiaba
   `drag`, ni `orbiting`, ni soltaba la captura.

## Scope
- `src/game/pointerRules.js` (nuevo, sin DOM ni WebGL): reglas del pointer lock y estado táctil
  (dedos, drag, capturas). GolfGame le pasa su estado y el canvas; los tests usan un canvas falso.
- `src/game/GolfGame.js`, solo el bloque de entrada y la pausa.
- `tests/pointer-rules.test.js`.
- Decisiones:
  - Pointer lock solo con ratón de verdad, puntero fino y la API disponible, también en las llamadas
    de `src/main.js` (usa el tipo del último `pointerdown` de la página).
  - Reseteo completo (táctil, carga, órbita) en `blur`, `visibilitychange` (oculto), `pagehide`,
    pausa, `lostpointercapture` del dedo del drag y al sustituir un drag colgado.
  - Salir del pointer lock limpia solo lo táctil: en Desktop la carga y la órbita del ratón siguen.
  - Los dedos se guardan como ids (`Set`); un dedo ignorado sin `pointerup` se olvida en el toque
    siguiente sin drag vivo.
  - El `pointerup` táctil en pausa o en la vista completa suelta el dedo (no tira).
- Fuera de alcance: `src/main.js`, pantallas, estilos y el zoom con pellizco (tarea 7).

## Checklist
- [x] Reglas y estado táctil con tests → `tests/pointer-rules.test.js` (14 tests, con un canvas falso).
- [x] Ronda 1 de revisión: test de `#resetInput` que caza el mutante sin `#cancelAim()` (ver Evidence);
  salir del pointer lock no cancela la carga ni la órbita del ratón; test de la vista completa.
- [x] Test que reproduce el bloqueo con la regla vieja y pasa con la nueva → test «reproduce el bloqueo…» (simulación de la secuencia dedo abajo → captura perdida sin `pointerup` → toques nuevos).
- [x] GolfGame usa las reglas, escucha y quita `blur`/`visibilitychange`/`pagehide`/`lostpointercapture`, y `setPaused` resetea → test de código fuente en el mismo fichero.
- [x] iOS Safari sin Pointer Lock no lanza → `supported: typeof el.requestPointerLock === 'function'` y `hasFinePointer` protegido sin `matchMedia` o si lanza (tests).
- [x] Desktop sin regresión en tests → `tests/desktop-controls.test.js` en verde dentro de `pnpm test`.
- [x] `paused`/`locked`/`overview` revisados: ningún evento del navegador los cambia; solo el juego y `main.js`. `#resetInput` no los toca a propósito.
- [ ] Prueba manual en Android Chrome real (checklist abajo). **No hecha.**
- [ ] Prueba manual en Desktop (clic oculta el ratón, `Esc` abre ajustes, carga + rueda). **No hecha.**
- [ ] `pnpm run build` completo en verde: falla por un error previo ajeno (ver Evidence).

## Evidence
`node --test tests/pointer-rules.test.js` primero en rojo (faltaba `src/game/pointerRules.js`) y
después:
```
✔ pointer lock solo con ratón de verdad y puntero fino
✔ el tipo de puntero del click cae al del último pointerdown si el evento no lo trae
✔ puntero fino: protegido sin matchMedia y válido en portátil táctil con ratón
✔ toque nuevo con un drag viejo sin captura: se descarta el viejo
✔ reproduce el bloqueo con la lógica vieja y pasa con la nueva
✔ GolfGame: usa las reglas y resetea la entrada en todos los avisos del navegador
ℹ pass 6
ℹ fail 0
```
`pnpm test` (2026-11-28):
```
ℹ tests 1363
ℹ pass 1363
ℹ fail 0
```
Ronda 1 de revisión (2026-11-28): `pnpm test` 1371 tests, 1371 pass, 0 fail;
`tests/desktop-controls.test.js` en verde. Mutantes en rojo y restaurados (`cmp` con la copia):
- `#resetInput` de GolfGame sin `this.#cancelAim()` → falla «GolfGame: #resetInput y #resetTouch
  usan las reglas» (el cuerpo se corta en el cierre exacto del método).
- `resetInput()` de `pointerRules.js` sin `cancelAim()` → fallan «#resetInput: suelta capturas…»
  («cancela la carga») y «dedo colgado tras un aviso…».
- `pointerup` en pausa o vista sin `touchUp` → falla «GolfGame: toques y pointerup…».
- `touchUp` que no quita el drag en la vista → fallan «vista completa: arrastrar, soltar, salir y
  volver a tocar…» y «pausa…».

`pnpm run build`: falla con el mismo error que la rama base, ajeno a esta tarea:
```
Could not resolve "./game/render/hubScene.js" from "src/main.js"
```
Rollup se para en el primer error, así que `src/game/GolfGame.js` se empaquetó solo (vite en modo
librería, configuración temporal fuera del repo): salida `gg.js` sin errores. `node --check
src/game/GolfGame.js` también pasa.

## Decisiones
- Puntero fino = `(pointer: fine)` **o** `(any-pointer: fine)`. Con solo `(pointer: fine)`, un
  portátil táctil cuyo puntero principal es el dedo no bloquearía el ratón. En un móvil sin ratón los
  dos dan falso. El lápiz (`pen`) nunca bloquea.
- El filtro va dentro de `requestPointerLock()` y no solo en el click del canvas: `src/main.js`
  también lo llama (clic en el escenario, cerrar ajustes) y ese fichero no se podía tocar.
- La salida de pointer lock limpia solo lo táctil (drag, dedos y capturas) y solo en la transición
  bloqueado → libre; la entrada no toca nada. La carga con clic izquierdo y la órbita con clic
  derecho siguen, como antes de la tarea.
- Las tres copias que cancelaban la carga (vista completa, clic derecho, `Esc`) usan
  `#cancelAim({ keepDrag: true })`: limpiaban lo mismo que `#cancelAim` salvo `drag`, así que no
  cambia nada. El `if (charging || power > 0)` de clic derecho y `Esc` se mantiene.
- El estado táctil (`releaseTouches`, `resetInput`, `beginTouch`, `touchUp`) está en
  `pointerRules.js` porque GolfGame no se instancia en Node (WebGL). Los tests usan un canvas falso
  pesimista: la captura solo se va con `releasePointerCapture`, así un drag colgado bloquea.
- Al salir del pointer lock con un drag de tiro táctil (solo portátil táctil), la fuerza puede
  quedar en pantalla; el siguiente gesto la reescribe.
- Dedos como `Set` de ids. Un toque nuevo sin drag vivo lo vacía: lo que queda son dedos idos sin
  `pointerup` (o un segundo dedo cuyo primero ya se levantó; la tarea 7 lo revisará).
- `#lastPointerType` va en línea en `requestPointerLock` (`pointerType || this.#lastPointerType || ''`).
- `lostpointercapture` solo resetea si es del dedo del drag. El `pointerup` normal llega antes (en
  `window`), así que en un tiro normal es un no-op.

## Checklist manual (Android Chrome real)
Modo Libre, en un móvil Android con Chrome:
1. Tocar la pantalla varias veces en partida: **no** sale el aviso del cursor ni «pulsa Esc».
2. Arrastrar desde la bola para cargar y, sin soltar, provocar una notificación o un permiso del
   sistema (por ejemplo una llamada o un recordatorio). Cerrar el aviso. Tocar y arrastrar otra vez:
   la cámara gira, la bola se carga y se tira.
3. A mitad de un arrastre, cambiar de app (botón de recientes) y volver: no queda carga ni puntos de
   apuntado colgados; el siguiente toque funciona.
4. Girar la pantalla a mitad de un arrastre y volver a girar: los controles responden.
5. Tras el aviso de Chrome, **sin cambiar de app**: cerrar el aviso y tocar una vez. ¿El siguiente
   toque gira la cámara o carga la bola? Si no responde, apuntarlo (ver Next).
6. Abrir ajustes con un dedo aún sobre el canvas, cerrarlos: los controles responden.
7. Vista completa del mapa (botón): girar la maqueta con el dedo, soltar, salir de la vista: tirar
   funciona.
8. Portátil táctil con ratón (Windows): con ratón, el clic oculta el cursor y la carga va igual; con
   el dedo, no se oculta el cursor y el arrastre funciona.
9. iOS Safari: jugar un hoyo con el dedo; en la consola remota no aparecen errores de pointer lock.
10. Desktop: clic oculta el ratón, `Esc` abre ajustes, clic izquierdo carga, la rueda ajusta la
   fuerza, clic derecho orbita.

## Next
La persona hace la checklist manual en Android, iOS y Desktop. Después, tarea 7 (pellizco) sobre
`#touches` y `beginTouch`.

Si falla el caso 5 (el toque tras el aviso, sin cambiar de app, no responde): la causa probable es
que `hasPointerCapture(idViejo)` sigue en `true`, así que el toque nuevo se toma por segundo dedo y
se ignora. Plan B: descartar el drag si no ha tenido `pointermove` reciente (guardar la hora del
último movimiento en el drag y tratarlo como colgado pasado un umbral corto).
