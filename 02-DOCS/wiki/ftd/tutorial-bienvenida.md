---
author: la-chaqueta-bionica
branch: la-chaqueta-bionica-tarea-02-tutorial
status: in-progress
---

# Popup de bienvenida y tutorial por pasos

## Intent
Cuando un jugador nuevo verifica su cuenta desde el correo y entra al juego, le sale un popup de bienvenida llamativo. Desde ahí arranca un tutorial corto por pasos. Sale una vez por cuenta. Se puede volver a ver desde Ajustes.

## Scope
- Dentro:
  - Reglas puras: `src/screens/tutorialRules.js`.
  - Cuándo sale: `src/ui/welcomeFlow.js`.
  - Vista: `src/ui/tutorial.js` y `src/ui/tutorial.css`, que se cargan al abrirlo.
  - Textos: `src/screens/texts/tutorial.js`.
  - Enganche en `src/main.js`: `tutorialState`, `openTutorialNow` y `ctx.actions.openTutorial`.
  - «Ver tutorial» en Ajustes (`src/screens/settings.js`).
  - Migración `20261128120000_welcome_tutorial.sql` (escrita, **sin aplicar**).
- Fuera:
  - Foco (spotlight) sobre los botones reales del hub.
  - Zoom con pellizco: lo trae la tarea 7. Solo hay que cambiar el texto `tutorial.mobilePinch`.
  - Capturas con Playwright: las sustituye la checklist manual de abajo.
  - Aplicar la migración en producción.
  - Arreglar el build: ya fallaba en la rama base por `hubScene.js`.

## Diseño
- **Cuándo sale.** Hacen falta las dos cosas:
  - `takeJustVerified()` es true. Lo pone `announceVerified()` en la pestaña que canjea el enlace del correo.
  - Este navegador no tiene `gcb.tutorialSeen.<uid>` en `localStorage`.
  
  Las cuentas antiguas y las recargas no cumplen la primera, así que no lo ven solas.
- **Momento.** Se espera, comprobando cada 400 ms (como mucho 2 min), a que se cumpla todo esto:
  - La ruta de arriba es `hub`.
  - No hay partida ni sala en vivo (`game` / `currentLive`).
  - `#splash` está oculto.
  - No hay otra ventana encima (`.sr-root`, `.overlay`, `[role=dialog]`) y el host no está en transición.
- **Ya lo vio, en el servidor.** `save_progress` (migración `20261027120000`) reconstruye `progress` con una lista fija de claves y tiraría `tutorialDone`. La migración `20261102120000` ya lo advierte para el marco. Por eso hay una migración nueva mínima:
  - Columna `profiles.tutorial_seen_at`.
  - RPC `claim_welcome_tutorial()`: `security definer`, `search_path = ''`, solo `authenticated`. Marca la cuenta y devuelve true solo la primera vez, sin carreras entre pestañas o dispositivos.
  - Devuelve solo un booleano: nada de email, saldo ni KYC.
  - Se marca al enseñarlo, así que cerrar a medias cuenta como visto.
- **Si el servidor falla** (RPC aún sin desplegar, o red): se enseña igual, porque la cuenta se acaba de verificar, y queda marcado en local.
- **Pasos.** Qué es el juego → controles → tiempo por hoyo → mesas y bote → skins, marcos y avatar → amigos y grupo → «¡A jugar!».
  - El paso de controles enseña el dispositivo actual, según `(pointer: coarse)`. Un botón deja ver el otro.
  - El último botón lleva a Modo Libre (`go('freeplay')`, la pantalla Mapas), o a Mesas si Modo Libre no estuviera accesible.
- **Accesibilidad.** `role="dialog"`, `aria-modal` y `aria-labelledby`. Tab se queda dentro. Esc = saltar. Las flechas pasan de paso. Ninguna tecla llega a los atajos globales (1-6, Esc = atrás). Al cerrar, el foco vuelve a donde estaba. La barra de progreso es un `progressbar`.
- **Movimiento reducido.** Misma información, sin rayos, monedas, rebote ni brillo.
- **Piezas reutilizadas.** Rayos `.sr-rays` de `skinReveal.css`, moneda del splash (`/splash/coin.png`), iconos de `icons.js`, sonido `sfx.reward.reveal` y `sfx.coins`. El volumen y el silencio los aplica `audio.js`. Vibración solo en táctil y si `settings.controls.vibration` está activa.

## Checklist
- [x] Reglas puras con TDD: `tests/tutorial-rules.test.js`, 11 pruebas. Falló sin el módulo y pasa con él.
- [x] Flujo de cuándo sale con TDD: `tests/welcome-tutorial.test.js`, 6 pruebas. Cubre cuenta antigua, espera al hub, ya visto en el servidor, error del servidor, marca local y una sola llamada.
- [x] Textos: `tests/tutorial-texts.test.js`, 2 pruebas. Incluye «no tienen valor real».
- [x] «Ver tutorial» en Ajustes: prueba nueva en `tests/screen-settings.test.js`. Falló antes del cambio.
- [x] `pnpm test` en verde.
- [x] Build: el único error es el que ya había (`hubScene.js`). Con ese módulo sustituido por un stub, el build termina bien.
- [ ] Migración aplicada en Supabase (`claim_welcome_tutorial`). Hasta entonces el cliente entra por la rama de error y marca solo en local.
- [ ] Checklist manual. No hay capturas: la hace una persona.
  - [ ] Desktop 1280×800: el popup aparece sobre el hub con el fondo desenfocado, rayos, monedas y brillo en el título. Salen el nombre de usuario y el sonido. Los botones son «Empezar tutorial» y «Saltar».
  - [ ] Móvil 390×844 en vertical: la tarjeta cabe entera y los botones miden 44 px o más. Vibra si está activado en Ajustes.
  - [ ] 360 px en vertical y en horizontal: sin scroll horizontal. En horizontal el contenido se compacta (`max-height: 520px`) y se puede usar.
  - [ ] Movimiento reducido (SO o DevTools): sin rayos, monedas, rebote ni brillo. Los textos son los mismos.
  - [ ] Teclado: Tab y Shift+Tab no salen del diálogo. Esc salta y cierra. ←/→ pasan de paso. Pulsar 1-6 no navega por debajo. Al cerrar, el foco vuelve.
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
- `pnpm run build`: `error during build: Could not resolve "./game/render/hubScene.js" from "src/main.js"`. Es el mismo error de la rama base y no se ha tocado.
- `vite build` con una config temporal que sustituye `hubScene.js` por un stub (fuera del repo): `✓ built in 1.62s`. Chunks propios: `tutorial-*.css` de 5,66 kB y `tutorial-*.js` de 7,16 kB y 1,90 kB, cargados bajo demanda. El único aviso es uno que ya había (`matchmaking.js`, import estático y dinámico).

## Next
- Una persona con acceso aplica la migración: `pnpm dlx supabase db push --linked --yes`. Después se apunta en `02-DOCS/wiki/backend/supabase.md`.
- Recorrer la checklist manual.
- Tarea 7: cambiar `tutorial.mobilePinch` cuando haya zoom con pellizco.
- Opcional: foco (spotlight) sobre los botones del hub en cada paso.
- Si el jugador sale del hub justo mientras responde el servidor, el popup ya no sale (queda marcado). Puede verlo desde «Ver tutorial».
