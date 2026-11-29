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
| `recordOnce()` | ~1548 → `main.js:1570` | se queda igual |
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
  - si ya habías terminado tu ronda (`finished_at` no nulo) o la partida no está `open`: no hace nada (sales sin coste);
  - en el desempate (ronda completa, sin distancia): `_max_tail` no añade nada, pero tu desempate queda nulo y el
    reparto lo ordena como `coalesce(tiebreak, 1e6)` (`:121`): **pierdes el desempate**;
  - antes de empezar (`started_at` nulo, solo en la sala): devuelve la entrada. No aplica a la pausa.

  Texto real de `quitWarning` para «en vivo» (sustituye al del prompt, que era correcto pero incompleto):
  - faltan hoyos: «Si sales ahora abandonas: este hoyo y los que te faltan cuentan con el máximo de golpes. La entrada
    de {fee} no se devuelve.»
  - en el desempate: «Si sales ahora pierdes el desempate. La entrada de {fee} no se devuelve.»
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
   ├─ p.pause-clock[aria-live=polite]      solo con reloj en marcha (§3.4)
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
- Pantalla completa: escucha `fullscreenchange` (fuera el `setTimeout(100)`).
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

`holesLeft` se calcula sin cambiar la firma de `playScreen` (la tarea 5 la toca):
- en vivo: `match.holes - match.me.holesPlayed`;
- en práctica: `match.holes - match.myHoles.filter(Boolean).length`;
- `tiebreak = !!course.noCup`.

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

### 3.6 «Atrás» del navegador sin `confirm()` (`backGuard`, `main.js:177-188`)

**Decisión:** `pauseMenu.js` exporta también `openQuitConfirm(root, { text, onQuit, onCancel })`, el mismo pie de
confirmación en una tarjeta suelta (`.pause.is-standalone`). `backGuard` lo usa con `quitWarning({ mode: 'live',
... })`.

Si hay `ResultScreen` abierta (estado `waiting`), «atrás» = su «Salir al lobby», sin confirmar. Con la ronda
terminada, `leave` no penaliza (§0.5).

---

## 4. ResultScreen

### 4.1 Estructura común

