# Prompt 9 — Rediseño de las pantallas de dentro de la partida: Ajustes (pausa) y Resultado único

Trabaja **siempre en la rama `la-chaqueta-bionica` y en su worktree de siempre** (`C:\Users\DEV\Desktop\golfito\.worktrees\la-chaqueta-bionica`; la rama ya está sacada ahí, no la saques en la carpeta de `main` ni crees otro worktree ni otra rama). Si la sesión corre en otro sitio (nube), trabaja en `la-chaqueta-bionica` igualmente. Antes de tocar nada: `git fetch origin la-chaqueta-bionica && git pull origin la-chaqueta-bionica`. Commits y push solo a `la-chaqueta-bionica`; nunca a `main` ni a `la-yuinta-mangante` salvo que se pida. pnpm siempre (nunca npm/npx).

**Método:** es un cambio de UI grande pero acotado → carril **FTD** con un documento de diseño previo, igual que se hizo con la pantalla de entrada (`02-DOCS/wiki/ftd/auth-rediseno-diseno.md`) y el matchmaking (`02-DOCS/wiki/ftd/matchmaking-redesign.md`). Léelos antes de empezar: son el listón de calidad y de forma de trabajar.

---

## 1. Qué quiero (en palabras del dueño)

Rediseñar las pantallas que salen **dentro del minijuego**:

1. **Pantalla de Ajustes de la partida** (el menú de pausa que sale con `Esc` o el botón «Ajustes» del HUD).
2. **Pantalla de Resultado.** Hoy hay varias pantallas distintas para lo mismo (resultado y final de partida). **Debe quedar una sola**: siempre aparece la misma pantalla, con el mismo diseño, venga de donde venga.

Las dos tienen que ser **visualmente hiperatractivas**, con acabado **profesional**, al nivel (o por encima) del matchmaking y de la pantalla de login. Todo se tiene que **entender a la primera**. La pantalla de resultado tiene que **incitar a jugar otra** y a no parar de jugar.

---

## 2. Qué hay hoy (inventario exacto; verifica las líneas, pueden haberse movido)

Todo está en `src/main.js` (≈1990 líneas) y `src/style.css` (≈3090 líneas).

### 2.1 Ajustes de partida (pausa)
- `openSettingsMenu()` dentro de `playScreen` (~`main.js:586-704`). Overlay `.in-game-settings-overlay` > `.in-game-settings-modal`.
  - Cabecera «Ajustes de Partida» + botón Cerrar.
  - Filas «Pantalla» (pantalla completa) y «Vista de Campo» (overview).
  - `.ig-settings-panel` donde se monta `mountSettingsPanel(..., { layout: 'modal' })` de `src/ui/settingsPanel.js` (pestañas Controles / Calidad / Sonido; iconos en emoji; se guarda al momento en `settings.js`).
  - Pie: «Reanudar partida», en Modo Libre «Reiniciar Hoyo» y «Cambiar de Mapa», y «Salir al Lobby» con **`confirm()` nativo del navegador** (feo y sin explicar consecuencias).
- CSS: `style.css` ~2211-2370 (`.in-game-settings-*`, `.settings-modal-*`, `.settings-row`, `.settings-btn`). **Usa un degradado morado (`#251257 → #160a38`) que no pertenece a la paleta del juego** y `backdrop-filter: blur(8px)` encima del canvas 3D (caro en móvil; el matchmaking prohíbe `backdrop-filter`).
- Estilos del panel: `src/ui/settingsPanel.css` (`.sp`, `.sp-modal`, `.sp-screen`…). La pantalla de Ajustes del menú (`src/screens/settings.js`, `layout: 'screen'`) usa el mismo panel: **no la rompas**.

### 2.2 Pantallas de resultado (hoy son 6 piezas distintas)
| Pieza | Función | Cuándo sale | Aspecto |
|---|---|---|---|
| A | `showHoleResult()` ~909 | Práctica/bots: tras cada hoyo. En el último, botón «Ver resultado» | `.overlay > .card` con `scoreLabel`, clasificación y botón |
| B | `afterLastHole()` ~935 / `liveTiebreak()` ~1496 | Aviso de empate antes del desempate | `.card.tiebreak-card` VS |
| C | `showTiebreakResult()` ~999 | Distancias del desempate (práctica), botón «Ver resultado» | `.card.tiebreak-card` |
| D | `showEndOverlay()` ~1057 (vía `showResults()` ~1018 en práctica y vía `showLiveResults()` en vivo) | Final de partida con XP, recompensas, estadísticas, clasificación, Revancha/Salir | `.overlay.end-overlay > .card.end-card` encima del juego |
| E | `showLiveResults()` ~1586, rama sin `gained` | En vivo: «Esperando a los demás», o resultado ya registrado (recarga / volver a entrar), o «Solo jugaron bots» | **pantalla completa distinta**: `main.screen.results` con `.trophy`, `.rays`, `standingsTable`, Revancha y `lobbyButton()` |
| F | `showRoundWait()` ~1478 | En vivo: tras tu último hoyo, mientras los demás terminan | otro `.overlay > .card` «Esperando a los demás» |
| G | `showFreePlayHoleResult()` ~1734 | Modo Libre: al embocar | `.freeplay-result-card` propio con otro estilo |

