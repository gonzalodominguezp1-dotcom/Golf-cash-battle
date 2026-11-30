---
author: claude
branch: la-chaqueta-bionica-tarea-09-pantallas
status: in-progress
date: 2026-11-28
---

# Pantallas de partida: menú de pausa y resultado único (diseño)

Documento para los trabajadores que implementan la tarea 9. La fuente es
`02-DOCS/raw/prompts-2026-11-24/09-pantallas-partida-ajustes-resultado.md` (en adelante, «el prompt»). Aquí se
corrige su inventario con el código real (base `6bbf2a1`, con las tareas 2 y 6 ya mezcladas) y se cierra cada punto
donde el prompt deja margen. Formato de cada decisión: **Decisión** + una línea de por qué.

Línea base observada: `pnpm test` → 1453/1453 en verde (2026-11-28, antes de tocar nada).

---

## 0. Inventario verificado (§2 del prompt contra el código)

Todo se ha desplazado unas +17/+22 líneas en `src/main.js` (2068 líneas hoy). `src/style.css` (3087) casi no se ha
movido.

### 0.1 Pausa

| Pieza | Prompt | Real | Nota |
|---|---|---|---|
| `gameGuard = () => { openSettingsMenu(); return true; }` | — | `main.js:602` | dentro de `playScreen` (`main.js:485`) |
| `openSettingsMenu()` | ~586-704 | `main.js:603-721` | overlay `.overlay.in-game-settings-overlay`; `confirm()` en `main.js:691` |
| `mountSettingsPanel(..., { layout: 'modal' })` | — | `main.js:669` | **nunca se llama a su `destroy()`**: fuga confirmada (`settingsPanel.js:245-251`) |
| Pantalla completa con `setTimeout(100)` | — | `main.js:671-682` | |
| Comprobaciones de «pausa abierta» por clase | — | `main.js:597` (clic en el canvas) y `main.js:825` (tecla R) | buscan `.in-game-settings-overlay`: hay que cambiarlas |
| CSS del modal | ~2211-2370 | `style.css:2210-2370` | `backdrop-filter: blur(8px)` en `:2214`; el morado está en el bloque |

**No estaba en el inventario:** hay **otro `confirm()` nativo** en `backGuard()` (`main.js:180`, «¿Seguro que
quieres salir de la partida en vivo? Cuenta como abandono.»). Salta con «atrás» del navegador cuando hay partida en
vivo sin acabar y no hay `gameGuard` (entre la sala y el primer hoyo, o con la espera de ronda abierta). El test de
fuente del §8 («no hay `confirm(` en `main.js`») obliga a quitarlo también. Ver §3.6.

### 0.2 Piezas de resultado

| Pieza | Función (prompt → real) | Nota |
|---|---|---|
| A | `showHoleResult()` ~909 → `main.js:926` | llamada desde `playHole` `onDone` (`main.js:895`) |
| B | `afterLastHole()` ~935 → `main.js:952`; `liveTiebreak()` ~1496 → `main.js:1518` | la cuenta atrás de 5 s en vivo es `setTimeout(play, 5000)` (`main.js:1565`) |
| C | `showTiebreakResult()` ~999 → `main.js:1016` | llamada desde `playTiebreak` (`:1000`, con 1400 ms de banner) y `simulateTiebreak` (`:1013`) |
| D | `showEndOverlay()` ~1057 → `main.js:1074`; `showResults()` ~1018 → `main.js:1035`; `showLiveResults()` ~1586 → `main.js:1608` | |
| E | rama sin `gained` de `showLiveResults` → `main.js:1648-1684` | `main.screen.results` en `:1663`; usa `paintLive` (`:252`) y `lobbyButton()` (`:1672`) |
| F | `showRoundWait()` ~1478 → `main.js:1500` | llamada desde `decideAfterRound` (`:1482`) |
| G | `showFreePlayHoleResult()` ~1734 → `main.js:1756` | `export`, pero nadie lo importa fuera de `main.js` (grep §7) |

**No estaba en el inventario y se queda igual:** el panel `.live-wait` de `waitLiveHole()` (`main.js:1401-1440`,
CSS `style.css:1771-1791`). Es la espera **dentro** de un hoyo en vivo (antes del paso automático), no una pantalla
de resultado. Tocarlo rompería «en vivo no hay marcador entre hoyos».

### 0.3 Ayudantes

| Ayudante | Prompt → real | Destino |
|---|---|---|
| `scoreLabel()` | ~884 → `main.js:901` | se mueve a `resultRules.js`; también lo usa `onCup` (`main.js:758`) |
| `standingsTable()` | ~890 → `main.js:907` | se borra |
| `holeHeader()` | ~904 → `main.js:921` | se borra |
| `statsGrid()` | ~1093 → `main.js:1110` | se borra (lo sustituye `cardSummary`) |
| `prestigeNote()` | ~358 → `main.js:375` | se borra; la lógica pasa a `resultRules.prestigeUnlocked` |
| `claimRewards()` | ~1045 → `main.js:1062` | se queda (también lo usa `ctx.actions.claimRewards`, `main.js:1974`) |
| `recordOnce()` | ~1548 → `main.js:1570` | se extrae a `matchClose.js` con la misma clave y formato (ronda 1) |
| `liveRanking()` | ~1575 → `main.js:1597` | se queda igual |
| `seatAvatar()` | ~156 → `main.js:156` | se queda |
| `coin()`, `fmt()` | — | no están en `main.js`: `src/screens/shared.js:11-12`, importados en `main.js:45` |

### 0.4 CSS

| Bloque | Prompt | Real |
|---|---|---|
| `.tiebreak-card`, `.vs` | — | `style.css:1688-1690` |
| `.standings` | ~1688 | `style.css:1692-1703` |
| `.results`, `.trophy`, `.rays`, `.xp-card`, `.stats-grid` | ~1688-1745 | `style.css:1705-1744` (incluye `.scene`, `.rewards .xp-card` y `@keyframes grow/scene-in/trophy/rays`) |
| `.freeplay-result-*`, `.freeplay-stats-box`, `.freeplay-actions` | ~2670 | `style.css:2669-2746` |
| `.end-card`, `.reward-note`, `@keyframes pulse-dot`, `.prestige-note i` | ~2763 | `style.css:2747-2751` y `:2763` |

### 0.5 Invariantes del §2.3, comprobados

- **`stopLive` antes de pintar.** `stopLive()` (`main.js:1147`) quita `.overlay` en `:1151`. En `showLiveResults`, rama
  con `gained`: `stopLive()` en `:1633` y `showEndOverlay(` en `:1634`. En la rama sin `gained` con la partida cerrada,
  hoy se pinta **primero** (`paintLive`, `:1676`) y se llama a `stopLive()` **después** (`:1677`); no se rompe porque E
  es un `main`, no un `.overlay`. Test vigente: `tests/live-results-overlay.test.js`.
- **`recordOnce`** (`main.js:1570-1594`): clave `gcb.tournaments.recorded`, máximo 50 ids, `null` si ya estaba.
- **`progress.recordMatch`**: práctica en `showResults` (`main.js:1044`); en vivo solo dentro de `recordOnce`, y este
  solo con `!open` (`main.js:1627-1628`). Cierto.
- **Final:** `enterFinale()` + `sfx.endJingle(won, position)` en `main.js:1106-1107`; `sfx.coins()` en `:1645` solo en
  vivo con victoria. `leaveFinale()` en `goHome` (`screens/playLifecycle.js:6`) y en `leavePlay` (`main.js:1983`).
- **Recompensas al salir:** no las reclama `goHome`: las reclama la pantalla de llegada (`screens/hub.js:254,265` y
  `screens/tables.js:100` llaman a `ctx.actions.claimRewards()`). «Salir» y «Otra mesa» siguen reclamando sin cambios.
- **F3:** `nextToPrepare` + `prepareNextHole` en `playHole` `onDone` (`main.js:890-891`) y en `afterLastHole`
  (`:973-974`); `waitNextHole()` en `showHoleResult` (`:943`) y en `afterLastHole` (`:980`). `prepareNext`
  (`GolfGame.js:465`) no depende del bucle de dibujo.
- **Sin marcador entre hoyos en vivo:** `LIVE_NEXT_MS = 1500` (`main.js:1135`), `finishLiveHole` (`:1443-1462`).
- **Abandono.** `stopLive` llama a `backend.tournaments.leave(live.match)` (`main.js:1163`) si `!live.finished`.
  `TournamentService.leave` → RPC `leave_tournament` (`src/match/TournamentService.js:83`). Versión vigente:
  `supabase/migrations/20261105120000_temple_online.sql:133-160`:
  - con la partida ya empezada (`started_at` no nulo): rellena **todos los hoyos que faltan, incluido el que juegas**,
    con el máximo de golpes (`_max_tail`), marca `finished_at` y **no devuelve la entrada**;
  - si el servidor ya te da por terminado (`finished_at` no nulo) o la partida no está `open`: no hace nada (sales sin
    coste). **Jugar todos los hoyos no pone `finished_at`**: `_record_timed_hole`
    (`20261020170000_hole_timer.sql`) solo lo hace al guardar el desempate;
  - con todos los hoyos jugados y `finished_at` vacío (esperando a los demás): tu total no cambia, pero pone
    `finished_at`, y desde entonces `_record_timed_hole` rechaza tu desempate (`match_closed`). **Salir en esa espera es
    renunciar al desempate**;
  - en el desempate (ronda completa, sin distancia): `_max_tail` no añade nada, pero tu desempate queda nulo y el
    reparto lo ordena como `coalesce(tiebreak, 1e6)` (`:121`): **pierdes el desempate**;
  - antes de empezar (`started_at` nulo, solo en la sala): devuelve la entrada. No aplica a la pausa.

  Texto real de `quitWarning` para «en vivo» (sustituye al del prompt, que era correcto pero incompleto):
  - faltan hoyos: «Si sales ahora abandonas: este hoyo y los que te faltan cuentan con el máximo de golpes. La entrada
    de {fee} no se devuelve.»
  - en el desempate: «Si sales ahora pierdes el desempate. La entrada de {fee} no se devuelve.»
  - este hoyo ya enviado, ronda completa y partida terminada: ver `quitWarning` en el §6.3.
- **El reloj no se para con la pausa.** `GolfGame.#frame` (`GolfGame.js:2014-2037`) sigue sumando `tick` con
  `paused = true` y los bots siguen jugando (`#tickBots`). Pasa en vivo **y en práctica** (el límite arranca cuando
  emboca el primero, `deadlineTick`, `GolfGame.js:900`). Ver §3.4.
- **El juego sigue dibujando a 60 fps tras embocar.** `setAnimationLoop` solo se para en `dispose()` y en `load()`
  (`GolfGame.js:277-279`, `:1056`). Ver §3.8.