```
div.rs.rs--<state>.tier--<id>.<foilClass>[role=dialog][aria-modal=true][aria-labelledby=rs-title]   fixed; inset:0; z-index:9
├─ div.rs-bg[aria-hidden]       .rs-veil (degradado sobre el 3D) | .rs-foil + .rs-glow + .rs-parts (sin juego detrás)
│                               victoria: .rs-rays + .rs-confetti (48 piezas, una vez)
├─ div.rs-scroll                contenido que hace scroll en móvil (padding-bottom = alto de .rs-actions)
│  ├─ header.rs-hero[aria-live=polite]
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
  - Esc y Espacio se paran y no hacen nada. Así no abren la pausa ni la vista del mapa en el juego de detrás, y nunca
    disparan una acción destructiva.
- **Decisión:** el foco inicial va al botón principal (Revancha en `final`, Siguiente hoyo en `hole`, Salir al lobby
  en `waiting`). Los botones de acción **no responden durante los primeros 900 ms** (400 ms con movimiento reducido),
  que es cuando aparecen. El toque que metió la bola puede caer sobre «Revancha · 5»; es la regla de juego
  responsable del §3.7 del prompt.
- Doble clic: `disabled` al primer clic en todos los botones de acción.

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
  - pierdes: «Bote {coin}{fmt(pot)}» apagado + `nearMiss`;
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
- Posición provisional: «De momento vas {n}.º (provisional)», de `liveStandings` entre humanos.
- `.rs-card` con tus golpes.
- Texto de hoy: «Si alguien se desconecta, en menos de un minuto se le da por terminado. Si sales, el premio te llega
  igual al saldo.» (`main.js:1670`). Es cierto: `leave` no hace nada con la ronda terminada.
- Acción única: «Salir al lobby».
- `update()` repinta solo los nodos que cambian y no recrea la raíz (sin parpadeo). `aria-live` anuncia el cambio de
  quién falta.
- Paso a `final`: `update(finalModel)` sobre la misma raíz. Cambia `rs--waiting` por `rs--final`, la medalla cae
  (`translateY(-40px) scale(.6)` → 1), el premio cuenta y aparecen podio, progreso, objetivo y acciones con el
  escalonado del §5.5 del prompt.

### 4.5 Aviso de desempate (B)

Sigue siendo un `.overlay` corto (lo reconoce el Enter global y lo borran los `.overlay` remove de siempre). Lo
construye `tiebreakNotice({ tied, total, meTied, autoSecs, onPlay })` en `resultScreen.js`:
- `div.overlay.rs-tie.tier--<id>`, con `backdrop-filter: none` en `resultScreen.css`;
- cabecera VS con `avatarHtml` de cada empatado;
- título «¡Empate a {total}!»;
- explicación de una línea;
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

Un solo punto de pintado:

```js
let resultView = null;                       // controlador vivo de la ResultScreen
function showResultScreen(model) {           // el ÚNICO sitio que pinta un resultado
  if (resultView?.isOpen) return resultView.update(model);
  resultView = mountResultScreen(app, model);
  if (game && !game.disposed) game.setIdle?.(true);   // §3.8
}
function closeResultScreen() { resultView?.close(); resultView = null; }
```

- `closeResultScreen()` se llama desde `releasePlay()` y `keepPlay()`. Así cualquier `paintApp` (siguiente hoyo,
  Modo Libre, desempate) o `goHome` la retira y suelta su listener de teclado. `keepPlay` sigue sin `dispose` ni
  `releasePlay`, que es lo que exige `tests/hole-window-rules.test.js:71-75`.
- Sin juego detrás (reentrada: `enterLive` → `showLiveResults` con `match.me.finished`, `main.js:1219`):
  `paintApp(h('<main class="rs-host"></main>'))` antes de montar. Retira la pantalla del router igual que hacía
  `paintLive`, y el modelo lleva `backdrop: 'table'`.
- `gameGuard` con resultado abierto: «atrás» = acción de salida del estado. Con la pausa abierta, `openSettingsMenu`
  no hace nada si `resultView?.isOpen`.

### 5.1 Cambios en los flujos

- `playHole` `onDone` (`main.js:886-897`): `.then((standings) => last ? afterLastHole(match) :
  showResultScreen(practiceHoleModel(...)))`. Antes guarda `match.lastHole = { strokes, par, dq }`. `nextToPrepare` y
  `prepareNextHole` no se mueven.
- «Siguiente hoyo» en `hole`: `await waitNextHole(); if (!resultView?.isOpen) return; playHole(match, index + 1, {
  reuse: true })`. Es el mismo literal que busca `hole-window-rules.test.js:82`.
- `playTiebreak` `onDone`: `setTimeout(() => showResults(match, distances), 1400)`. `simulateTiebreak` llama a
  `showResults(match, distances)`.
- `showResults` construye el modelo `final` de práctica.
- `showLiveResults`, en este orden:
  1. preámbulo de hoy (`finish`/`status`);
  2. `if (!open) { const gained = recordOnce(...); stopLive(); return showFinal(...) }`, con `stopLive()` **siempre**
     antes de `showResultScreen(` en la rama cerrada, venga o no `gained`;
  3. si no, `showResultScreen(waitingModel)` sin `stopLive` y con `live.onStatus` que llama de nuevo a
     `showLiveResults` cuando cambia `status:pendientes`. Como `.rs` no es `.overlay`, el `.overlay` remove del
     preámbulo no la toca y el repintado es `update()` en el sitio.
- `showRoundWait`: desaparece. `decideAfterRound` (`main.js:1482`) llama a `showResultScreen(waitingModel(live))`.
- `liveTiebreak`: `closeResultScreen()` al empezar y el `h(...)` del aviso (`:1521-1529`) se sustituye por
  `tiebreakNotice(...)`. **No se toca el `map` de `rivals` (`:1536-1544`)**, que es zona de la tarea 5.
- `playFreePlay` `onDone` → `freePlayResult(courseIndex, course, strokes, g.distanceToCup())`. Es una función no
  exportada (G era `export`, pero nadie la importa) y contiene los dos `playFreePlay(..., { reuse: true })`.

### 5.2 Pausa del render (§5.5 del prompt)

**Decisión:** un método mínimo `GolfGame.setIdle(on)`:
- `on`: `if (this.running) { this.running = false; this.renderer.setAnimationLoop(null) }`;
- `!on`: `if (!this.running && !this.disposed) this.#startLoop()`.

Hoy el juego sigue a 60 fps detrás del resultado. Todos los `load()` ya rearrancan el bucle si `!this.running`
(`GolfGame.js:233, 256, 272, 290`), así que siguiente hoyo, repetir y desempate vuelven solos. `prepareNext` no usa el
bucle (lo prueba `hole-window-rules.test.js:91-97`). Se llama a `setIdle(true)` al montar la ResultScreen; `close()`
llama a `onClose` → `game?.setIdle?.(false)` si el juego sigue vivo.

---

## 6. Modelo de datos (lo que `main.js` pasa)

Los textos los saca el componente con `resultRules` y `t()`. `main.js` solo pasa datos. Tipos: `Row = { id, name,
color, isBot, me, position, total, payout?, tiebreak?, scores?, avatar, frame }`, con `avatar` y `frame` de
`seatAvatar(p)`. `Hole = { strokes, par } | null`.

### 6.1 `mountResultScreen(root, model)` → `{ el, isOpen, update(model), close() }`

Común a los tres estados:

```
state: 'hole'|'waiting'|'final'
mode: 'free'|'practice'|'local'|'live'
tier: { id, name, entryFee } | null      // null en Modo Libre → tier--practice rarity-uncommon
backdrop: 'game'|'table'
card: Hole[]                              // longitud = hoyos de la partida (1 en Modo Libre)
onClose?: () => void
```

`hole`:
```
hole: { index, holes, courseName, par, strokes, dq, distance: number|null }   // distance solo en desempate de Modo Libre
standings: Row[] | null                                                    // práctica: de recordHole; Modo Libre: null
actions: { onNext?, onRetry?, onMap?, onExit?, nextNumber: number|null }
```

`waiting`:
```
pending: Row[]                    // humanos online sin ronda cerrada (match.players, como showRoundWait/E)
clock: { secs, at } | null        // foto de deadlineTick al entrar; at = Date.now()
provisional: { position, of } | null   // de liveRanking(live).humans
note: true                        // muestra el texto de desconexión/premio
actions: { onExit }
```

`final`:
```
status: 'settled'|'cancelled'|'practice'
me: { position, of, payout, total }
ranking: Row[]                    // humanos por puesto + bots al final (liveRanking.rows / result.ranking)
winnerTotal: number
tiebreak: { mine, best, position } | null     // metros; práctica: distances; vivo: match.me.tiebreak
lastHole: { strokes, par, dq } | null         // solo práctica
money: { pot, commission, prize } | null      // null en práctica gratis
gained: { xp, levelBefore, level: { level, into, need } } | null
prestige: { name, style } | null              // prestigeUnlocked(gained, framesUnlocked) + frameStyle
streak: number                                // progress.state.streak
pendingRewards: number                        // progress.claimable.length
goal: { skinId, name, text, ratio, thumbHtml } | null   // nextGoal + ball(skin, 56)
actions: { onAgain, onTables, onExit, onClaim }
```

Correspondencia con el código de hoy:
- práctica: `result.me.position`, `PLAYERS_PER_MATCH`, `result.pot/commission/prize`, `match.myHoles`;
- en vivo: `me.position` (cancelada: `mine.position`), `match.players.length` (cancelada: `all.length`),
  `match.pot/commission/prize` y `me.scores` + `COURSES[match.courses[i]].par`.

Esto sale tal cual de `main.js:1036-1056` y `:1630-1643`.

### 6.2 `tiebreakNotice(o)` → elemento `.overlay`

`{ tier, tied: Row[], total, meTied, autoSecs: 5|null, onPlay }`.

### 6.3 `openPauseMenu(root, o)` → `{ el, isOpen, close({ silent }) }`

```
mode: 'free'|'practice'|'live'
tier: { id, name, entryFee } | null
title: { holeIndex, holes, tiebreak, courseNumber }     // → pauseTitle()
chips: { par, strokes, courseName }
quit: { entryFee, holesLeft, tiebreak }                  // → quitWarning()
clock: () => number | null                               // segundos; null = sin aviso
canFullscreen: boolean
isOverview: boolean
mountSettings: (host) => { destroy }                     // envuelve mountSettingsPanel(host, { layout: 'modal', section: lastSection(), onQuality })
actions: { onResume, onOverview, onRestart?, onMap?, onQuit }
```

Pantalla completa y sonido los lleva el propio menú: `document.fullscreenElement` / `fullscreenchange` y
`settings.peek()` / `settings.patch` / `settings.subscribe`, importado de `../settings/settings.js`.

`openQuitConfirm(root, { text, onQuit, onCancel })` → `{ close() }`.

### 6.4 Reglas puras

`resultRules.js`:
- `verdict`, `nearMiss`, `scoreLabel`, `scoreTone`, `cardSummary`, `nextGoal`, `streakLine`, `againLabel`: firmas del
  §5.4 del prompt, salvo `againLabel` (§4.2);
- `podiumOrder(rows)` → `[2.º, 1.º, 3.º]` + `meOutside`;
- `legalLine(...)`, `prizeLine(...)`, `holeHero({ strokes, par, dq, distance })`, `waitingTitle(n)`;
- `prestigeUnlocked(gained, framesUnlocked)` (recibe la función para seguir puro).

`pauseRules.js`:
- `quitWarning`, `pauseTitle`, `pauseChips`, `clockLine({ mode, secs })`.

Las dos importan solo `t()` (`screens/texts/index.js`) y `fmt` (`screens/shared.js`, ya importable en Node: lo usan
10 tests).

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
| XP sumada dos veces al recargar | `recordOnce` intacto; test de que el modelo sin `gained` pinta «XP ya sumada» y no `+N XP` |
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
- «Otra mesa» y «Mapa» no cierran el resultado: lo cierra `leavePlay` al entrar la pantalla destino (evita ver el juego un instante). «Revancha» sí lo cierra antes.
- `playScreen` recibe un parámetro opcional nuevo `courseNumber` (título de la pausa en Modo Libre).
- El test de CSS admite `backdrop-filter: none` (solo anula el desenfoque del `.overlay` en `.rs-tie`).

### Sin verificar
Nada se ha visto en navegador (regla del dueño). Todo lo visual y de temporización está sin comprobar a ojo.

### Checklist manual (§9 del prompt)
Escritorio 1280x720 y 1920x1080, vertical 390x844 y 360x740, horizontal 844x390:
- [ ] Pausa: abrir con Esc y con el botón de Ajustes; reanudar con Enter, Esc, X y clic en el velo; pantalla completa refleja el estado real; sonido on/off cambia icono y texto; «Ver el campo» cierra y activa la vista; en vivo (y en práctica con límite) el aviso del reloj cuenta; Salir pide confirmación con el texto de cada modo (Libre, práctica, vivo con hoyos, vivo en desempate); Esc cancela la confirmación sin cerrar; la pantalla de Ajustes del menú sigue igual; «atrás» del navegador en vivo abre la tarjeta de salida.
- [ ] Resultado: Modo Libre (embocar, repetir, siguiente, mapa, lobby; desempate libre «A N m de la diana») · práctica (entre hoyos, último hoyo directo al final con franja, empate + desempate con distancias dentro del final) · en vivo (esperando con quién falta y reloj, transición en el sitio a final; ganar con count-up y monedas; perder con «a N golpes»; solo bots con entrada devuelta; recargar con la partida acabada: misma pantalla, sin XP duplicada) · recompensas: botón Abrir y salir sin abrir · revancha con y sin saldo · movimiento reducido activado.
- [ ] Los botones no responden en los primeros 900 ms; Esc y Espacio no abren pausa ni mapa por debajo.
- [ ] En ningún tamaño hace falta scroll para ver Revancha ni Seguir jugando.