Ayudantes que usan: `scoreLabel()` ~884, `standingsTable()` ~890, `holeHeader()` ~904, `statsGrid()` ~1093, `prestigeNote()` ~358, `claimRewards()` ~1045, `recordOnce()` ~1548, `liveRanking()` ~1575, `seatAvatar()` ~156, `coin()`, `fmt()`. CSS en `style.css` ~1688-1745 (`.standings`, `.results`, `.trophy`, `.rays`, `.xp-card`, `.stats-grid`) y ~2670-2763 (`.freeplay-*`, `.end-card`, `.reward-note`, `.prestige-note`).

**El problema que ve el usuario:** según el camino (práctica, en vivo, volver a entrar, desempate, Modo Libre) sale una pantalla con un diseño diferente (D encima del juego vs. E a pantalla completa, A/C/F/G como tarjetas sueltas). Eso es lo que hay que unificar.

### 2.3 Invariantes que NO se pueden romper
- `tests/live-results-overlay.test.js`: `stopLive()` quita cualquier `.overlay`; por eso en `showLiveResults` **`stopLive()` va antes de pintar el resultado** y nunca después. Mantén el invariante (actualiza el test al nombre nuevo de la función, no lo borres).
- `recordOnce(match, rows)` registra la partida **una sola vez** por id (localStorage `gcb.tournaments.recorded`). Si ya estaba registrada devuelve `null`: la pantalla final se pinta igual pero **sin** el bloque de XP ganada (o con «XP ya sumada»). No sumes XP dos veces.
- `progress.recordMatch()` solo se llama cuando la partida está cerrada (`status !== 'open'`) en vivo, y en `showResults` en práctica.
- `enterFinale()` + `sfx.endJingle(won, position)` al pintar el final; `sfx.coins()` si ganas dinero en vivo; `leaveFinale()` al salir (ya lo hace `goHome`/`leavePlay`).
- Recompensas pendientes (`progress.claimable`) se reclaman con `claimRewards()` → `showSkinReveal()`. Hoy se reclaman **al salir**. Mantén que salir las reclame, y añade además un botón para reclamarlas ahí mismo (ver §5.4).
- Revancha: práctica `startMatch(match.tier)`; en vivo `startMatch(tier, match.id)` (el servidor junta a quien pida revancha; si no vale, mesa normal). Sin saldo, `startMatch` ya lleva a `go('wallet')`.
- En vivo, mientras `status === 'open'` la pantalla se repinta cuando cambia `status` o el número de jugadores pendientes (`live.onStatus`). Hoy lo hace volviendo a llamar a `showLiveResults`. En el diseño nuevo **se actualiza en el sitio** (misma pantalla, sin parpadeo).
- La preparación del hoyo siguiente (F3: `prepareNextHole`, `waitNextHole`, `nextToPrepare`) se dispara mientras se ve el resultado del hoyo. No la muevas ni la retrases.
- En vivo **no hay marcador entre hoyos** (pausa automática de `LIVE_NEXT_MS` con el banner del hoyo). Se mantiene así.
- Salir a mitad de una partida en vivo cuenta como **abandono** (`stopLive` → `backend.tournaments.leave`). Compruébalo en el código y explícalo bien en la confirmación de salida (§4.5).

---

## 3. Decisiones ya tomadas (no las reabras; si ves un problema real, dilo antes de implementar)

1. **Una sola pantalla de resultado: `ResultScreen`.** Un único componente con un único diseño que cubre **todas** las piezas A-G. Tiene tres **estados** del mismo layout, no pantallas distintas:
   - `hole` — resultado de un hoyo (práctica entre hoyos y Modo Libre). Versión compacta del mismo layout.
   - `waiting` — en vivo, ya terminaste y faltan otros (sustituye a E-espera y F). Muestra tu tarjeta de golpes y quién falta.
   - `final` — final de partida (sustituye a D, E-final, C). Práctica, en vivo, «solo bots», y reentrada.
   - El paso `waiting → final` es una **transición en el sitio** (la cabecera cambia de «Esperando…» al veredicto con su animación), no un repintado de pantalla.