### 0.6 Tokens de CSS que existen de verdad

| Token | Dónde | Ojo |
|---|---|---|
| `--mm-a`, `--mm-g`, `--mm-foil`, `--mm-ink`, `--mm-hot`, `--mm-stripes`, `--mm-glass` | `style.css:831-837`, **solo en `.screen.mm`** | no existen fuera de la sala: hay que redefinirlos. `--mm-glass` vale `rgba(10,12,20,0.9)`, no 0.94 |
| `.tier--bronze/silver/gold/diamond/emerald` (`--foil/--edge/--glow/--ink/--holo`) | `style.css:2378-2397` | |
| `.tier--practice` (solo `--edge`, `--glow`) | `style.css:828` | sin `--foil`: práctica usa además `.rarity-uncommon` (`:2405`) vía `tierFoilClass` (`matchmakingRules.js:54`) |
| `--m-gold`, `--m-silver`, `--m-bronze` | `style.css:35-37` (`:root`) | |
| `--a-gold` (`#ffd03b`) | `src/ui/authScreen.css:7`, **solo en `.auth-screen`** | no existe aquí: se define `--rs-gold: #ffd03b` |
| `--pos` (`#10b981`), `--radius-lg`, `--display`, `--body`, `--ease-out` | `style.css:23-30` (`:root`) | |
| `--sp-gold`, `--sp-on` | `src/ui/settingsPanel.css:5` (en `.sp`) | son las variables que se re-tematizan dentro de la pausa |

Trampa: `style.css:2453-2456` y `:2486` ponen `animation-delay`/`animation-duration` en `.tier--<id>::before` y
`::after`, y `:415-430` estilan `.tier--<id> .play`. **El elemento que lleva `.tier--<id>` no usa `::before` ni
`::after`, y ningún hijo se llama `.play`.**

---

## 1. Concepto

- **Pausa: «vestuario del caddie».** Una hoja de cristal oscuro con el acento de la mesa. Arriba: dónde estás (kicker
  «PAUSA», hoyo y chips). En medio y lo más grande: «Seguir jugando». Debajo, accesos rápidos grandes con estado
  visible. Al fondo, los ajustes y, lo último y discreto, «Salir de la partida».
- **Resultado: «podio de neón».** Una sola capa a pantalla completa, con tres estados del mismo layout (`hole`,
  `waiting`, `final`). Orden de lectura: tu veredicto → lo que has ganado → por qué jugar otra → Revancha.
- Las dos son capas propias (`.pause`, `.rs`), **no** `.overlay`. **Decisión:** así ni `stopLive()` ni los
  `app.querySelector('.overlay')?.remove()` repartidos por `main.js` (8 sitios) las borran sin querer, y el manejador
  global de Enter/Esc (`main.js:258-272`) no pulsa su primer botón a ciegas.

## 2. Paleta y tokens

Ningún token nuevo en `:root`. Cada componente define los suyos en su raíz a partir de los de la mesa, igual que
`.screen.mm`:

```css
.pause, .rs {
  --x-a: var(--edge, #6dffb5);                       /* acento (texto, bordes, anillos) */
  --x-g: var(--glow, rgba(16, 185, 129, 0.55));      /* halo */
  --x-foil: var(--foil, linear-gradient(135deg, #0c4a24, #2fb865 34%, #0a3d1d));
  --x-ink: var(--ink, #03210e);                      /* texto sobre la lámina */
  --x-glass: rgba(10, 12, 20, 0.94);
  --x-gold: #ffd03b;                                 /* celebración (valor de --a-gold) */
  --x-money: var(--pos);                             /* dinero */
}
```

(`--x-` se escribe `--pz-` en `pauseMenu.css` y `--rs-` en `resultScreen.css`.) Clases en la raíz:
`tier--${tier.id} ${tierFoilClass(tier.id)}`. Modo Libre usa `tier--practice rarity-uncommon`.

- Fondo de la tarjeta: `--x-glass`; borde 1px `color-mix(in srgb, var(--x-a) 45%, transparent)`; halo
  `0 0 40px var(--x-g)` a opacidad baja; esquinas `--radius-lg`. Fuera el morado `#251257 → #160a38`.
- Botón principal (Seguir jugando, Revancha, Siguiente hoyo): fondo `--x-foil`, texto `--x-ink`, como el botón jugar
  de Mesas.
- Medallas: `--m-gold`, `--m-silver`, `--m-bronze`; resto, insignia neutra (`--panel-2`) con el número.
- Tipografía: `var(--display)` 800/900 para kicker, títulos, números y botones (`font-variant-numeric:
  tabular-nums`); `var(--body)` para el resto.
- Velo sobre el 3D: degradado `rgba(0,0,0,.55)` arriba → `rgba(0,0,0,.94)` abajo. Sin `backdrop-filter`.
- **Decisión:** no se extrae `.mm-bg` a un componente compartido. `.rs-bg` repite 3 capas (lámina, halo, 8
  partículas, ~25 líneas) con sus propios tokens. Extraerlo obliga a sacar los `--mm-*` de `.screen.mm` y a tocar
  `matchmakingView.js`, una pantalla ya validada a ojo por el dueño; 25 líneas no justifican ese riesgo.

---

## 3. Menú de pausa

### 3.1 Estructura

```
div.pause.tier--<id>.<foilClass>[role=dialog][aria-modal=true][aria-labelledby=pause-title]   position:fixed; inset:0; z-index:100
├─ div.pause-scrim                         velo rgba (sin backdrop-filter); clic = Seguir jugando
└─ section.pause-panel                     tarjeta centrada (≥900px) / hoja inferior (vertical) / 2 columnas (≤500px alto)
   ├─ span.pause-grip                      asa visual, solo hoja inferior (aria-hidden)
   ├─ header.pause-head
   │  ├─ span.pause-kicker                 t('pause.kicker') «PAUSA», sobre la lámina
   │  ├─ h2#pause-title                    pauseTitle(): «Hoyo 2 de 3» · «Desempate» · «Modo Libre · Hoyo 7»
   │  ├─ ul.pause-context                  pauseChips(): Par 3 · 2 golpes · <campo> · <mesa> (con coin + fmt)
   │  └─ button.pause-close                icon('close'), aria-label t('pause.closeLabel')
   ├─ p.pause-clock (sin aria-live)        solo con reloj en marcha (§3.4)
   ├─ button.pause-resume                  t('pause.resume') «Seguir jugando», ≥56px, foco inicial
   ├─ div.pause-quick                      rejilla de botones con aria-pressed
   │    Pantalla completa · Ver el campo · Sonido  (+ Modo Libre: Reiniciar hoyo · Cambiar de mapa)
   ├─ details.pause-settings[open?]        summary t('pause.settings'); dentro div.pause-sp-host ← mountSettingsPanel(layout:'modal')
   └─ footer.pause-foot                    estado normal: button.pause-quit «Salir de la partida»
                                           estado confirmación (.is-confirm): p.pause-warn + [Seguir jugando] [Salir]
```

- **Decisión:** la pausa no lleva `.overlay` (ver §1) y gestiona sus teclas con un `keydown` en `window` en **fase de
  captura** que hace `stopPropagation()` de Esc/Enter/Tab. Así la tecla Esc no llega a `GolfGame.#onKeyDown`
  (`GolfGame.js:1870-1878`), que si no reabriría el menú en el mismo pulso.
- **Decisión:** Enter dentro de `.sp` no se toca (las flechas y Enter son del control con foco, igual que hoy en
  `main.js:263`).
- **Decisión:** el botón de pantalla completa no se pinta si `document.fullscreenEnabled` es falso (iPhone Safari);
  un botón que no hace nada confunde.
- **Decisión:** «Ver el campo» se pinta siempre y al pulsarlo cierra la pausa, como hoy (`main.js:684-688`).
- **Decisión:** «Sonido» usa `settings.patch({ sound: { muted } })` (lo mismo que `toggleMute`, `main.js:137`); el
  estado se lee y se escucha con `settings.subscribe`, y la suscripción se suelta al cerrar.
- **Decisión:** `<details>` abierto por defecto si `matchMedia('(min-width: 900px)')`, cerrado en vertical. En
  horizontal ≤500 px de alto va abierto en la columna derecha. La pestaña recordada es `lastSection()`.
- **Decisión:** no se cambian los emoji de `SECTIONS` (`settingsPanel.js:10-13`). La tarea 7 edita ese archivo en
  paralelo y la pantalla de Ajustes del menú usa los mismos datos. Re-tematizar basta: dentro de `.pause .sp` se
  sobrescriben `--sp-gold: var(--pz-a)` y `--sp-on: var(--pz-a)`, y `.pause .sp-seg button.on` toma el acento. Todo
  vive en `pauseMenu.css` y **no se toca ni `settingsPanel.js` ni `settingsPanel.css`**.

### 3.2 Comportamiento

- Abrir (Esc, botón del HUD, `gameGuard`): `game.setPaused(true)`, `exitPointerLock()`, guarda
  `document.activeElement`, foco a «Seguir jugando», trampa de foco con Tab/Shift+Tab dentro de `.pause-panel`.
- Si ya está abierto, la misma entrada lo cierra (el toggle de hoy). Cerrar (X, Seguir jugando, Esc, Enter fuera de
  `.sp`, clic en el velo): `setPaused(false)`, `requestPointerLock()` solo si `!matchMedia('(pointer: coarse)')`,
  devuelve el foco, llama a `panel.destroy()` y suelta el intervalo y las suscripciones.
- Pantalla completa: escucha `fullscreenchange` (fuera el `setTimeout(100)`). El texto es siempre «Pantalla
  completa»; el estado lo dice `aria-pressed`.
- Durante los 160 ms del cierre, la capa sigue tapando el juego pero ignora los clics.
- **Decisión:** con un aviso (`.overlay`) a la vista no se abre la pausa, ni con Esc, ni con el botón, ni con
  «atrás». Los avisos se enseñan con `layers.showNotice`, que cierra la pausa. Enter y Esc son solo del aviso
  (`overlayKey` en `keys.js`): antes, el Esc que lo cerraba abría la pausa en el mismo pulso.
- Modo Libre: «Reiniciar hoyo» y «Cambiar de mapa» con la lógica de hoy (`main.js:699-718`), sacada a dos funciones
  locales de `playScreen` para no duplicarla con los botones del HUD (`:809-820`) y la tecla R (`:823-834`).
- **Decisión:** la pausa se cierra sola (sin `requestPointerLock`) cuando el hoyo termina con ella abierta. En vivo
  el reloj sigue y `onTimeUp` puede acabar el hoyo; hoy el modal queda encima de la espera. Se hace en `finish()`
  (`main.js:584`).
- Las comprobaciones `view.querySelector('.in-game-settings-overlay')` (`main.js:597`, `:825`) pasan a
  `pauseView?.isOpen`.

