---
author: la-chaqueta-bionica
branch: la-chaqueta-bionica-tarea-02-tutorial
status: in-progress
---

> **Sustituido** (2026-12-04) por el tutorial guiado: `02-DOCS/wiki/ftd/tutorial-guiado.md`. Sigue valiendo lo de cuándo sale el popup (`welcomeFlow`).

# Popup de bienvenida y tutorial por pasos

## Intent
Cuando un jugador nuevo verifica su cuenta desde el correo y entra al juego, le sale un popup de bienvenida llamativo. Desde ahí arranca un tutorial corto por pasos. Sale una vez por cuenta. Se puede volver a ver desde Ajustes.

## Scope
- Dentro:
  - Reglas puras: `src/screens/tutorialRules.js`.
  - Cuándo sale: `src/ui/welcomeFlow.js`.
  - Vista: `src/ui/tutorial.js` y `src/ui/tutorial.css`, que se cargan al abrirlo.
  - Textos: `src/screens/texts/tutorial.js`.
  - Enganche en `src/main.js`: `tutorialState`, `loadTutorial`, `showTutorial`, `openTutorialNow`, `ctx.actions.openTutorial`, el reintento en `reviveHubScene()` (llegada al hub) y `closeTutorial()` en `launchLive`, `beginLive`, `playLiveHole` y `liveAfterRound`.
  - «Ver tutorial» en Ajustes (`src/screens/settings.js`).
  - Marca de la pestaña atada a la cuenta: `src/account/verifiedChannel.js`, con el uid que da `AuthService.exchangeCode` y pasa `src/backend/supabase.js`.
  - Migración `20261128120000_welcome_tutorial.sql` (escrita, **sin aplicar**).
- Fuera:
  - Foco (spotlight) sobre los botones reales del hub.
  - Zoom con pellizco: lo trae la tarea 7. Solo hay que cambiar el texto `tutorial.mobilePinch`.
  - Capturas con Playwright: las sustituye la checklist manual de abajo.
  - Aplicar la migración en producción.
  - Arreglar el build: ya fallaba en la rama base por `hubScene.js`.

## Comportamiento
- Sale solo en la primera entrada tras verificar el email en esta pestaña, con el hub ya a la vista. Una vez por cuenta (marca en el servidor, y en local si el servidor falla).
- La marca de la pestaña (`gcb.justVerified`) guarda el uid que canjeó el enlace. Otra cuenta que entre después en la misma pestaña no la usa. Una marca vieja sin uid (`'1'`) no vale.
- No sale mientras hay una búsqueda de rivales en marcha.
- La vista tiene 8 s para cargar. Si no llega, no se reclama ni se marca nada y se reintenta al volver al hub.
- Si el servidor dice «enséñalo» pero el jugador ya no está en el hub, o abrir la vista lanza, queda pendiente en esta pestaña (`gcb.tutorialPending` en sessionStorage, con el uid). Al volver al hub se abre sin volver a reclamar, una sola vez.
- Si la primera pintura del diálogo lanza, se cierra solo y `#app` deja de estar inert.
- Teclado: mientras está abierto, todas las teclas se paran en `document` en fase de captura. Los atajos de `main.js` (1-6, Esc = atrás, Enter), que escuchan en `window`, no las reciben aunque el foco haya salido de la tarjeta. Sí las ven los oyentes de captura de `document` registrados antes, como `unlockAudio`. Tab se queda dentro, Esc salta, las flechas pasan de paso y el foco vuelve al cerrar.
- Si arranca una partida en vivo (la sala vuelve delante, empieza el primer hoyo o se pasa a los resultados), el tutorial se cierra (ya cuenta como visto). Así la sala y su «Reintentar» no quedan debajo con `#app` inert.
- El detalle de diseño está en `02-DOCS/wiki/sdd/decisions.md` (2026-11-28).