2. **Se quita un paso:** en práctica, tras el **último** hoyo se va **directo** al estado `final` (adiós a «Ver resultado»). El resultado del último hoyo sale como franja dentro del final («Último hoyo: ¡Birdie!»). Si hay empate, primero el aviso VS (B) y después del desempate, directo al `final`, con las distancias del desempate **dentro** del final (adiós a la tarjeta C).
3. **Siempre a pantalla completa y siempre igual**: el `ResultScreen` es una capa a pantalla completa (`position: fixed; inset: 0`) encima del juego, con fondo propio opaco en su parte inferior (el 3D se ve difuminado por un velo, **sin `backdrop-filter`**). Da igual si vienes de práctica, en vivo o de recargar: misma capa, mismo diseño. La pantalla `main.screen.results` desaparece. Cuando no hay juego detrás (reentrada), el fondo es el de la mesa (ver §5.1).
4. **El aviso de desempate (B)** se rediseña en el mismo sistema visual (cabecera VS con avatares, cuenta atrás de 5 s en vivo que ya existe) pero sigue siendo un aviso corto, no el `ResultScreen`.
5. **Ajustes = «Menú de pausa» rediseñado**, mismo punto de entrada (`openSettingsMenu`, `Esc`, botón del HUD), sin `confirm()` nativo.
6. **Código fuera de `main.js`.** `main.js` ya es enorme. Nuevos módulos:
   - `src/ui/resultScreen.js` (DOM) + `src/ui/resultScreen.css` + `src/ui/resultRules.js` (**funciones puras**, testeables con `node --test`).
   - `src/ui/pauseMenu.js` (DOM) + `src/ui/pauseMenu.css` + `src/ui/pauseRules.js` (puras).
   - Textos en `src/screens/texts/results.js` y `src/screens/texts/pause.js` con `register('results', {...})` / `register('pause', {...})` (mismo patrón que `texts/matchmaking.js`, importados en `main.js` como `./screens/texts/matchmaking.js`). Ninguna cadena visible escrita a mano en el DOM.
   - `main.js` solo construye el «modelo» con los datos de la partida y llama al componente. Elimina las funciones muertas (`showEndOverlay`, `showTiebreakResult`, `showRoundWait`, `holeHeader`, `statsGrid`, la rama `screen results`, `showFreePlayHoleResult` antigua) y su CSS muerto (`.end-card`, `.end-overlay`, `.results`, `.freeplay-result-*`, `.freeplay-stats-box`, `.stats-grid`, `.in-game-settings-*`, `.settings-modal-*`…). Antes de borrar un selector, `grep` en todo `src/` y `tests/` para confirmar que no lo usa nadie más (p. ej. `.standings`, `.xp-card`, `.reward-note`, `.trophy` y `.rays` pueden usarse en otras pantallas como `rewards`; si se usan, déjalos).
7. **Juego responsable (no negociable, el juego mueve dinero real):** motivar sí, trucos oscuros no.
   - **Nunca** se encadena otra partida de pago sola: nada de cuenta atrás que te mete en otra mesa, ni botón de revancha preseleccionado que arranque con un toque accidental en un sitio donde el usuario tocaba otra cosa.
   - El precio de la revancha se ve **siempre en el botón** («Revancha · 5 €»). En práctica, «Revancha gratis».
   - El texto legal del bote/comisión (`legal`) sigue visible (puede ir más discreto, pero legible y sin esconderlo tras un clic).
   - Nada de urgencia falsa («¡solo quedan 10 s!») ni de cifras inventadas.

---

## 4. Pantalla de Ajustes de la partida → «Menú de pausa»

### 4.1 Concepto
Panel tipo **«vestuario / caddie»**: oscuro, de cristal opaco, con el acento de la **mesa en la que juegas** (los mismos tokens `.tier--<id>` que usa el matchmaking: `--foil`, `--edge`, `--glow`, `--ink`; práctica y Modo Libre usan el verde `.rarity-uncommon` como en la sala). Sensación: has pausado un juego premium, no has abierto un formulario. Arriba ves **dónde estás**; en el centro, **reanudar** es lo más grande; abajo, lo que se toca poco.