### 3.3 Salir sin `confirm()`

«Salir de la partida» pone `.pause-foot.is-confirm`. El pie cambia en el sitio con un fundido de 160 ms:
- `p.pause-warn` con el texto de `quitWarning(...)`;
- «Seguir jugando» (primario y con el foco) y «Salir» (`.danger`).

Esc cancela la confirmación y no cierra la pausa. «Salir» hace lo de hoy: `game.dispose(); goHome()`. En vivo,
`goHome` → `stopLive` → `leave`.

`quitWarning({ mode, entryFee, holesLeft, tiebreak })` en `pauseRules.js`:

| Caso | Texto |
|---|---|
| `mode: 'free'` | «Saldrás al lobby. No pierdes nada.» |
| `mode: 'practice'`, `entryFee: 0` | «La partida de práctica se pierde.» |
| `mode: 'practice'`, `entryFee > 0` (mesa de pago local, sin servidor) | «La partida se pierde y la entrada de {fee} no se devuelve.» (`MatchService.join` cobra en `:77` y solo `cancel` devuelve) |
| `mode: 'live'`, `holesLeft > 0` | ver §0.5 |
| `mode: 'live'`, desempate | ver §0.5 |

Los datos salen de `holePlace` (local) y `livePlace` (en vivo): índice real del hoyo a la vista y si ya está
enviado. La pausa los recibe por el parámetro `place` de `playScreen`. «Atrás», navegar y la espera usan los mismos.
El texto del desempate solo sale con `tiebreak`.

### 3.4 Aviso del reloj

**Decisión:** el aviso sale en vivo **y en práctica**, siempre que `game.deadlineTick != null`. En las dos el reloj
sigue con la pausa (§0.5), y callarlo en práctica sería engañar.

Textos:
- en vivo: «La partida sigue en directo: el reloj del hoyo no se para · quedan {s} s»;
- en práctica: «Los rivales siguen jugando: el reloj no se para · quedan {s} s».

Se calcula cada 500 ms con `Math.max(0, Math.ceil((g.deadlineTick - g.tick) / 120))`, la misma fórmula que
`waitLiveHole` (`main.js:1418`). Sin límite, el aviso no sale.

### 3.5 Responsive

- ≥900 px: tarjeta centrada `min(560px, 92vw)`, ajustes abiertos.
- Vertical (<900 px y alto >500 px): hoja inferior, esquinas de arriba redondeadas, `max-height: 92dvh`. Cabecera,
  Seguir jugando y rápidos fijos; solo `.pause-settings` hace scroll. Padding inferior
  `env(safe-area-inset-bottom)`.
- Horizontal (`max-height: 500px`): `grid-template-columns: 1fr 1fr`. A la izquierda cabecera, reanudar y rápidos; a
  la derecha, ajustes con scroll.
- Áreas táctiles de 44 px o más.
- Entrada: el panel sube 16 px y aparece (220 ms, `--ease-out`). Salida: 160 ms al revés. Solo `transform`/`opacity`.
  Con `prefers-reduced-motion`, solo fundido.

### 3.6 «Atrás» del navegador sin `confirm()`

**Decisión:** `pauseMenu.js` exporta también `openQuitConfirm(root, { text, tier, onQuit })`, el mismo pie de
confirmación en una tarjeta suelta (`.pause.is-standalone`), con el foco en «Seguir jugando».

Con un resultado a la vista, «atrás» hace lo mismo que su salida:
- `waiting` con la ronda abierta: pregunta. Salir renuncia al posible desempate (§0.5);
- `waiting` con la ronda cerrada o cerrándose: sale sin preguntar;
- `hole` de práctica o mesa local: pregunta con `quitWarning`. En Modo Libre sale sin preguntar;
- `final`: sale sin preguntar;
- con una acción en marcha (revancha, recompensas): no hace nada.

---

## 4. ResultScreen

### 4.1 Estructura común

```
div.rs.rs--<state>.tier--<id>.<foilClass>[role=dialog][aria-modal=true][aria-labelledby=rs-title]   fixed; inset:0; z-index:9
├─ div.rs-bg[aria-hidden]       .rs-veil (degradado sobre el 3D) | .rs-foil + .rs-glow + .rs-parts (sin juego detrás)
│                               victoria: .rs-rays + .rs-confetti (48 piezas, una vez)
├─ div.rs-scroll                contenido que hace scroll en móvil (padding-bottom = alto de .rs-actions)
│  ├─ p.rs-live[aria-live=polite]   oculta: veredicto + importe final, o quién falta (ni el reloj ni el contador)
│  ├─ header.rs-hero
│  │  ├─ div.rs-medal.rs-medal--gold|silver|bronze|none   número del puesto dentro
│  │  ├─ p.rs-kicker
│  │  ├─ h1#rs-title
│  │  └─ div.rs-prize            count-up / bote apagado + línea de «casi» / «Sin dinero en juego» / «Te hemos devuelto la entrada»
│  ├─ section.rs-podium          top 3 (orden visual 2-1-3) con avatarHtml + nombre + total; tu fila fija debajo si no estás
│  │  └─ details.rs-ranking      «Ver clasificación completa»: humanos con puesto y premio; bots al final con etiqueta
│  ├─ section.rs-card            una casilla por hoyo (golpes, par, tono, etiqueta) · total · vs par · [desempate] · [último hoyo]
│  ├─ section.rs-progress        XP (+count-up, barra scaleX) · nivel · marco · racha · recompensas [Abrir] | «XP ya sumada»
│  └─ section.rs-next            miniatura de skin (ball(skin, 56), data-skin-id) · texto · barra
├─ footer.rs-actions            fijo abajo en móvil
└─ p.rs-legal                    legalLine()
```

- **Decisión:** `z-index: 9`, por encima del HUD (máximo 7, `style.css:1377-1660`) y por debajo de `.overlay` (10).
  Así `retryMsg`, `alertMsg`, `showBlocked` y el aviso B siempre quedan delante, sin tener que cerrar el resultado.
  `showSkinReveal` (1100) y el tutorial (1050) también quedan delante.
- **Decisión:** teclas con `keydown` en `window` en captura, mientras está montada:
  - Enter pulsa el botón principal si el foco no está en otro botón;
  - Esc se para y no hace nada, para no abrir la pausa del juego de detrás;
  - Espacio no llega nunca al juego y sigue pulsando el botón con foco;
  - una tecla mantenida (`e.repeat`) se ignora siempre, también sobre un botón, donde el navegador generaría el clic;
  - con una capa encima (`.sr-root`, `.overlay`, tutorial, pausa o `alertdialog`) no actúa ni frena ninguna tecla, y
    sus botones tampoco responden;
  - con una acción en marcha no ejecuta otra ni frena Enter o Esc. Espacio sí se para.
- **Decisión:** el foco inicial va al botón principal (Revancha en `final`, Siguiente hoyo en `hole`). En `waiting`
  no hay botón principal: el foco va a la propia pantalla (§4.4). Los botones de acción **no responden durante los primeros 900 ms** (400 ms con movimiento reducido),
  que es cuando aparecen. El toque que metió la bola puede caer sobre «Revancha · 5»; es la regla de juego
  responsable del §3.7 del prompt.
- Cada cambio de estado bloquea otros 900 ms completos y cancela el temporizador del bloqueo anterior. También:
  - al desaparecer la capa que tapaba el resultado (recompensas, aviso, pregunta, tutorial). Cuenta desde que
    desaparece, no desde que se pide cerrarla: el reveal tarda 220 ms en retirarse. Lo vigila un `MutationObserver`;
  - al terminar una reclamación, aunque falle. El fallo se registra en la consola y «Abrir» sigue disponible;
  - en la espera, al cambiar `round`.

  Al destaparse o tras reclamar, el foco perdido o puesto en el botón principal va a `.rs`, nunca a la revancha.
  Al cambiar `round`, va siempre a `.rs`.
- Una sola acción a la vez, recompensas incluidas: mientras dura, todos los botones están desactivados. Si acaba sin
  cambiar de pantalla (una revancha que falla), se reactivan.

### 4.2 Estado `final`

Contenido según el modelo (§6). Reglas:
- `verdict()` da kicker, título, medalla y tono:

| Caso | kicker | título | medalla | tono |
|---|---|---|---|---|
| 1.º con premio | VICTORIA | ¡Has ganado! | gold | win |
| 2.º, 3.º | 2.º PUESTO | `nearMiss` o «2.º de 4» | silver/bronze | close |
| 4.º o peor | {n}.º PUESTO | «{n}.º de {total}» | none | loss |
| práctica | PARTIDA DE PRÁCTICA | ¡Has ganado! / «{n}.º de {total}» | según puesto | practice |
| cancelada (solo bots) | ENTRADA DEVUELTA | Solo jugaron bots | none | refund |

  **Decisión:** `close` solo si `nearMiss` no es `null`; si no, `loss`. Que el tono «casi» coincida con la frase.
- Premio:
  - ganas con dinero: `+{coin}{fmt(payout)}` con count-up de 900 ms y `sfx.coins()` al empezar;
  - pierdes: «Bote {coin}{fmt(pot)}» apagado + `nearMiss`. Por 4 golpes o más, en su lugar, «Tu mejor hoyo: ¡Birdie en
    el 2!» (`bestHoleLine`, también en práctica);
  - práctica: «Sin dinero en juego»;
  - cancelada: «Te hemos devuelto la entrada».

  **Decisión:** `sfx.coins()` siempre que `payout > 0`, también en mesa de pago local. Hoy solo suena en vivo
  (`main.js:1645`), y el dinero suena igual venga de donde venga.
- **Decisión:** el dinero se pinta con `coin()`/`fmt()` como en el resto del juego (icono de moneda y punto decimal:
  `fmt(10.8)` → `10.80`), no con «€» ni coma. Así el resultado no contradice a Mesas ni a la cartera.
- `sfx.endJingle(won, position)` al aparecer la medalla (200 ms) y `enterFinale()` al montar el estado final. Igual
  que hoy, una sola vez por partida.
- Desempate: casilla extra en `.rs-card` con la etiqueta «Desempate · {d} m», donde `{d}` es la distancia con 2
  decimales, y «{n}.º en el desempate». Viene del modelo (`tiebreak`).