## Checklist
- [x] Reglas puras con TDD: `tests/tutorial-rules.test.js`. Falló sin el módulo y pasa con él.
- [x] Ronda 1 de revisión: teclas y foco (`tutorialKey`, oyente en `document`, `#app` inert), celebración en el primer gesto, texto del bote, marca de la pestaña sin perderla, vista antes de reclamar, plazo de 8 s, cierre al empezar partida en vivo, limpieza.
- [x] Flujo de cuándo sale con TDD: `tests/welcome-tutorial.test.js`, 11 pruebas. Cubre cuenta antigua, espera al hub, ya visto en el servidor, error del servidor, marca local, una sola llamada, reintento tras caducar sin perder la marca, fallo del `import()` sin marcar, plazo del servidor y salida del hub durante la llamada.
- [x] Textos: `tests/tutorial-texts.test.js`, 5 pruebas. Incluye «no tienen valor real», bote menos comisión y tiro de desempate.
- [x] Ronda 2 de revisión: texto del desempate (regla de `settle`), primera pintura que falla, cierre al arrancar en vivo y sin popup con búsqueda activa, plazo de carga de la vista, marca atada al uid (`tests/verified-channel.test.js`), `open` que lanza y popup pendiente en la pestaña, limpieza.
- [x] «Ver tutorial» en Ajustes: prueba nueva en `tests/screen-settings.test.js`. Falló antes del cambio.
- [x] `pnpm test` en verde.
- [x] Build: el único error es el que ya había (`hubScene.js`). Con ese módulo sustituido por un stub, el build termina bien.
- [ ] Migración aplicada en Supabase (`claim_welcome_tutorial`). Hasta entonces el cliente entra por la rama de error y marca solo en local.
- [ ] Checklist manual. No hay capturas: la hace una persona.
  - [ ] Desktop 1280×800: el popup aparece sobre el hub con el fondo desenfocado, rayos, monedas y brillo en el título. Sale el nombre de usuario. Suena al abrir si ya hubo un gesto; si no, al primer clic o tecla dentro del popup. Los botones son «Empezar tutorial» y «Saltar».
  - [ ] Móvil 390×844 en vertical: la tarjeta cabe entera y los botones miden 44 px o más. Vibra si está activado en Ajustes.
  - [ ] 360 px en vertical y en horizontal: sin scroll horizontal. En horizontal el contenido se compacta (`max-height: 520px`) y se puede usar.
  - [ ] Movimiento reducido (SO o DevTools): sin rayos, monedas, rebote ni brillo. Los textos son los mismos.
  - [ ] Teclado: Tab y Shift+Tab no salen del diálogo. Esc salta y cierra. ←/→ pasan de paso. Pulsar 1-6 no navega por debajo, también tras hacer clic en el fondo o en el texto. Al cerrar, el foco vuelve.
  - [ ] Con el tutorial abierto desde Ajustes y una búsqueda en segundo plano: cuando la sala arranca, el tutorial se cierra y se ve la sala.
  - [ ] Cuenta recién verificada con una búsqueda activa al llegar al hub: el popup no sale hasta que la búsqueda acaba o se cancela.
  - [ ] Verificar la cuenta A, cerrar sesión y entrar con la cuenta antigua B en la misma pestaña: a B no le sale el popup.
  - [ ] Salir del hub justo al abrirse (p. ej. pulsar Mesas mientras responde el servidor): el popup no sale encima de Mesas. Al volver al hub sale una vez, y no otra vez al volver de nuevo.
  - [ ] Cuenta nueva: registro → enlace del correo → entra al hub → sale el popup, después del splash y no encima.
  - [ ] Cuenta antigua: al entrar no sale nada. En Ajustes → «Ver tutorial» se abre directo en el paso 1.
  - [ ] Segundo dispositivo o navegador con la misma cuenta, abriendo otro enlace de verificación o el mismo flujo: no sale, porque el servidor devuelve false. Requiere la migración aplicada.
  - [ ] Cerrar a medias (Saltar en el paso 3) y recargar: no se reabre.
  - [ ] Paso de controles: en móvil enseña los controles táctiles y «Ver controles de ordenador» los cambia. En ordenador, al revés.
  - [ ] Último paso: «Ir a Modo Libre» abre Mapas.
  - [ ] Silencio activado en Ajustes: el popup no suena.