### 4.2 Estructura (de arriba abajo)
```
div.pause[role=dialog][aria-modal=true][aria-labelledby=pause-title]  (capa a pantalla completa, z-index sobre el HUD)
├─ div.pause-scrim                       velo oscuro sobre el 3D (rgba, sin backdrop-filter)
└─ section.pause-panel.tier--<id>        tarjeta centrada (escritorio) / hoja inferior (móvil vertical)
   ├─ header.pause-head
   │  ├─ span.pause-kicker               «PAUSA» en la lámina de la mesa (como .mm-kicker)
   │  ├─ h2#pause-title                  «Hoyo 2 de 3» / «Desempate» / «Modo Libre · Hoyo 7»
   │  ├─ ul.pause-context                chips: Par 3 · 2 golpes · nombre del campo · mesa (5 €) 
   │  └─ button.pause-close              X (aria-label «Cerrar y seguir jugando»)
   ├─ p.pause-live-warning               SOLO en vivo: «La partida sigue en directo: el reloj del hoyo no se para.» + segundos que quedan, actualizándose
   ├─ button.pause-resume.primary        «Seguir jugando» (grande, con brillo; Enter y Esc también reanudan)
   ├─ div.pause-quick                    rejilla de 3-4 botones grandes con icono + texto:
   │    Pantalla completa (estado on/off) · Ver el campo (overview) · Sonido (silenciar on/off, mismo ajuste que M)
   │    · en Modo Libre además: Reiniciar hoyo (R) · Cambiar de mapa
   ├─ details/section.pause-settings     «Ajustes» con pestañas Controles / Calidad / Sonido (mountSettingsPanel layout 'modal')
   │                                     plegado por defecto en móvil vertical, abierto en escritorio; recuerda la última pestaña (lastSection())
   └─ footer.pause-foot
      └─ button.pause-quit               «Salir de la partida» (rojo apagado, pequeño, el último) → paso de confirmación (§4.5)
```

### 4.3 Diseño visual
- Paleta: fondo `rgba(10,12,20,0.94)` (el `--mm-glass` del matchmaking), borde 1px con `color-mix(in srgb, var(--edge) 45%, transparent)`, halo `0 0 40px var(--glow)` muy suave, esquinas `--radius-lg`. **Fuera el morado.**
- Tipografía: `var(--display)` 800/900 para kicker, título y botones; `var(--body)` para el resto.
- `pause-resume`: botón ancho, alto ≥ 56 px, relleno con `--foil` de la mesa y texto `--ink` (mismo lenguaje que el botón jugar de Mesas), brillo que barre en bucle lento (solo `transform`).
- Botones rápidos: tarjetas cuadradas de 72-88 px de alto, icono de `src/ui/icons.js` (nada de emoji) arriba y texto abajo, estado activo con borde y fondo del acento. Que se vea a la vista qué está encendido (pantalla completa, sonido silenciado, vista del campo).
- Panel de ajustes en modal: **sustituye los emoji de `SECTIONS`** por iconos de `icons.js` **solo** si no afea la pantalla de Ajustes del menú; si cambias `SECTIONS`, revisa también `layout: 'screen'`. Interruptores, sliders y segmentados del `settingsPanel.css` se re-tematizan con el acento de la mesa **solo dentro de `.pause`** (variables CSS, sin duplicar el panel).
- Entrada: el panel sube 16 px y aparece (220 ms `--ease-out`); el velo funde. Salida: al revés, 160 ms. Solo `transform`/`opacity`.
- `prefers-reduced-motion`: sin brillos ni desplazamientos, solo fundido.

### 4.4 Comportamiento
- Abrir: `game.setPaused(true)`, `exitPointerLock()`, guardar el elemento con foco; foco al botón «Seguir jugando». **Trampa de foco** dentro del panel (Tab/Shift+Tab).
- Cerrar (X, «Seguir jugando», `Esc`, clic en el velo): `setPaused(false)`, `requestPointerLock()` en escritorio, devolver el foco. Mismo comportamiento de toggle de hoy (si ya está abierto, `Esc` cierra).
- Pantalla completa: refleja el estado real escuchando `fullscreenchange` (fuera el `setTimeout(100)` de hoy).
- Ver el campo: igual que hoy (`game.setOverview(!game.overview)` y cierra).
- Sonido: `settings.patch({ sound: { muted } })` (mismo que `toggleMute` de `main.js`); el icono cambia al momento.
- Modo Libre: Reiniciar hoyo y Cambiar de mapa con la lógica actual (`onRestartHole` / `onSelectMap`).
- En vivo, el aviso del reloj se actualiza cada 500 ms desde `game.deadlineTick`/`game.tick` (mismo cálculo que `waitLiveHole`); si no hay límite, no sale.
- `mountSettingsPanel(..., { onQuality: () => game.refreshQuality?.() })` igual que hoy. Llama a su `destroy()` al cerrar (hoy no se llama: fuga de suscripción).
- `gameGuard` (navegación con el juego abierto) sigue abriendo este menú.