- Último hoyo (solo práctica): franja «Último hoyo: {scoreLabel}» (o «Fuera de tiempo · se apuntan {n} golpes»).
- Progreso:
  - sin `gained`: **Decisión:** una línea discreta, «La XP de esta partida ya se sumó». Así un bloque que desaparece
    no parece un fallo;
  - subida de nivel: `gained.level.level > gained.levelBefore` → «¡Nivel {n}!»;
  - barra: `transform: scaleX(into/need)` con `transform-origin: left`. El `@keyframes grow` de hoy anima `width`,
    que está prohibido;
  - marco: `prestigeUnlocked(gained, framesUnlocked)` → `{ name, style }` o `null` (la lógica de `prestigeNote`,
    `main.js:375-380`);
  - racha: `streakLine(progress.state.streak)` con `icon('fire')`;
  - recompensas: si `progress.claimable.length > 0`, tarjeta «Tienes {n} recompensas» + «Abrir». «Abrir» llama a
    `onClaim()` → `await claimRewards()`, y después `update({ ...model, pendingRewards: progress.claimable.length })`.
- Siguiente objetivo: `nextGoal(progress, SKINS)`.
  **Decisión:** el texto es «{requisito} · {pct} %» (p. ej. «Nivel 3 · 67 %»), sacado de `progress.requirement(skin)`.
  No se escribe «Gana 1 partida más»: `requirement` no da lo que falta en los retos, y el prompt prohíbe cifras
  inventadas.
- Acciones:
  - `rs-again` con `againLabel(tier)` → `{ label: 'Revancha' | 'Revancha gratis', price: fmt(fee) | null }`; el
    componente pinta `label · {coin}{price}`.
    **Decisión:** se devuelve objeto y no cadena, porque la moneda es un icono SVG y el precio tiene que verse en el
    botón;
  - `rs-tables` → `onTables()` = `go('tables')`;
  - `rs-exit` → `onExit()` = `goHome()`.
- Legal: `legalLine({ pot, commission, prize, cancelled, mode })`:
  - «Bote {pot} · comisión {commission} · premio {prize} · los bots no cuentan» en vivo cerrada;
  - «Los bots no cuentan para el premio.» si está cancelada;
  - sin `· los bots…` en local de pago;
  - nada en práctica.

  Tamaño 12 px y contraste AA, siempre visible.

### 4.3 Estado `hole`

- Héroe medio, sin medalla de puesto. El título es `scoreLabel`, o «Fuera de tiempo» si hubo DQ. El subtítulo es
  «{n} golpes · par {p}», o «Se apuntan {n} golpes» con DQ.
- Tono `ace` (hoyo en uno), o `great` (albatros o eagle): destello + 24 partículas doradas, una vez.
- `.rs-card` con los hoyos jugados y los que faltan en gris (práctica). En Modo Libre, una sola casilla.
- Práctica: clasificación provisional compacta (las 4 filas de `recordHole`, sin podio).
- Acciones de práctica: «Siguiente hoyo» (primario). El último hoyo ya no pasa por aquí.
- Acciones de Modo Libre:
  - «Siguiente hoyo ({n})» (primario; no sale en el último mapa ni en el desempate), «Repetir hoyo», «Elegir otro
    mapa», «Salir al lobby»;
  - siguiente y repetir hacen `playFreePlay(i, { reuse: true })`, mapa hace `go('freeplay')` y salir hace `goHome()`.
- `sfx.cup()` se queda en Modo Libre (`main.js:1814`).
- **Decisión:** en el desempate de Modo Libre (`courseIndex === 'tiebreak'`) el título es «A {d} m de la diana», con
  `g.distanceToCup()`. Hoy pinta «¡Hoyo en uno!», porque es `scoreLabel(1, par)` en un hoyo sin agujero.

### 4.4 Estado `waiting`

- Kicker «EN DIRECTO».
- Título: «Esperando a {n} jugador(es)», o «Cerrando la partida…» si ya no falta nadie.
- Debajo, avatares de quien falta con un punto «jugando» que late.
- Reloj: «Quedan {s} s para que acabe el hoyo».
  **Decisión:** se toma la foto `secs` al entrar en el estado y se descuenta con el reloj de pared (`Date.now()`), no
  con `game.tick`. El juego de detrás se para (§3.8) y su `tick` deja de avanzar.
  Al llegar a 0 desaparece.
- Posición provisional: «De momento vas {n}.º (provisional)», solo entre quienes ya cerraron su ronda y si son 2 o más.
- `.rs-card` con tus golpes.
- Texto: siempre «Si alguien se desconecta, en menos de un minuto se le da por terminado.» El resto depende de
  `roundState()` (`liveRules.js`), que hace caso al servidor (§0.5):
  - `open` (sin `finished_at`): «Si hay empate en cabeza, se juega un desempate. Si sales ahora, renuncias a él.»
  - `closing` (cierre pedido, sin confirmar): nada más;
  - `done` (el servidor te da por terminado): «Si sales antes del final, el premio te llega igual, pero no sumas la
    XP, la victoria ni la racha.»
- Acción única: «Salir al lobby». En `open` es secundaria y pide confirmación. **Decisión:** en la espera nunca es
  la acción de Enter sobre `body` ni recibe el foco sola, sea cual sea `round`. Con el foco puesto en ella a
  propósito y ya sin bloqueo, Enter la pulsa.
- `update()` repinta solo los nodos que cambian y no recrea la raíz (sin parpadeo). `.rs-live` anuncia el cambio de
  quién falta. El refresco de cada segundo no cierra la pregunta de salida mientras la ronda siga abierta.
- Paso a `final`: `update(finalModel)` sobre la misma raíz. Cambia `rs--waiting` por `rs--final`, la medalla cae
  (`translateY(-40px) scale(.6)` → 1), el premio cuenta y aparecen podio, progreso, objetivo y acciones con el
  escalonado del §5.5 del prompt.

### 4.5 Aviso de desempate (B)

Sigue siendo un `.overlay` corto (lo reconoce el Enter global y lo borran los `.overlay` remove de siempre). Lo
construye `tiebreakNotice({ tied, total, meTied, autoSecs, onPlay })` en `resultScreen.js`:
- `div.overlay.rs-tie.tier--<id>`, con `backdrop-filter: none` en `resultScreen.css`;
- cabecera VS con `avatarHtml` de cada empatado;
- título «¡Empate a {total}!»;
- explicación de una línea: «vais al desempate» si lo juegas tú, «van» si no;
- botón «Jugar desempate» / «Ver desempate»;
- en vivo, `autoSecs: 5` pinta un anillo de cuenta atrás CSS (una animación lineal). La cuenta atrás no la lleva el
  componente: sigue siendo el `setTimeout(play, 5000)` de `liveTiebreak`.

### 4.6 Coreografía, rendimiento y accesibilidad

- `final` (todo ≤1,6 s): velo (0-200 ms) → medalla (200-550) → kicker y título (450-750) → premio (700-1600) → podio
  columna a columna (800-1200) → tarjeta, progreso y objetivo cada 60 ms → acciones desde 900 ms.
- Cualquier clic o tecla durante la entrada añade `.rs--skip` (todo a su estado final) y no dispara ningún botón.
- Las entradas son con `animation-delay` en CSS. El count-up va con `requestAnimationFrame` sobre `textContent`.
- Sin `setInterval` en el componente. El reloj de `waiting` lo empuja `main.js` con `update()`.
- `@keyframes` solo con `transform`/`opacity`. Sin `backdrop-filter`.
- Las animaciones infinitas (rayos, pulso de Revancha, punto «jugando») van con `html.doc-hidden ... {
  animation-play-state: paused }`. El componente llama a `installDocHidden()` de `matchmakingView.js`.
- Con `prefers-reduced-motion`: sin confeti, rayos ni count-up (número final directo) y solo fundidos. El count-up lo
  decide el JS con `matchMedia`, porque la regla global de `style.css:1746-1753` solo afecta a CSS.
- Contraste AA. Cada casilla lleva número y etiqueta, nunca solo color.
- Responsive:
  - ≥1000 px: dos columnas. A la izquierda héroe + podio; a la derecha tarjeta, progreso y objetivo. Acciones abajo a
    todo lo ancho, sin scroll a 1280×720;
  - vertical: una columna, `.rs-actions` fijo abajo con `env(safe-area-inset-bottom)` y degradado;
  - horizontal (`max-height: 500px`): dos columnas densas, podio en fila.

### 4.7 Mapa «pieza A-G → estado»

| Pieza hoy | Camino | Queda como |
|---|---|---|
| A `showHoleResult` (no último) | práctica / local, tras cada hoyo | `hole` |
| A `showHoleResult` (último, «Ver resultado») | práctica / local | **desaparece**: `onDone` del último hoyo → `afterLastHole` → `final` con franja «Último hoyo» |
| B `afterLastHole` aviso / `liveTiebreak` | empate | `tiebreakNotice` (rediseño de B, sigue siendo aviso) |
| C `showTiebreakResult` | práctica tras el desempate | **desaparece**: `playTiebreak`/`simulateTiebreak` → `showResults(match, distances)` → `final` con casilla de desempate |
| D `showEndOverlay` vía `showResults` | final de práctica / local | `final` (`mode: 'practice'` o `'local'`) |
| D `showEndOverlay` vía `showLiveResults` | final en vivo con XP | `final` (`mode: 'live'`, `gained`) |
| E «Esperando a los demás» | vivo, `status === 'open'` | `waiting` |
| E resultado ya registrado | vivo cerrado sin `gained` (recarga, volver a entrar) | `final` sin XP + «XP ya sumada»; `backdrop: 'table'` si no hay juego |
| E «Solo jugaron bots» | vivo `cancelled` | `final` con `verdict.tone = 'refund'` |
| F `showRoundWait` | vivo, falta alguien por cerrar su ronda | `waiting` (el mismo componente que E-espera: F y E quedan unidos) |
| G `showFreePlayHoleResult` | Modo Libre al embocar | `hole` (`mode: 'free'`) |

---

## 5. Cómo lo usa `main.js`

`main.js` construye los modelos y decide qué enseñar. El detalle está en el código; aquí quedan las decisiones y lo
que no se puede romper.

### 5.1 Capas y navegación

- **Una sola capa a la vez.** `src/ui/playLayers.js` es el único dueño de la pausa, la confirmación de salida y el
  resultado. Al mostrar o actualizar un resultado cierra las otras dos en silencio: sin `onResume` ni captura del
  puntero, y con `setPaused(false)`. Excepción: el refresco de la espera conserva la pregunta mientras la ronda siga
  abierta. Abrir la pregunta cierra la pausa.
- **Un solo punto pinta resultados:** `showResultScreen`. Si el nodo ya no está en el documento, la pantalla se
  destruye y la siguiente se monta de nuevo. Sin juego detrás se pinta `.rs-host`, y el fondo de la mesa se mantiene
  también al pasar de `waiting` a `final`.