## Evidence
- `node --test tests/tutorial-rules.test.js` antes de crear el módulo: `✖ tests\tutorial-rules.test.js 'test failed'`. Después: `ℹ tests 11 · pass 11 · fail 0`.
- `node --test tests/welcome-tutorial.test.js` antes: `ERR_MODULE_NOT_FOUND ... welcomeFlow.js`. Después: `pass 6 · fail 0`.
- `node --test tests/screen-settings.test.js` con la prueba nueva y sin el cambio: `pass 10 · fail 1`. Con el cambio: `pass 11 · fail 0`.
- `pnpm test`: `ℹ tests 1377 · pass 1377 · fail 0` (la base tenía 1357).
- Ronda 1: `node --test` de los tres ficheros del tutorial con los tests nuevos y el código viejo: `pass 2 · fail 4` (el de bienvenida no cargaba `createWelcome`). Con el arreglo: `pass 28 · fail 0` en esos tres.
- Ronda 1, `pnpm test`: `ℹ tests 1386 · pass 1386 · fail 0`. Un test de texto de `main.js` exige la línea exacta de `ctx.actions.reviveHubScene`, así que el reintento va dentro de `function reviveHubScene()`.
- Ronda 1, `pnpm run build`: solo `Could not resolve "./game/render/hubScene.js" from "src/main.js"`, el error que ya había.
- Ronda 2, RED: `tutorial-texts.test.js` con el texto viejo: `AssertionError: Missing expected exception` (aún existía `tutorial.close`) y el desempate sin cumplir. `tutorial-rules.test.js` sin `firstPaint`: `pass 0 · fail 1`. `verified-channel.test.js` sin el uid: `pass 0 · fail 2`; con el uid pero aceptando `'1'`: `pass 1 · fail 1`. `welcome-tutorial.test.js` sin `PENDING_KEY`: `pass 0 · fail 1`.
- Ronda 2, GREEN: los cuatro ficheros del tutorial: `pass 35 · fail 0`. `verified-channel` con los de auth: `pass 17 · fail 0`.
- Ronda 2, `pnpm test`: `ℹ tests 1393 · pass 1393 · fail 0` (161,9 s).
- Ronda 2, `pnpm run build`: solo `Could not resolve "./game/render/hubScene.js" from "src/main.js"`, el error que ya había.
- Ronda 3, mutante `uid: null` en `exchangeCode` (`AuthService.js`) con `tests/auth-exchange.test.js`: `pass 2 · fail 1`; `AssertionError ... + actual - expected { ok: true, + uid: null - uid: 'u1' }`. Restaurado: `pass 3 · fail 0`. Un test de texto comprueba que `supabase.js` pasa `res.uid` a `announceVerified`.
- Ronda 3, mutante «quitar `!pending() &&` en `start()`» (`welcomeFlow.js`): `tests 19 · pass 17 · fail 2` (`pendiente de esta cuenta sin recién verificada: se abre` con `false !== true`, y `pestaña duplicada` con `'u1' !== null`). Restaurado: `pass 19 · fail 0`.
- Ronda 3, `pnpm test`: `ℹ tests 1401 · pass 1401 · fail 0` (142,0 s).
- Ronda 3, `pnpm run build`: solo `Could not resolve "./game/render/hubScene.js" from "src/main.js"`, el error que ya había.
- `pnpm run build`: `error during build: Could not resolve "./game/render/hubScene.js" from "src/main.js"`. Es el mismo error de la rama base y no se ha tocado.
- `vite build` con una config temporal que sustituye `hubScene.js` por un stub (fuera del repo): `✓ built in 1.62s`. Chunks propios: `tutorial-*.css` de 5,66 kB y `tutorial-*.js` de 7,16 kB y 1,90 kB, cargados bajo demanda. El único aviso es uno que ya había (`matchmaking.js`, import estático y dinámico).

## Next
- Una persona con acceso aplica la migración: `pnpm dlx supabase db push --linked --yes`. Después se apunta en `02-DOCS/wiki/backend/supabase.md`.
- Recorrer la checklist manual.
- Tarea 7: cambiar `tutorial.mobilePinch` cuando haya zoom con pellizco.
- Opcional: foco (spotlight) sobre los botones del hub en cada paso.
- Si el jugador sale del hub justo mientras responde el servidor, el popup queda pendiente en esa pestaña y sale al volver al hub. Si cierra la pestaña antes, ya no sale (el servidor lo dio por visto). Puede verlo desde «Ver tutorial».
- Fila de `profiles`: en `supabase/migrations/` no hay ningún trigger que cree la fila al registrarse (solo hay triggers en `matches` y `tournament_entries`), ni ninguna migración crea la tabla. Si una cuenta nueva no tuviera fila, `claim_welcome_tutorial()` actualiza 0 filas y devuelve false: el popup no saldría. Comprobar en Supabase cómo se crea la fila (dashboard o trigger fuera del repo) antes de aplicar la migración. No se ha tocado el SQL.