### 4.5 Salir sin `confirm()`
Al pulsar «Salir de la partida», el pie se convierte (en el mismo panel, con animación corta) en una confirmación con texto según el modo, **escrito desde `pauseRules.js`** (función pura `quitWarning({ mode, entryFee, holesLeft })` con test):
- Modo Libre: «Saldrás al lobby. No pierdes nada.»
- Práctica contra bots: «La partida de práctica se pierde.»
- En vivo / torneo: «Si sales ahora abandonas: los hoyos que te faltan cuentan con el máximo de golpes y **la entrada de X € no se devuelve**.» (verifica en `stopLive` / `backend.tournaments.leave` y en la migración de `leave` que eso es lo que pasa; si no, escribe lo que pasa de verdad).
- Botones: «Seguir jugando» (primario, con el foco) y «Salir» (rojo). `Esc` cancela la confirmación.

### 4.6 Responsive
- Escritorio ≥ 900 px: tarjeta centrada `min(560px, 92vw)`, ajustes abiertos.
- Móvil vertical: **hoja inferior** pegada abajo (esquinas superiores redondeadas, asa visual arriba), `max-height: 92dvh` con scroll interno solo en la parte de ajustes; botón reanudar siempre visible sin scroll; `env(safe-area-inset-bottom)`.
- Móvil horizontal (≤ 500 px de alto): dos columnas (izquierda cabecera + reanudar + rápidos; derecha ajustes con scroll). Que no haga falta hacer scroll para reanudar.
- Áreas táctiles ≥ 44 px.

---

## 5. Pantalla de Resultado única → `ResultScreen`

### 5.1 Concepto
**«Podio de neón»**: la pantalla es una celebración de tu partida y un trampolín a la siguiente. Capas de fondo como el matchmaking (lámina de la mesa muy tenue + halo + partículas), con el color de la mesa jugada. Lo primero que ves es **tu veredicto**, enorme; lo segundo, **qué has ganado**; lo tercero, **por qué te merece la pena jugar otra**; y el botón de revancha es lo más llamativo de la pantalla.

Fondo: velo degradado (arriba 55 % negro, abajo 94 %) sobre el 3D congelado; si no hay juego detrás (reentrada en vivo), la lámina de la mesa (`.mm-bg` reutilizable: si puedes, extrae las capas de fondo del matchmaking a un componente compartido en vez de copiar CSS).

### 5.2 Estructura del estado `final` (orden de lectura = orden visual)
```
div.rs.rs--final.tier--<id>[role=dialog][aria-modal=true][aria-labelledby=rs-title]
├─ div.rs-bg                         lámina + halo + partículas; en victoria: rayos dorados girando + confeti (una vez)
├─ header.rs-hero
│  ├─ div.rs-medal                   medalla por puesto: 1.º oro (--m-gold), 2.º plata (--m-silver), 3.º bronce (--m-bronze),
│  │                                 resto: insignia neutra con el número. Entra con «golpe» (escala 0.6→1.08→1 + destello)
│  ├─ p.rs-kicker                    «VICTORIA» / «2.º PUESTO» / «PARTIDA DE PRÁCTICA» / «ENTRADA DEVUELTA»
│  ├─ h1#rs-title                    frase grande: «¡Has ganado!» / «A 1 golpe de la victoria» / «2.º de 4» …
│  └─ div.rs-prize                   victoria con premio: «+12,40 €» con contador que sube (count-up 900 ms) + sfx.coins
│                                    derrota: «Bote: 12,40 €» apagado + línea de «casi» (ver resultRules.nearMiss)
│                                    práctica: «Sin dinero en juego»; solo bots: «Te hemos devuelto la entrada»
├─ section.rs-podium                 top 3 en podio (2.º-1.º-3.º, alturas distintas) con avatar (seatAvatar), nombre y total;
│                                    tú resaltado con anillo del acento. Si no estás en el top 3, tu fila sale debajo, fija.
│  └─ details.rs-ranking             «Ver clasificación completa»: lista entera (jugadores reales con puesto y premio,
│                                    bots al final con etiqueta «bot · no cuenta para el premio»)
├─ section.rs-card                   tu tarjeta de golpes: una casilla por hoyo (golpes, par, color y etiqueta
│                                    Birdie/Par/Bogey… de resultRules.scoreLabel), total y «vs par» (E, −2, +3).
│                                    Si hubo desempate: casilla extra «Desempate · 0,84 m» y posición en él.
│                                    Si vienes de práctica: franja «Último hoyo: ¡Birdie!».
├─ section.rs-progress               XP ganada con contador + barra que se llena (y si subes de nivel: estallido «¡Nivel 7!»);
│                                    marco de prestigio desbloqueado (prestigeNote actual, rediseñado);
│                                    racha: «🔥 Racha de 2 victorias» (progress.state.streak) — con icono, no emoji, si hay icono;
│                                    recompensas pendientes: tarjeta brillante «Tienes 2 recompensas» + botón «Abrir» (§5.4).
│                                    Sin bloque de XP si recordOnce devolvió null.
├─ section.rs-next                   «Tu siguiente objetivo»: el reto/skin bloqueada más cercana (resultRules.nextGoal):
│                                    miniatura de la skin (las miniaturas ya existen: installThumbObserver / skinThumbs),
│                                    texto «Gana 1 partida más para desbloquear Racha», barra de progreso.
├─ footer.rs-actions                 (fijo abajo en móvil, siempre visible sin scroll)
│  ├─ button.rs-again.primary        «Revancha · 5 €» / «Revancha gratis»  — el más grande y brillante (pulso lento)
│  ├─ button.rs-tables.secondary     «Otra mesa» → go('tables')
│  └─ button.rs-exit.ghost           «Salir al lobby» (reclama recompensas pendientes al salir, como hoy)
└─ p.rs-legal                        «Bote 12,40 € · comisión 1,60 € · premio 10,80 € · los bots no cuentan»
```