- **`releasePlay` y `keepPlay` cierran todas las capas.** `keepPlay` sigue sin `dispose` ni `releasePlay` (F3).
- **Navegar.** `guardPlayNavigation` (`playLifecycle.js`) usa la guarda del router (`setNavGuard`), que actúa en
  `push`, `replace`, `reset` y en un hash escrito a mano. También cubre el repintado de la pantalla actual, del que
  el router no avisa:
  - con la ronda en vivo abierta (`playSession.roundOpen`: jugando, en la espera o en el desempate), pregunta. Si
    cancela, no se mueve. Si confirma, `playSession.leave()` abandona la partida y después navega;
  - en el resto de casos, `playSession.leave()` cierra el resultado y el juego sin preguntar;
  - en la sala de emparejamiento no pregunta: la búsqueda sigue en segundo plano.
- **La sesión de partida** (`createPlaySession`, `playLifecycle.js`) dice si la ronda en vivo sigue abierta, si hay
  algo que cerrar (pantalla, juego o partida en vivo, por separado) y cómo salir. `main.js` solo le pasa sus variables.
- **Salir durante un `popstate`.** Los saltos del historial son asíncronos. Si `reset()` salta dentro de `onPop` y
  después se corrige el «atrás», los dos saltos se suman y pueden sacar de la app. **Decisión:** `push`, `replace`,
  `reset`, `back` y el hash retenido esperan a que el historial cuadre con la pila. Si el `popstate` de la corrección
  no llega en 500 ms, el router reescribe el historial desde donde esté y hace lo pendiente. La partida se suelta al
  momento; lo que espera es la navegación. Mientras se corrige no se vuelve a llamar a la guarda de «atrás».
- **Nada tardío se pinta encima de otra pantalla.** En local, `stillHere()` comprueba después de cada espera que la
  pantalla de partida es la misma. En vivo manda `live.stopped`: si ya saliste, `liveClose.showResults` termina sin
  pintar ni navegar.
- **El final de un hoyo es de ese hoyo.** El aviso de 2200 ms tras embocar es del juego (`holeTimer.js`), y lo cancelan
  `load`, `restart` y `dispose`. El de fin de tiempo, el del tiro de desempate y los 1400 ms del final del desempate
  local cuelgan de `playScope`. Además, `createHoleEnd` solo actúa con su juego y su pantalla: con F3 el objeto del
  juego se repite entre hoyos, pero la pantalla (`stillHere()`) es distinta en cada uno. Mientras el jugador siga en
  la partida, la pausa o la pregunta de salida no impiden enviar el hoyo.

### 5.2 Dinero y XP (`src/match/matchClose.js`)

- **En local, ni el premio ni la XP dependen de estar mirando.** `settleLocalMatch` cierra y paga una sola vez. Con el
  cierre confirmado, suma la XP, la victoria y la racha una sola vez y guarda lo ganado en `match.outcome`. En el
  desempate se llama al acabar el tiro; los 1400 ms siguientes solo retrasan el resultado y se cancelan al salir. Si
  sales mientras se guarda el último hoyo y no hay empate, también se cierra.
- **Enseñar el resultado, solo si sigues en la partida** (`finishLocalMatch`), con lo guardado y sin volver a sumar.
- **Un abandono no registra nada:** con empate, salir antes de terminar el tiro es abandonar el desempate, como avisa
  `quitWarning`, y no llega a cerrarse.
- **Si el cierre falla,** el aviso ofrece «Reintentar» (repite el mismo cierre, con las mismas distancias) y «Volver al
  lobby».
- **En vivo, `recordOnce`** suma la XP una vez aunque recargues. No cambian la clave `gcb.tournaments.recorded`, el
  formato (ids, la más nueva primero) ni el máximo de 50. Solo se llama con la partida cerrada.
- **El cierre en vivo está en `src/match/liveClose.js`** (decidir, cerrar, esperar y enseñar), con sus dependencias
  inyectadas. `live.finished` se marca al pedir el cierre y al enviar el desempate: desde entonces, salir no abandona.
- **Si el cierre en vivo falla, se reintenta en cada latido** mientras la ronda esté en `closing`: partida abierta,
  `!me.finished` y el jugador aún en ella. Nunca hay dos peticiones a la vez (`live.closeCall`). Con
  `match_not_found` se suelta la partida y sale el aviso de error, sin reintentar. Según las migraciones:
  - repetir `leave_tournament` es seguro: bloquea la partida y tu entrada, y si ya estabas terminado, te habías ido o
    la partida no está abierta, devuelve el estado sin cambiar nada (`20261105120000_temple_online.sql`);
  - pero si tu cierre no llegó, **sí puede quitarte un desempate**. El primer intento no contó con un rival
    desconectado (más de 45 s sin latido). Si vuelve y empata, cerrar te deja sin tiro. **Decisión:** antes de
    reintentar, y con tus hoyos completos, se mira si falta alguien conectado o si te toca desempatar. Si es así, la
    ronda vuelve a `open` y se decide de nuevo. No se aplica con el desempate ya jugado ni con un hoyo rechazado;
  - con `finished_at` puesto, el servidor no admite el desempate, así que `myTiebreak` no lo ofrece.
- **`stopLive()` va siempre antes de pintar el final en vivo.** Nunca se llama en la rama de espera, salvo con
  `match_not_found`.
- **La revancha no cierra el resultado hasta que cambia la pantalla.** Si falla al empezar, el resultado sigue ahí con
  los botones activos. `.rs-host` no se queda vacío.

### 5.3 Flujos

- El último hoyo local va directo al final (o al aviso de empate), con la franja «Último hoyo».
- «Ver desempate» quita el aviso antes de enseñar el final; si no, el aviso (z 10) taparía el resultado (z 9).
- F3: no se mueven `nextToPrepare`, `prepareNextHole` ni `waitNextHole`.
- **Render en reposo:** `GolfGame.setIdle(true)` al montar el resultado y `setIdle(false)` al cerrarlo, si el juego
  sigue vivo. Todos los `load()` rearrancan el bucle y `prepareNext` no lo usa.

---

## 6. Modelo de datos

El contrato exacto está en los componentes. Los textos salen de las reglas y de `t()`; `main.js` solo pasa datos.

### 6.1 Resultado

- Tres estados (`hole`, `waiting`, `final`) y cuatro modos (`free`, `practice`, `local`, `live`). `tier: null` es
  Modo Libre y usa los colores de Práctica (`tierRootClass`).
- `exitWarning`: si lleva texto, «Salir» y «atrás» preguntan antes de `onExit`. Lo llevan `hole`, salvo en Modo
  Libre, y `waiting` con la ronda abierta.
- `waiting.round` (`open`, `closing` o `done`) decide el texto y el peso de «Salir». No se deduce de los hoyos
  jugados.
- `gained: null` significa que la XP ya estaba sumada: se enseña «La XP de esta partida ya se sumó», nunca una cifra.
- `onClaim` devuelve cuántas recompensas quedan. Los sonidos llegan por `hooks`: el componente no importa audio.
- Todo texto de jugadores pasa por `esc`.

### 6.2 Aviso de empate

Es un `.overlay` corto. La cuenta atrás la lleva quien lo abre; la barra es solo visual.

### 6.3 Pausa y confirmación

- La pausa no conoce la partida: recibe título, fichas, datos de salida y reloj ya calculados. Pantalla completa y
  sonido los gestiona ella. Al cerrar suelta las escuchas, el intervalo, la suscripción y el panel de ajustes.
- El reloj de la pausa se oculta sin límite o al llegar a 0.
- `quitWarning` en vivo dice lo que hace `leave_tournament`, en este orden: ya terminado, desempate, ronda completa
  (renuncias al posible desempate), hoyo enviado (solo penalizan los que faltan) y hoyo sin enviar (también cuenta el
  actual).
- Las reglas de Espacio y de tecla mantenida son las del §4.1. Dentro de `.sp`, Enter y las flechas son del control.

### 6.4 Reglas puras

`resultRules.js` y `pauseRules.js` no tocan el DOM e importan solo `t()`, `fmt` y, para `nextGoal`, los datos de las
skins. `roundState` vive en `liveRules.js`.

**Decisión sobre `nextGoal`:**
- empate de `ratio` → menor `TIERS[skin.tier].order` (`progress/skins.js:5-12`; `tier` es texto, no número);
- excluye `skin.unlock?.code` y `!skin.unlock`.

---

## 7. Lo que se borra (con prueba de `grep`)

`grep -rnE "<patrón>" src tests --include=*.js --include=*.css --include=*.html`, sin contar `src/style.css`,
ejecutado el 2026-11-28 sobre `6bbf2a1`.

### 7.1 Funciones y piezas de `main.js`

| Se borra | Resultado del grep | Veredicto |
|---|---|---|
| `showEndOverlay` | solo `main.js:1045,1074,1634` + `tests/live-results-overlay.test.js` (se actualiza) | se borra |
| `showTiebreakResult` | solo `main.js:999,1013,1016` | se borra |
| `showRoundWait` | solo `main.js:1482,1500` | se borra |
| `holeHeader` | solo `main.js:921,932` | se borra |
| `statsGrid` | solo `main.js:1090,1110` | se borra |
| `standingsTable` | solo `main.js:907,933,1091,1668` | se borra |
| `prestigeNote` | solo `main.js:375,1088` | se borra; `framesUnlocked`/`frameStyle` siguen importados para el modelo |
| `showHoleResult` | solo `main.js:895,926` | se sustituye por `practiceHoleModel` |
| `showFreePlayHoleResult` | `main.js:1756` + `tests/hole-window-rules.test.js:84` | se renombra a `freePlayResult`; el test se actualiza con el mismo invariante |
| `scoreLabel` (de `main.js`) | `main.js:758,901,923,1121,1759` | se mueve a `resultRules.js`; `main.js:758` lo importa |
| rama `main.screen.results` | solo `main.js:1663` | se borra |
| `paintLive` | solo `main.js:252,1676` | se borra |
| `leaveToLobby` | solo `main.js:247,252,255` (usado por `paintLive`) | se borra |
| import `lobbyButton` | `main.js:68,252,1672` | se borra el import de `main.js`; `components.js` sigue igual |
| `confirm(` | `main.js:180,691` | se borran los dos (§3.3, §3.6) |

### 7.2 Selectores de `style.css`

