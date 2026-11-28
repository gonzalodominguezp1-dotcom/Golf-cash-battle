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
- `src/game/pointerRules.js` (nuevo, puro): `pointerTypeOf`, `hasFinePointer`,
  `shouldRequestPointerLock`, `touchDownAction`.
- `src/game/GolfGame.js`, solo el bloque de entrada y la pausa:
  - `requestPointerLock(pointerType?)` pide el bloqueo solo con `pointerType === 'mouse'`, puntero
    fino y la API disponible. Sin tipo, usa el del último `pointerdown` de la página (un listener en
    `window` en fase de captura). Así quedan cubiertas también las llamadas de `src/main.js`, que no
    pasan evento.
  - Un único `#resetInput()`: limpia drag, carga, power, puntos de apuntado y órbita, y suelta las
    capturas. Se llama en `blur`, `visibilitychange` (oculto), `pagehide`, salida de pointer lock,
    `lostpointercapture` del dedo del drag, `setPaused(true)` y al sustituir un drag colgado.
  - `#beginTouch(e)`: un toque nuevo descarta un drag colgado (el mismo id que vuelve a bajar, o un
    drag cuyo dedo ya no tiene captura). Si el primer dedo sigue capturado, el segundo se ignora.
  - `#touches` (Map pointerId → {x, y}): los dedos que tocan el canvas. Hoy solo informa; queda listo
    para el pellizco de la tarea 7.
  - `pointerup` táctil en pausa o en la vista completa ya no deja el drag colgado (antes salía
    antes de limpiarlo).
  - Los listeners nuevos se quitan en `#unbindInput`.
- Fuera de alcance: `src/main.js`, pantallas, estilos y el zoom con pellizco (tarea 7).

## Checklist
- [x] Reglas puras con tests → `tests/pointer-rules.test.js` (6 tests).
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
- La salida de pointer lock resetea la entrada solo en la transición bloqueado → libre; la entrada
  no toca nada.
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
5. Abrir ajustes con un dedo aún sobre el canvas, cerrarlos: los controles responden.
6. Vista completa del mapa (botón): girar la maqueta con el dedo, soltar, salir de la vista: tirar
   funciona.
7. Portátil táctil con ratón (Windows): con ratón, el clic oculta el cursor y la carga va igual; con
   el dedo, no se oculta el cursor y el arrastre funciona.
8. iOS Safari: jugar un hoyo con el dedo; en la consola remota no aparecen errores de pointer lock.
9. Desktop: clic oculta el ratón, `Esc` abre ajustes, clic izquierdo carga, la rueda ajusta la
   fuerza, clic derecho orbita.

## Next
La persona hace la checklist manual en Android, iOS y Desktop. Después, tarea 7 (pellizco) sobre
`#touches` y `#beginTouch`.