### 5.3 Estados `hole` y `waiting` (mismo layout, menos bloques)
- **`hole`** (práctica entre hoyos y Modo Libre): `rs-hero` en tamaño medio con la etiqueta del hoyo (`¡Birdie!`, `Par`, `Bogey`, `¡Hoyo en uno!`; descalificado: «Fuera de tiempo · se apuntan N golpes») y `«3 golpes · par 4»`; `rs-card` con los hoyos jugados y los que faltan en gris; en práctica, clasificación provisional compacta; acciones:
  - Práctica: `Siguiente hoyo` (primario, Enter) — el último hoyo ya no pasa por aquí (decisión 2).
  - Modo Libre: `Siguiente hoyo (N)` (primario) · `Repetir hoyo` · `Elegir otro mapa` · `Salir al lobby`. Mismo `reuse: true` de hoy.
  - Hoyo en uno / albatros / eagle: celebración extra (destello + partículas doradas), que se note.
- **`waiting`** (en vivo, ya acabaste): `rs-kicker` «EN DIRECTO», título «Esperando a 2 jugadores», debajo sus avatares con un indicador «jugando» que late y, si hay reloj, «Quedan 34 s para que acabe el hoyo»; tu posición **provisional** («De momento vas 1.º», de `liveStandings`, marcada como provisional); `rs-card` con tus golpes; texto «Si alguien se desconecta, en menos de un minuto se le da por terminado. Si sales, el premio te llega igual al saldo.» (el de hoy); acción única `Salir al lobby` (sin Revancha hasta que haya resultado). Cuando cambia el estado del servidor, **se actualiza en el sitio**; al cerrarse la partida, transición animada a `final` (la medalla cae, el número de premio cuenta).

### 5.4 Lo que engancha a jugar otra (todo con datos reales, nada inventado)
Funciones puras en `src/ui/resultRules.js`, cada una con test:
- `verdict({ status, position, total, won, payout, entryFee, cancelled })` → `{ kicker, title, medal: 'gold'|'silver'|'bronze'|'none', tone: 'win'|'close'|'loss'|'practice'|'refund' }`.
- `nearMiss({ myTotal, winnerTotal, tiebreak })` → texto honesto del «casi»: «A 1 golpe de la victoria», «Perdiste el desempate por 0,32 m», o `null` si la diferencia es ≥ 4 golpes (entonces se anima de otra forma: «Tu mejor hoyo: ¡Birdie en el 2!»).
- `scoreLabel(strokes, par)` (mover la de `main.js` aquí; misma salida) y `scoreTone(strokes, par)` → `'ace'|'great'|'good'|'par'|'bad'|'worse'`.
- `cardSummary(holes)` → total, vs par (`'E'`, `'-2'`, `'+3'`), birdies, mejor hoyo (sustituye a `statsGrid`).
- `nextGoal(progress, skins)` → la skin bloqueada con mayor `progress.requirement(skin).ratio < 1` (desempate: la de menor `tier`), con `{ skinId, name, text, ratio }`; `null` si no hay. Excluye las de código secreto.
- `streakLine(streak)` → «Racha de N victorias» (N ≥ 2) / `null`.
- `againLabel(tier)` → «Revancha · 5 €» / «Revancha gratis» (formatea con el mismo `fmt` que el resto).
- Botón «Abrir» recompensas: llama a `claimRewards()` (que ya abre `showSkinReveal` y marca `claim`), y al volver repinta el bloque (ya sin pendientes). Si el usuario sale sin abrirlas, `Salir` las reclama como hoy.
- Revancha con Enter cuando el foco está en la pantalla; el foco inicial va a **Revancha** en el estado final (no a un botón destructivo). Doble clic protegido (`disabled` al primer clic, como hoy).