| Selector | Fuera de `style.css` | Veredicto |
|---|---|---|
| `.end-card`, `.end-overlay` | solo `main.js:1079-1080` | se borra |
| `.results` (`.results .standings`, `.results h1`) | solo `main.js:1663` | se borra |
| `.trophy` | `main.js:1081,1665`; el resto de coincidencias son el icono `'trophy'` (`hub.js:16`, `matchmakingView.js:102`, `icons.js:225`, `tests/hub-icon-centering.test.js:11`), no la clase | se borra la clase y `@keyframes trophy` |
| `.rays` | clase solo en `main.js:1664`; `skinReveal` y `tutorial` usan **`.sr-rays`** (`skinReveal.css:190`, `tutorial.js:158`) | se borra `.rays` y `@keyframes rays`; **`.sr-rays` se queda** |
| `.xp-card`, `.xp-head`, `.xp-card .bar i`, `@keyframes grow` | solo `main.js:1084-1086` | se borra; **`.bar` (`style.css:441-442`) se queda**: la usa `skinInspect.js:43` |
| `.rewards .xp-card` | ningún `.rewards` en `src/` ni `tests/` (ya muerto) | se borra |
| `.scene`, `@keyframes scene-in` | ninguna clase `scene` (solo `hub-scene`, `sk-scene`) | se borra (ya muerto) |
| `.stats-grid` | solo `main.js:1117` | se borra |
| `.standings` (`style.css:1692-1703`) | solo `main.js:908,1023` | se borra |
| `.tiebreak-card`, `.tiebreak-card .vs` | solo `main.js:965,1021,1523` | se borra (B pasa a `.rs-tie`) |
| `.freeplay-result-overlay/-card/-badge`, `.freeplay-stats-box` (+ `.stat-item/.stat-label/.stat-val` anidados), `.freeplay-actions` | solo `main.js:1764-1789`; `pg-stat-val` es otra clase (`account/progress.*`) | se borra `style.css:2669-2746` |
| `.reward-note`, `.reward-note i`, `@keyframes pulse-dot` de `:2751` | solo `main.js:379,1089`; `tests/screen-tables.test.js:82` solo comprueba que **no** aparezca | se borra; **el `@keyframes pulse-dot` de `style.css:348` se queda** (fuera de alcance) |
| `.prestige-note i` | solo `main.js:379` | se borra |
| `.in-game-settings-overlay/-modal`, `.settings-modal-*`, `.settings-title`, `.close-settings-btn`, `.settings-row`, `.settings-label`, `.settings-btn` (+ `.on`, `.muted`), `.controls-grid`, `.c-item` | solo `main.js:597-650,825`; `.controls-grid`/`.c-item`: 0 usos | se borra `style.css:2210-2370` entero. **`.settings-btn-hud` (`main.js:510`) es otra clase y se queda** |

### 7.3 Lo que se queda

- `.overlay`, `.card`, `.card .sub`, `.card .primary…`, `@keyframes fade` y `cardin`: los usan `showBlocked`,
  `retryMsg`, `alertMsg` y el aviso B.
- `.live-wait`: espera dentro del hoyo en vivo.
- `.score-title` en la regla tipográfica `style.css:101`: es inofensivo y no se toca para no tocar reglas globales.
- `.bar`, `.sr-rays`, `.settings-btn-hud`.
- `settingsPanel.js` y `settingsPanel.css`.

---

## 8. Archivos

- Nuevos:
  - `src/ui/resultRules.js`, `src/ui/resultScreen.js`, `src/ui/resultScreen.css`;
  - `src/ui/pauseRules.js`, `src/ui/pauseMenu.js`, `src/ui/pauseMenu.css`;
  - `src/screens/texts/results.js`, `src/screens/texts/pause.js`;
  - `tests/result-rules.test.js`, `tests/pause-rules.test.js`, `tests/result-screen.test.js`,
    `tests/pause-menu.test.js`, `tests/play-screens-source.test.js`.
- Modificados:
  - `src/main.js` (llamadas, modelos y borrado);
  - `src/style.css` (solo borrado, §7.2);
  - `src/game/GolfGame.js` (solo `setIdle`, §5.2);
  - `tests/live-results-overlay.test.js`, `tests/hole-window-rules.test.js` (nombres nuevos, mismo invariante).
- **No se tocan:** `settingsPanel.js` y `.css`, `matchmakingView.js`, `src/screens/settings.js`, servidor,
  migraciones, torneos ni wallet.

Los CSS nuevos los importa cada componente (`import './resultScreen.css'`, como `skinReveal.js`). `main.js` importa
`./screens/texts/results.js` y `./screens/texts/pause.js`.

## 9. Orden de implementación (piezas con ficheros disjuntos)

| Pieza | Ficheros (solo estos) | Depende de | En paralelo con |
|---|---|---|---|
| P1 reglas de resultado | `src/ui/resultRules.js`, `src/screens/texts/results.js`, `tests/result-rules.test.js` | — | P2, P5 |
| P2 reglas de pausa | `src/ui/pauseRules.js`, `src/screens/texts/pause.js`, `tests/pause-rules.test.js` | — | P1, P5 |
| P5 render en reposo | `src/game/GolfGame.js` (`setIdle`) + caso en `tests/hole-window-rules.test.js` | — | P1, P2 |
| P3 menú de pausa | `src/ui/pauseMenu.js`, `src/ui/pauseMenu.css`, `tests/pause-menu.test.js` | P2 | P4 |
| P4 ResultScreen | `src/ui/resultScreen.js`, `src/ui/resultScreen.css`, `tests/result-screen.test.js` | P1 | P3 |
| P6 integración | `src/main.js`, `src/style.css`, `tests/live-results-overlay.test.js`, `tests/hole-window-rules.test.js` (parte de `showFreePlayHoleResult`), `tests/play-screens-source.test.js` | P1-P5 | — (un solo trabajador) |

Orden dentro de P6, con `pnpm test` verde tras cada paso:
1. pausa (`openSettingsMenu` → `openPauseMenu`, R y clic, cierre en `finish`);
2. `backGuard`;
3. Modo Libre (G);
4. práctica entre hoyos (A);
5. final de práctica (D, quitando «Ver resultado» y C);
6. en vivo (E, F, D);
7. aviso B;
8. borrar funciones;
9. borrar CSS de §7.2;
10. repetir los grep de §7 y pegar el resultado aquí.

P5 y P6 tocan `tests/hole-window-rules.test.js` en zonas distintas. Si van en paralelo, P5 añade su caso al final
del archivo.

## 10. Dependencias con las tareas 2, 5 y 7

- **Tarea 2 (tutorial, ya en la rama).** Se mantienen:
  - `tutorialView?.closeTutorial()` en `launchLive` (`main.js:1269`), `beginLive` (`:1328`), `playLiveHole`
    (`:1347`) y `liveAfterRound` (`:1466`), sin mover y como primera línea de cada uno;
  - `actions.openTutorial` (`main.js:1977`);
  - «Ver tutorial» en `src/screens/settings.js`, que no se toca.

  El tutorial (z 1050) queda por encima de la pausa (100) y del resultado (9).
- **Tarea 7 (zoom; en paralelo), dependencia declarada.**
  - Quita `wheel`/`WHEEL_MODES`/`wheelPower` de `settings.js` y el selector de `settingsPanel.js` (`:62`, `:70`).
  - La pausa **no lee ningún ajuste de controles**. Solo monta el panel, que trae lo que tenga, y no toca esos
    archivos.
  - Los textos de ayuda del HUD (`.hint-touch`, `.hint-mouse`, `.desktop-controls-bar`, `main.js:521-533`) son suyos.
    Esta tarea no edita `main.js:485-535` salvo `.in-game-settings-overlay` en `:597`.
  - Choque posible: **ninguno de contenido**. Es un merge textual en `playScreen` con hunks a más de 60 líneas.
- **Tarea 5 (skins de rivales; en paralelo), puntos de roce en `main.js`:**
  1. `playScreen` → `game.load(course, { bots: ... })` (`main.js:801`). La tarea 9 no toca esa línea, pero edita el
     mismo cuerpo (`:596-721`, `:809-834`). Riesgo bajo (hunks separados).
  2. `liveTiebreak` (`:1518-1568`): la tarea 9 cambia el `h(...)` del aviso (`:1521-1529`); la 5 puede cambiar el
     `map` de `rivals` (`:1536-1544`). **Riesgo medio**: hunks a 7 líneas. Quien mezcle segundo resuelve a mano.
  3. `startMatch` (`:428-475`, asientos con `seatAvatar`), `showLiveRoom` (`:1225-1261`), `launchLive` (`:1264-1321`)
     y `playLiveHole` (`:1345-1385`): la tarea 9 **no los toca**.
  4. `liveRanking`/`liveStandings`: si la 5 añade `skin` a las filas del roster, el modelo de ranking solo lee `name`,
     `color`, `isBot`, `avatar`, `frame` y no se rompe.
  5. `seatAvatar` (`:156`): la 9 lo usa en los modelos. Si la 5 cambia su firma, hay que adaptarlo.

  Recomendación: mezclar la 5 antes que P6, o que P6 deje `liveTiebreak` para el final.

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| Que `.rs` se borre con un `.overlay` remove o que el resultado se pinte antes que `stopLive` | `.rs` no es `.overlay`; test de fuente con `stopLive()` antes de `showResultScreen(` en la rama cerrada |
| XP sumada dos veces al recargar | `recordOnce` conserva clave y formato (`tests/match-close.test.js`); test de que el modelo sin `gained` pinta «XP ya sumada» y no `+N XP` |
| Toque accidental en Revancha de pago | botones inertes los primeros 900 ms, precio en el botón, sin cuenta atrás |
| La tecla Esc o Espacio llegan al juego de detrás | listener en captura con `stopPropagation` en pausa y resultado; test de que se quita en `close()` |
| Fuga del panel de ajustes | `destroy()` en `close()`; test con un `mountSettings` falso que cuenta las llamadas |
| `setIdle` deja el juego parado | todos los `load()` rearrancan el bucle; `close()` → `setIdle(false)`; test sobre `GolfGame.js` |
| Romper F3 | no se mueven `nextToPrepare`/`prepareNextHole`/`waitNextHole`; los regex de `hole-window-rules.test.js` se conservan |
| Reloj de `waiting` congelado al parar el render | descuento con reloj de pared (§4.4) |
| Choque de merge con las tareas 5 y 7 | §10; no se tocan `settingsPanel.*` ni los mapas de bots |
| `.tier--<id>::before/::after` y `.tier--<id> .play` heredados | no usar pseudo-elementos en la raíz ni la clase `.play` (§0.6) |
| `fmt` sin «€» ni coma, distinto al prompt | decisión §4.2, coherente con el resto de la app |
| Pantalla completa en iOS | botón oculto sin `fullscreenEnabled` |

## 12. Plan de tests (§8 del prompt, concretado)

- `tests/result-rules.test.js`:
  - `verdict`: 1.º con premio, 2.º, 3.º, 4.º, práctica, cancelada y reentrada sin `gained` (mismo veredicto, la XP va
    aparte);
  - `nearMiss`: 1 golpe, desempate perdido por 0,32 m, diferencia ≥4 → `null`;
  - `scoreLabel` y `scoreTone`: 1, −3, −2, −1, 0, +1, +2, +3. `scoreLabel` da la misma salida que `main.js:901-905`
    hoy;
  - `cardSummary`: E, negativo, positivo, mejor hoyo;
  - `nextGoal`: ratio más alto <1, empate por `TIERS.order`, ignora `code` y las de serie, `null` si todo está
    desbloqueado;
  - `streakLine`: 0, 1 → `null`; 2 → texto;
  - `againLabel`: gratis / con precio (`fmt`);
  - `podiumOrder`, `legalLine`, `holeHero` (DQ y distancia), `prestigeUnlocked`.
- `tests/pause-rules.test.js`: `quitWarning` para Modo Libre, práctica gratis, práctica de pago local, vivo con hoyos y
  vivo en el desempate. Comprueba que el de vivo contiene el precio con `fmt`. También `pauseTitle` (hoyo, desempate,
  Modo Libre) y `clockLine` (vivo, práctica, `null`).
- `tests/result-screen.test.js`: con un DOM falso como en `tests/screen-hub.test.js`, monta cada estado. Comprueba:
  - textos sin claves sueltas (`t()` lanza en Node);
  - `waiting → final` con `update()` mantiene la misma raíz `.rs`;
  - en `final` el foco va a `.rs-again`;
  - sin `gained` no hay `+XP`;
  - `close()` quita el listener de teclado.
- `tests/pause-menu.test.js`:
  - abrir llama a `setPaused(true)`;
  - Esc con confirmación abierta la cancela;
  - `close()` llama a `destroy()` del panel y suelta `settings.subscribe`.
- `tests/live-results-overlay.test.js`: mismo invariante con `showResultScreen(` en lugar de `showEndOverlay(`, dentro
  de la rama `!open`. La rama `waiting` no llama a `stopLive()`.
- `tests/play-screens-source.test.js`, sobre el texto de `main.js`:
  - no existen `showEndOverlay`, `showTiebreakResult`, `showRoundWait`, `holeHeader`, `statsGrid`, `standingsTable`,
    `screen results`, `confirm(`, `in-game-settings`;
  - `function showResultScreen(` aparece una vez y se llama desde `showResults`, `showLiveResults`, `playHole` (vía el
    modelo de hoyo) y `freePlayResult`;
  - no queda `.mount`, `innerHTML` ni otro pintado de resultado fuera de ese punto.
- Test de CSS (como `tests/matchmaking.test.js:85-97`), sobre `resultScreen.css` y `pauseMenu.css`:
  - los `@keyframes` solo usan `transform`/`opacity`;
  - no hay `backdrop-filter`;
  - hay bloque `prefers-reduced-motion`;
  - hay regla `html.doc-hidden` para las animaciones infinitas;
  - ninguna regla usa `.tier--[a-z]+::(before|after)`;
  - no se anima `width`.
- `tests/hole-window-rules.test.js`:
  - `freePlayResult(` mantiene los dos `reuse: true`;
  - `setIdle` no aparece dentro de `prepareNext`;
  - `setIdle(false)` llama a `#startLoop`.

Cierre: `pnpm test` (línea base 1453) y `pnpm run build`, con el número real pegado aquí.

## 13. Checklist

- [x] Diseño aprobado por el dueño (la FTD de diseño llegó ya aprobada).
- [x] P1 `resultRules` + textos + tests verdes.
- [x] P2 `pauseRules` + textos + tests verdes.
- [x] P5 `GolfGame.setIdle` + test.
- [x] P3 `pauseMenu` + CSS + test.
- [x] P4 `resultScreen` + CSS + test.
- [x] P6 pausa enchufada; `confirm()` fuera (2 sitios).
- [x] P6 G → A → D práctica → vivo (E, F, D) → B enchufados.
- [x] P6 funciones y CSS de §7 borrados; grep repetido y pegado.
- [x] `pnpm test` verde con número real; `pnpm run build` ok.
- [ ] Lista de comprobaciones del §9 del prompt entregada al dueño (no se abre navegador).

## 14. Evidence (2026-11-29, rama `la-chaqueta-bionica-tarea-09-pantallas`)

Commits: dbb6f56 (reglas de resultado), a95af09 (reglas de pausa), 4723d86 (setIdle), 24fc607 (menú de pausa), 62732fb (pausa enchufada, sin confirm()), 08335f8 (ResultScreen), 073a209 (Modo Libre), 7d10e0f (práctica y empate), 72873bc (en vivo), c0b5065 (CSS muerto y test de fuente).

- `pnpm test` (primer plano, tras el borrado de CSS): **tests 1599 · pass 1599 · fail 0** (base 1453). Duración 143 s.
- `pnpm run build`: `built in 5.89s` (solo el aviso habitual de chunks de más de 500 kB).
- Tests nuevos: `result-rules` (22), `pause-rules` (7), `pause-menu` (13), `result-screen` (20), `play-screens-source` (7), caso de `setIdle` en `hole-window-rules`, `live-results-overlay` reescrito (4). Los componentes se prueban con un DOM mínimo propio (`tests/helpers/miniDom.js`): no hay jsdom y no se abrió navegador.
- Grep del §7 repetido con un script de Node sobre `src/` y `tests/`: 0 apariciones de showEndOverlay, showTiebreakResult, showRoundWait, holeHeader, statsGrid, standingsTable, prestigeNote, showHoleResult, showFreePlayHoleResult, paintLive, leaveToLobby, "screen results", "in-game-settings", lobbyButton en main.js, y de los selectores .end-card, .tiebreak-card, .freeplay-*, .stats-grid, .xp-card, .reward-note, .prestige-note, .settings-modal-*, .standings, .results, .trophy, .rays. `confirm(` solo queda en `src/admin/admin.js` (fuera de alcance). Se conservan `.sr-rays`, `.bar`, `.settings-btn-hud`, `@keyframes pulse-dot` (:348), `.overlay`, `.live-wait`, `.legal`.
- `style.css`: 3116 a 2814 líneas. `main.js`: 2068 a 1950.

### Decisiones donde el diseño dejaba margen
- Moneda en los textos planos de salida: «{fee} monedas» (no hay «€» en la app).
- `prestigeUnlocked` devuelve `{ name, frame }`; `main.js` añade el `style` con `frameStyle`.
- Posición provisional en espera: solo entre quienes ya cerraron su ronda y solo si son 2 o más (los demás tienen el total a medias); si no, no se muestra.
- El aviso de desempate usa una barra que se vacía (`scaleX`) en vez de un anillo: el anillo SVG animaría `stroke-dashoffset`.
- `onClaim` devuelve las recompensas que quedan y el componente repinta el bloque.
- Sonidos por `model.hooks` (`enter`, `medal`, `coins`): el componente no importa audio.
- «Otra mesa», «Mapa» y «Revancha» no cierran el resultado por su cuenta: lo cierra la navegación (§5.1).
- `playScreen` recibe dos parámetros opcionales nuevos: `courseNumber` (título de la pausa en Modo Libre) y `place` (§3.3).
- El test de CSS admite `backdrop-filter: none` (solo anula el desenfoque del `.overlay` en `.rs-tie`).

### Sin verificar
Nada se ha visto en navegador (regla del dueño). Todo lo visual y de temporización está sin comprobar a ojo.

### Checklist manual (§9 del prompt)
Escritorio 1280x720 y 1920x1080, vertical 390x844 y 360x740, horizontal 844x390:
- [ ] Pausa: abrir con Esc y con el botón de Ajustes; reanudar con Enter, Esc, X y clic en el velo; pantalla completa refleja el estado real; sonido on/off cambia icono y texto; «Ver el campo» cierra y activa la vista; en vivo (y en práctica con límite) el aviso del reloj cuenta; Salir pide confirmación con el texto de cada modo (Libre, práctica, vivo con hoyos, vivo en desempate); Esc cancela la confirmación sin cerrar; la pantalla de Ajustes del menú sigue igual; «atrás» del navegador en vivo abre la tarjeta de salida.
- [ ] Resultado: Modo Libre (embocar, repetir, siguiente, mapa, lobby; desempate libre «A N m de la diana») · práctica (entre hoyos, último hoyo directo al final con franja, empate + desempate con distancias dentro del final) · en vivo (esperando con quién falta y reloj, transición en el sitio a final; ganar con count-up y monedas; perder con «a N golpes»; solo bots con entrada devuelta; recargar con la partida acabada: misma pantalla, sin XP duplicada) · recompensas: botón Abrir y salir sin abrir · revancha con y sin saldo · movimiento reducido activado.
- [ ] Los botones no responden en los primeros 900 ms; Esc y Espacio no abren pausa ni mapa por debajo.
- [ ] En ningún tamaño hace falta scroll para ver Revancha ni Seguir jugando.

#### Casos nuevos de la ronda 1
- [ ] Recompensas: con «Abrir», Enter, Espacio y Esc funcionan en el reveal y no arranca ninguna revancha. Al cerrarlo, los botones vuelven a responder.
- [ ] Mantén Enter pulsado al embocar y al pasar de la espera al final: no arranca la revancha.
- [ ] En vivo, con la ronda completa y esperando a otro jugador: el texto avisa del desempate. «Salir», «atrás» y tocar un aviso de amistad preguntan, con el foco en «Seguir jugando». Al cancelar sigues en la espera, y la pregunta no desaparece sola con el refresco de cada segundo.
- [ ] En vivo, confirma la salida desde un aviso: sales de la partida, se abre el destino y el resultado no aparece después encima.
- [ ] En vivo, cuando el servidor ya te da por terminado (por ejemplo, tras enviar el desempate): sale el texto del premio y salir no pregunta.
- [ ] En vivo, toca un aviso en mitad de un hoyo: también pregunta.
- [ ] Toca un aviso con el final a la vista: se abre el destino sin preguntar. Enter y «atrás» no tocan la partida anterior.
- [ ] En vivo, abre la pausa tras enviar el último hoyo: «Hoyo 3 de 3», y la salida habla del posible desempate, no de perderlo. Si llega el resultado con la pausa abierta, la pausa se cierra sola.
- [ ] Práctica, con el resultado de un hoyo: «atrás» pregunta. En Modo Libre sale sin preguntar.
- [ ] Práctica con empate: sal justo después del tiro del desempate. El final no aparece sobre otra pantalla. En una mesa local de pago, si ganas, el premio llega.
- [ ] Práctica con un empate en el que no estás: «Ver desempate» enseña el final y el aviso no se queda encima.
- [ ] Revancha de pago sin conexión: al cerrar el aviso de error no queda una pantalla vacía. Si el error es de cuenta, «Volver» deja el resultado con los botones activos.
- [ ] Espacio en la pausa, la pregunta y el resultado: no cambia la vista del mapa y pulsa el botón con foco. En Ajustes sigue cambiando los interruptores.
- [ ] Doble clic en «Seguir jugando»: el segundo clic no hace nada.
- [ ] Lector de pantalla: anuncia el veredicto y el premio final una vez, sin leer el reloj ni el contador. «Pantalla completa» se anuncia como activada o desactivada.
- [ ] El reloj de la espera y el de la pausa desaparecen al llegar a 0.
- [ ] Pierde por 4 golpes o más: sale «Tu mejor hoyo…». El resumen de la tarjeta enseña los birdies y cabe en 360 px.
- [ ] Vuelve a entrar en una partida sin juego detrás, primero en espera y después en el final: el fondo de la mesa se mantiene.