### 5.5 Diseño visual
- Mismos tokens que el matchmaking (`--mm-*` / `.tier--<id>`), medallas con los degradados metálicos de `:root` (`--m-gold`, `--m-silver`, `--m-bronze`), dinero en `--pos` (#10b981) y oro `#ffd03b` (el `--a-gold` del login) para celebraciones.
- Título con degradado de texto blanco→acento y sombra luminosa (como `.mm-title`); números en `var(--display)` 900 con `font-variant-numeric: tabular-nums`.
- Coreografía de entrada del estado `final` (total ≤ 1,6 s, saltable con cualquier clic/tecla que solo adelanta animaciones):
  1. velo y fondo (0-200 ms) · 2. medalla con golpe (200-550) · 3. kicker + título (450-750) · 4. premio con count-up (700-1600) · 5. podio sube columna a columna (800-1200) · 6. tarjeta, progreso y objetivo aparecen escalonados de 60 ms · 7. acciones (desde 900 ms, para que nunca haya que esperar a poder pulsar).
- Victoria: rayos (`.rays` actual mejorado) + confeti de 40-60 piezas con CSS (`transform` y `opacity`), una sola vez. Derrota: sin confeti, tono frío pero con energía en el bloque «siguiente objetivo» y en la revancha.
- Sonido: `sfx.endJingle(won, position)` al aparecer la medalla; `sfx.coins()` al empezar el count-up si hay premio; nada más (no saturar).
- Accesibilidad: `role="dialog"`, `aria-modal`, `aria-labelledby`; el veredicto y el premio en una región `aria-live="polite"` (en `waiting` se anuncia cuando cambia quién falta); contraste AA en todo el texto; nunca depender solo del color (cada casilla lleva número y etiqueta); `prefers-reduced-motion` = sin confeti, sin count-up (número final directo), sin rayos.
- Rendimiento: solo `transform`/`opacity` en `@keyframes`, sin `backdrop-filter`, animaciones infinitas pausadas con `html.doc-hidden` (como el matchmaking), y **el render 3D de detrás pausado o a mínimo** mientras se ve el resultado (comprueba qué hace hoy el juego al terminar el hoyo; si sigue dibujando a 60 fps, para el bucle o baja a lo mínimo y vuelve al reanudar/hoyo siguiente — sin romper F3, que reutiliza el juego).

### 5.6 Responsive
- Escritorio ≥ 1000 px: dos columnas. Izquierda: héroe (medalla, título, premio) + podio. Derecha: tarjeta de golpes, progreso, objetivo. Acciones abajo a lo ancho. Todo visible **sin scroll** en 1280×720.
- Móvil vertical: una columna; héroe compacto arriba; `rs-actions` **fijo abajo** con `env(safe-area-inset-bottom)` y degradado detrás; el contenido hace scroll por debajo. Revancha visible siempre sin scroll en 390×844 y 360×740.
- Móvil horizontal (≤ 500 px de alto): dos columnas como escritorio pero más densas; podio en fila.

---

## 6. Archivos que tocas (y ninguno más sin decirlo)
- Nuevos: `src/ui/resultScreen.js`, `src/ui/resultScreen.css`, `src/ui/resultRules.js`, `src/ui/pauseMenu.js`, `src/ui/pauseMenu.css`, `src/ui/pauseRules.js`, `src/screens/texts/results.js`, `src/screens/texts/pause.js`.
- Modificados: `src/main.js` (llamadas y borrado de lo muerto), `src/style.css` (borrar CSS muerto), `src/ui/settingsPanel.js` / `settingsPanel.css` (solo re-tematizado por variables y, si procede, iconos), `tests/live-results-overlay.test.js` (nombre nuevo, mismo invariante).
- Si extraes el fondo del matchmaking a un componente compartido: `src/ui/matchmakingView.js` y su CSS, sin cambiar cómo se ve el matchmaking.
- **No** toques lógica de servidor, migraciones, `GolfGame.js` (salvo, si hace falta, un método mínimo para pausar el render al ver el resultado), torneos ni wallet.

---

## 7. Plan de trabajo
1. **Documento de diseño** `02-DOCS/wiki/ftd/pantallas-partida-rediseno.md` (frontmatter como los otros FTD: author, branch, status, date). Contenido: concepto, paleta, estructura de las dos pantallas, mapa «pieza A-G → estado del ResultScreen», lista de archivos, checklist. **Enséñamelo resumido y espera mi OK** antes de escribir código (mismo flujo que la pantalla de entrada).
2. `resultRules.js` + `pauseRules.js` con sus tests primero (TDD: rojo → verde).
3. `pauseMenu.js` + CSS; enchufarlo en `openSettingsMenu` (o sustituirlo). Borrar CSS muerto del modal.
4. `resultScreen.js` + CSS con los tres estados; enchufar por orden: Modo Libre (G) → práctica entre hoyos (A) → final de práctica (D vía `showResults`, quitando «Ver resultado» y C) → en vivo (`showLiveResults`: E, F y D) → aviso de desempate (B, solo restyling).
5. Borrar funciones y CSS muertos; `grep` de cada selector/función borrada en `src/` y `tests/`.
6. Tests y build; actualizar el FTD con evidencias reales (salidas observadas, no supuestas).
7. Commit(s) en `la-chaqueta-bionica` con el estilo de mensajes del repo (emoji + tipo(ámbito): …, en español). Push a `origin la-chaqueta-bionica`. Sin PR salvo que lo pida.

---

## 8. Tests que tienen que existir (con `node --test`, en `tests/`)
- `tests/result-rules.test.js`: `verdict` (ganas con premio, 2.º, 3.º, 4.º, práctica, solo bots/cancelada, reentrada sin `gained`), `nearMiss` (1 golpe, empate perdido en desempate con metros, diferencia grande → null), `scoreLabel`/`scoreTone` (hoyo en uno, albatros, eagle, birdie, par, bogey, doble, +3), `cardSummary` (E, negativo, positivo, mejor hoyo), `nextGoal` (elige el ratio más alto < 1, ignora código secreto, null si todo desbloqueado), `streakLine`, `againLabel` (gratis y con precio).
- `tests/pause-rules.test.js`: `quitWarning` para Modo Libre, práctica y en vivo con entrada.
- `tests/live-results-overlay.test.js`: mismo invariante con la función nueva (stopLive antes de pintar el resultado y nunca después).
- Test de fuente (como los de layout existentes, leyendo el texto de los ficheros): en `main.js` ya no existen `showEndOverlay`, `showTiebreakResult`, `showRoundWait`, `screen results` ni `confirm(`; hay **un único** punto que pinta el resultado (`showResultScreen` o el nombre que elijas) y lo usan práctica, vivo y Modo Libre.
- Test de CSS (como el de `tests/matchmaking.test.js` sobre `@keyframes`): en `resultScreen.css` y `pauseMenu.css` las animaciones solo usan `transform`/`opacity`, no hay `backdrop-filter`, hay bloque `prefers-reduced-motion` y las infinitas se pausan con `html.doc-hidden`.
- Todos los textos usados existen en `texts/results.js` / `texts/pause.js` (en Node, `t()` lanza si falta una clave: basta con renderizar el modelo de cada estado en un test con las reglas puras).

`pnpm test` y `pnpm run build` en verde. Pega en el FTD el número real de tests que pasan.

---

## 9. Verificación
**No abras el navegador para verificar** (lo hace el dueño). Al final déjame en el FTD y en tu último mensaje una **lista de comprobaciones** concreta para que yo la haga en escritorio (1280×720 y 1920×1080), móvil vertical (390×844, 360×740) y horizontal (844×390):
- Pausa: abrir con Esc y con el botón; reanudar con Enter/Esc/X/velo; pantalla completa refleja el estado; sonido on/off; ver el campo; en vivo el aviso del reloj cuenta; Salir pide confirmación con el texto correcto en cada modo; la pantalla de Ajustes del menú sigue igual de bien.
- Resultado: Modo Libre (embocar, repetir, siguiente, mapa, lobby) · práctica (entre hoyos, último hoyo directo al final, empate + desempate con distancias dentro del final) · en vivo (esperando con quién falta → transición en el sitio a final; ganar con count-up y monedas; perder con «a N golpes»; solo bots con entrada devuelta; recargar la página con la partida acabada y ver la **misma** pantalla sin XP duplicada) · recompensas: botón Abrir y salir sin abrir · revancha con y sin saldo · reducir movimiento activado.
- Que en ningún tamaño haya que hacer scroll para ver Revancha ni Seguir jugando.

---

## 10. Cierre
Resúmeme en pocas líneas: qué pantallas había, cuál queda, qué funciones y CSS se borraron, qué decidiste donde este prompt te dejaba margen, y qué queda pendiente (la lista de comprobaciones del §9).