#### Casos nuevos de la ronda 2
- [ ] Recompensas: al cerrar el reveal con Enter, sigue pulsando Enter. La revancha no arranca antes de 0,9 s desde que desaparece, y el foco no queda en ella. Prueba también a cancelar la pregunta de salida y a cerrar un aviso.
- [ ] En vivo, deja abierta la pregunta de salida de la espera hasta que se cierre tu ronda. Enter no te saca. Con Tab hasta «Salir» y pasado el bloqueo, Enter sale.
- [ ] En la espera, con la ronda cerrada, el texto avisa de la XP, la victoria y la racha. Compruébalo en 360x740.
- [ ] Modo Libre: emboca y pulsa R antes de 2,2 s. El hoyo nuevo se juega con normalidad y no sale el resultado del anterior. Repítelo cambiando de mapa.
- [ ] En vivo, emboca y abre la pausa antes de 2,2 s: el hoyo se envía y la partida sigue.
- [ ] En un móvil real, abre la app desde otra página y pulsa «atrás» sobre el final y sobre el resultado de Modo Libre: vuelves al inicio del juego, no a la otra página. Sigue pulsando «atrás» y toca dos veces seguidas.
- [ ] En vivo, corta la red al terminar la ronda y recupérala unos segundos después: la partida se cierra y sale el final sin hacer nada.
- [ ] Con un aviso a la vista en la partida («Sin conexión», empate), ni Esc, ni el botón de Ajustes, ni «atrás» abren la pausa. Enter pulsa el botón del aviso. Si llega con la pausa abierta, la pausa se cierra.
- [ ] Práctica con empate: gana el desempate y sal antes de 1,4 s. La XP, la victoria y la racha suben una vez. Si te quedas, el final enseña la misma XP. Si sales antes de terminar el tiro, no sube nada.
- [ ] Mesa local con servidor: si falla el cierre, «Reintentar» lo repite y «Volver al lobby» sale.

### Ronda 1 de arreglos (2026-11-30)

Commits: 243fa15 (teclado, bloqueo y espera del resultado), e01e6f7 (pausa y capas), b09d0f8 (cierre de premio y XP,
guarda de navegación), 9c67c90 (conexión en `main.js`) y el de este documento.

- `pnpm test`, sobre el código de 9c67c90: **tests 1688 · pass 1688 · fail 0** (antes 1599), 149 s.
- `pnpm run build`: `built in 2.01s`.
- Rojo antes de verde: 25 de los 32 casos de `result-screen-input` fallaban con el código anterior. Los otros 7 ya
  pasaban y quedan como regresión. `play-layers`, `match-close`, `play-navigation` y los casos nuevos de
  `pause-rules` fallaron primero porque faltaban el módulo o la función, no por una aserción. Los casos nuevos de
  `pause-menu` no dieron un rojo útil: el fichero se colgaba por el intervalo del reloj. Ahora el intervalo lleva
  `unref`. Los casos nuevos de `play-screens-source` se escribieron después de conectar `main.js`: no tuvieron rojo.
- Mutantes: se aplicaron de uno en uno sobre 9c67c90, con los 8 ficheros de test de estas pantallas. Mueren los 21 y
  ninguno se cuelga:

| Mutante | Fallos |
|---|---|
| `recordOnce` sin `seen.includes` | 1 |
| `recordMatch` duplicado en `finishLocalMatch` | 5 |
| `recordMatch` duplicado en `showResults` (`main.js`; lo detecta solo el test de fuente) | 1 |
| `ARM_MS = 1` | 12 |
| sin rearmar en `waiting → final` | 9 |
| `arm()` sin cancelar el temporizador anterior | 6 |
| `claim` repetido | 2 |
| otra acción durante la reclamación | 1 |
| no quitar `fullscreenchange` | 1 |
| nombre del podio sin `esc` | 1 |
| `finish()` (`createHoleEnd`) sin cerrar la pausa | 1 |
| `onClose` sin `setIdle(false)` | 2 |
| reloj de la pausa sin `clearInterval` | 1 |
| resultado sin mirar las capas de encima | 4 |
| resultado sin comprobar `isConnected` | 4 |
| sin ignorar `e.repeat` | 1 |
| mostrar el resultado sin cerrar la pausa | 1 |
| salir de la espera sin preguntar | 3 |
| XP y resultado aunque el jugador se haya ido | 1 |
| pago repetido | 2 |
| navegar sin preguntar | 6 |

- `main.js` no se puede importar en Node. Sus decisiones están en módulos con tests de comportamiento, y la conexión
  solo tiene tests de fuente.
- **Sin verificar:** nada se ha visto en un navegador ni contra el servidor real. El comportamiento de
  `leave_tournament` y `_record_timed_hole` sale de leer las migraciones.

### Ronda 2 de arreglos (2026-11-30, rama `la-chaqueta-bionica-tarea-09-arreglos`)

Commits: 33d4ec5 (N1, N2, P3), c69b742 (P1), f29f67b (m2), 721e6c2 (m3, m4), 4faa0ee (N3, P2), 2181c63 (m1 y limpieza),
c00c850 (dos comprobaciones más) y el de este documento.

- `pnpm test`, sobre el código de c00c850: **tests 1780 · pass 1780 · fail 0** (antes 1688), 148 s.
- `pnpm run build`: `built in 2.88s`.
- Todos los hallazgos eran ciertos. En m2, el historial asíncrono salió de la app antes del arreglo.
- Rojo antes de verde:
  - por aserción: N2, P1 (`createHoleEnd`), m1, m2, m4 y P2. En m1 y m4 hizo falta un andamiaje con el comportamiento
    anterior, que no se guardó;
  - N1 falló por aserción, salvo los casos de reclamación fallida. Antes del arreglo, el rechazo sin capturar los
    cortaba, junto con otros casos del mismo fichero;
  - m3 falló porque el reintento no existía. `hole-timer-cancel` se escribió con el módulo ya hecho, así que no tuvo
    rojo propio;
  - N3 son tests de caracterización sobre el código extraído: en verde desde el principio. Lo que prueban lo dicen los
    mutantes. Los tests de fuente se ajustaron después de conectar `main.js`.
- Mutantes: 46, de uno en uno, con 14 ficheros de test. Los nombres M… son los de la revisión; el resto son
  nuevos. Mueren todos y ninguno se cuelga. m2f sobrevivió en la primera pasada: el test no comprobaba la espera. Con
  la aserción añadida, muere. «(fuente)» indica que solo lo detecta un test de fuente:

| Mutante | Fallos | Ficheros |
|---|---|---|
| M14 leave sin stopLive | 1 | play-lifecycle |
| M11 showResults sin mirar stopped tras el await | 4 | live-close |
| M13 active solo con juego | 1 | play-lifecycle |
| M10 ronda abierta sin searching | 2 | live-close, play-lifecycle |
| M9 la guarda ignora closing | 3 | live-close, play-lifecycle |
| M15 la espera ignora closing | 1 | live-close |
| M12 sin finished al cerrar la ronda | 1 | live-close |
| M17 sin finished tras el desempate | 1 | live-close |
| M6 push pregunta antes de isBusy | 1 | router-async |
| Final en vivo: pinta antes de stopLive | 5 | live-close |
| N1a no rearma al destaparse | 22 | result-screen-input |
| N1b no rearma tras reclamar | 1 | result-screen-input |
| N1c el foco vuelve a la revancha | 7 | result-screen-input |
| N1d una capa cerrandose sigue tapando | 1 | result-screen-input |
| N2a Enter pulsa Salir en la espera | 4 | play-layers, result-screen-input |
| N2b sin rearmar al cambiar round | 3 | result-screen-input |
| N2c sin devolver el foco al cambiar round | 5 | play-layers, result-screen-input |
| P1a finish sin comprobar su pantalla | 2 | play-layers |
| P1b finish con un juego liberado | 1 | play-layers |
| P1c cancel no cancela | 1 | hole-timer-cancel |
| P1d load sin cancelar (fuente) | 1 | hole-timer-cancel |
| P1e main: solo compara el juego (fuente) | 1 | play-screens-source |
| P2a el latido no reintenta | 4 | live-close |
| P2b dos cierres a la vez | 1 | live-close |
| P2c reintenta aunque haya salido | 2 | live-close |
| P2d match_not_found no corta | 1 | live-close |
| P2e cierra sin mirar si ha vuelto un rival | 1 | live-close |
| P2f redecide con el desempate ya jugado | 1 | live-close |
| P2g desempate con la ronda ya cerrada | 1 | live-close |
| P2h error de una partida de la que ya salio | 1 | live-close |
| m1a pausa con un aviso | 1 | play-layers |
| m1b la tecla del aviso llega al juego | 1 | play-layers |
| m1c el aviso no cierra la pausa | 1 | play-layers |
| m2a no aplaza nada | 11 | router-async |
| m2b aplaza solo hasta salir de onPop | 9 | router-async |
| m2c sin plazo si no llega el popstate | 2 | router-async |
| m2d al vencer el plazo no rehace el historial | 2 | router-async |
| m2e Adelante sin esperar su correccion | 1 | router-async |
| m2f el hash retenido se aplica sin esperar (tras añadir la aserción) | 1 | router-async |
| m2g un salto cruzado vuelve a llamar a la guarda | 1 | router-async |
| m3 fallo sin reintento | 1 | match-close |
| m4a solo registra si sigue en pantalla | 1 | match-close |
| m4b vuelve a sumar al enseñar el final | 3 | match-close |
| m4c main: el desempate cierra sin registrar (fuente) | 1 | play-screens-source |
| m4d salir tras el ultimo hoyo no cierra | 1 | match-close |
| m4e abandonar con empate cierra y registra | 1 | match-close |

- **Sin verificar:**
  - nada se ha visto en un navegador, en un móvil ni contra el servidor real. El historial asíncrono de los tests imita
    al del navegador, pero no lo sustituye;
  - `GolfGame` necesita WebGL: que `load`, `restart` y `dispose` cancelen el aviso solo se comprueba en el código
    fuente. También la conexión de `main.js` con los módulos;
  - `finish_match_tb`, el cierre de las mesas locales con servidor, no está en las migraciones del repo. No se ha
    podido comprobar que «Reintentar» sea seguro si el primer cierre llegó y solo se perdió la respuesta.
- **Sin cambiar:** Esc sobre «Sin conexión» pulsa «Reintentar», porque es el primer botón del aviso. El texto
  `pause.quitLiveDone` sigue diciendo solo que el premio llega.
