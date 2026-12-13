// Tutorial guiado (spec 02-DOCS/wiki/sdd/specs/tutorial-guiado.md). Una sola instancia a la vez; la crea tutorial.js.
// Fases (reglas puras en src/screens/guidedTourRules.js, única fuente de verdad del estado):
//   welcome  popup de bienvenida (modal).
//   ui       focos sobre los botones reales del hub. #app inert, foco atrapado en el bocadillo.
//   maps     foco en la rejilla de Mapas. El Lobby, los atajos y «atrás» no navegan hasta elegir un hoyo.
//   game     partida de práctica: panel arriba (guidedPlay.js). Las teclas del juego siguen funcionando.
// El progreso se guarda en localStorage (gcb.tutorialProgress.<uid>) en cada cambio; al terminar o saltar se borra.
// close('suspend') quita la vista y conserva el progreso (p. ej. al empezar una partida en vivo).
import './skinReveal.css'; // rayos (.sr-rays) del popup de bienvenida
import './tutorial.css';
import { sfx } from '../game/audio.js';
import { icon } from './icons.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/tutorial.js';
import {
  startGuided, planUi, uiView, uiNext, uiPrev, chooseMap, leavePlay, gameEvent, gameView, skipTour,
  serialize, progressKey, blocksNav as rulesBlockNav, canChooseMap, unionRect, tourKey, playKey,
  sampleEvents, gameSnapshot, tapHandlers, playGone, continueDue, holeElements, nearestElement, touchesElement, projectPoint, hudPlan,
  isForeignRoute,
} from '../screens/guidedTourRules.js';
import { createSpotlight } from './spotlight.js';
import { mountPlayPanel } from './guidedPlay.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const WAIT_MS = 15000; // espera máxima a que aparezca el hub o la rejilla de Mapas
const COINS = 14;
const GESTURES = ['pointerdown', 'touchend'];

const UI_ICON = {
  play: 'play', tables: 'coins', practice: 'robot', maps: 'map', friends: 'users', ranking: 'trophy', skins: 'skins',
  achievements: 'medal', account: 'user', wallet: 'coins', settings: 'gear', news: 'news', go: 'flag',
};
/** Botones del HUD de la partida -> selectores (el de ajustes tiene versión móvil y de ordenador). */
const HUD_SEL = {
  overview: '.map-btn', settings: '.settings-btn-hud, .desktop-esc-hint', restart: '.restart-btn', maps: '.map-select-btn',
  sound: '.mute', fullscreen: '.fullscreen', strokes: '[data-stroke-marker]',
};

const visible = (el) => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
  && getComputedStyle(el).display !== 'none';

function coinsHtml() {
  let out = '';
  for (let i = 0; i < COINS; i++) {
    const x = Math.round(Math.random() * 100);
    const d = (Math.random() * 1.2).toFixed(2);
    const dur = (2.2 + Math.random() * 1.4).toFixed(2);
    const s = Math.round(22 + Math.random() * 20);
    const r = Math.round((Math.random() * 2 - 1) * 540);
    out += `<img class="tut-coin" src="/splash/coin.png" alt="" draggable="false" style="left:${x}%;width:${s}px;--dl:${d}s;--du:${dur}s;--rot:${r}deg">`;
  }
  return out;
}

/**
 * env: { routeId(), goHub(), goMaps(), goHome(), app (#app) }.
 * Devuelve { promise, close(result), blocksNav(), playHooks(courseIndex), onRoute(id), phase() }.
 */
export function createGuidedTour({ uid = 'local', storage = null, name = '', device = 'desktop', vibrate = false, welcome = false, initial = null, env, now = () => Date.now() }) {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  const calm = reduced();
  const opener = document.activeElement;
  const app = env.app ?? document.getElementById('app');
  const appWasInert = !!app?.inert;
  let state = initial ?? startGuided();
  let closed = false;
  let waitTimer = 0;
  let confirmEl = null;
  let play = null; // { view, course, getGame, restart, held }
  let playLoop = 0;
  let frames = 0;
  let reattachSince = 0; // reinicio del hoyo pedido: la pantalla nueva llega cuando carga el motor
  let playRoute = null; // ruta en la que se juega (Mapas): otra ruta = salió de la partida
  let stepSince = 0; // cuándo empezó el paso de juego actual (para ofrecer «Continuar»)
  let continueShown = false;
  let pauseHidden = false; // el panel y el foco se quitan mientras el menú de pausa está abierto
  let prevSnap = null;
  let element = null; // elemento del paso 'element'
  let lockedGame = null; // juego al que el tutorial puso `locked` (paso de botones del HUD y final)
  let lobbyLocked = null;
  let hudList = [];
  let finishing = false;

  const root = document.createElement('div');
  root.className = `tut-root gt-root${calm ? ' tut-calm' : ''}`;
  document.body.append(root);
  const spot = createSpotlight(root, { win: window });
  spot.hide();
  let bubble = null; // bocadillo de la Parte 1 / Mapas / botones del HUD
  let card = null; // popup de bienvenida
  let panel = null; // panel de la Parte 2

  // ---------- guardar ----------
  const key = progressKey(uid);
  function save() {
    try {
      const raw = serialize(state);
      if (raw) storage?.setItem(key, raw);
      else storage?.removeItem(key);
    } catch { /* sin localStorage: el tutorial sigue, solo no se retoma */ }
  }
  const markSeen = () => { try { storage?.setItem(`gcb.tutorialSeen.${uid}`, '1'); } catch { /* idem */ } };

  // ---------- teclado ----------
  const focusables = (scope) => [...(scope?.querySelectorAll(FOCUSABLE) ?? [])].filter((el) => !el.closest('[hidden]'));
  const modalScope = () => confirmEl ?? (finishing ? panel?.finishEl : null) ?? card ?? (state.phase === 'ui' ? bubble : null);

  function onKey(e) {
    const modal = modalScope();
    if (state.phase === 'game' && !modal) {
      // Parte 2: las teclas del juego siguen; Enter pulsa el botón del panel o del bocadillo si lo hay
      // con el menú de pausa abierto las teclas son suyas (Enter en sus ajustes no pulsa «Entendido»)
      const paused = !!play?.getGame()?.paused;
      const inPause = !!e.target?.closest?.('.pause, .sp');
      if (paused || inPause) return;
      const btn = bubble?.querySelector('[data-gt="next"]') ?? panel?.actionButton();
      // en el paso del HUD el juego está quieto: Espacio también es «Siguiente» (y no abre la vista general debajo)
      const key = state.game === 'hud' && e.key === ' ' ? 'Enter' : e.key;
      if (playKey({ key, hasAction: !!btn, paused, inPause }) === 'action') {
        e.preventDefault();
        e.stopPropagation();
        btn.click();
        return;
      }
      // un botón del panel con el foco no se pulsa con Espacio: Espacio es del juego (vista general)
      if (e.key === ' ' && root.contains(document.activeElement)) {
        e.preventDefault();
        document.activeElement.blur?.();
      }
      return;
    }
    e.stopPropagation(); // los atajos globales (1-6, Esc = atrás, M) no actúan bajo el tutorial
    if (cheering) celebrate(e);
    const free = !modal && state.phase === 'maps';
    const list = focusables(modal ?? bubble);
    const v = state.phase === 'ui' && !confirmEl ? uiView(state, plan()) : { first: true, last: true };
    const { action, index } = tourKey({
      key: e.key, shiftKey: e.shiftKey, focus: list.indexOf(document.activeElement), count: list.length,
      first: v.first || !!confirmEl || !!card, last: v.last || !!confirmEl || !!card, free,
    });
    if (action === 'pass' || action === 'none') return;
    e.preventDefault();
    if (action === 'block') return;
    if (action === 'confirm') {
      if (confirmEl) confirmEl.querySelector('[data-gt="stay"]')?.click();
      else if (!finishing) askSkip();
    } else if (action === 'focus') list[index]?.focus();
    else if (action === 'refocus') primary()?.focus({ preventScroll: true });
    else if (action === 'next') next();
    else if (action === 'prev') back();
  }
  // el foco que se escapa del modal vuelve a él (en Mapas y en partida el foco es libre)
  function onFocusIn(e) {
    const modal = modalScope();
    if (modal && !modal.contains(e.target)) primary()?.focus({ preventScroll: true });
  }
  const primary = () => {
    const modal = modalScope();
    return modal?.querySelector('[data-gt="stay"], [data-gt="start"], [data-gt="next"], [data-gt="keep"]') ?? focusables(modal)[0];
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocusIn, true);

  // ---------- celebración de la bienvenida (como antes: sonido y vibración en el primer gesto) ----------
  let cheering = false;
  let soundDone = false;
  let buzzDone = !vibrate;
  function celebrate(e) {
    if (e?.key === 'Escape' || e?.target?.closest?.('[data-gt="skip"]')) return;
    if (!soundDone && sfx.reward.reveal(2) > 0) {
      soundDone = true;
      setTimeout(() => sfx.coins(), 350);
    }
    if (!buzzDone) buzzDone = navigator.vibrate?.([40, 30, 90]) !== false;
    if (soundDone && buzzDone) stopCheer();
  }
  function stopCheer() {
    cheering = false;
    for (const ev of GESTURES) root.removeEventListener(ev, celebrate, true);
  }
  const tap = () => sfx.tap();

  // ---------- pintar cada fase ----------
  function clearBubble() {
    bubble?.remove();
    bubble = null;
    spot.hide();
  }
  function clearCard() {
    card?.remove();
    card = null;
  }
  function setInert(on) {
    if (app) app.inert = on ? true : appWasInert;
    document.body.classList.toggle('sk-noscroll', on);
  }
  function stopWait() {
    clearInterval(waitTimer);
    waitTimer = 0;
  }
  /** Espera a que `ready()` sea cierto (pantalla montada) y entonces pinta. Si no llega, se suspende. */
  function waitFor(ready, then) {
    stopWait();
    if (ready()) return then();
    const since = Date.now();
    waitTimer = setInterval(() => {
      if (closed) return stopWait();
      if (ready()) { stopWait(); then(); } else if (Date.now() - since > WAIT_MS) { stopWait(); close('suspend'); }
    }, 120);
  }

  function render() {
    if (closed) return;
    root.dataset.phase = state.phase;
    root.classList.toggle('gt-free', state.phase === 'maps' || state.phase === 'game');
    if (state.phase !== 'welcome') clearCard();
    if (state.phase !== 'maps') unlockLobby();
    if (state.phase === 'welcome') return paintWelcome();
    if (state.phase === 'ui') {
      setInert(true);
      if (env.routeId() !== 'hub') env.goHub();
      return waitFor(() => env.routeId() === 'hub' && !!app?.querySelector('[data-hub="play"]'), paintUi);
    }
    if (state.phase === 'maps') {
      if (env.routeId() !== 'maps') env.goMaps();
      // camino de Mapas (p. ej. tras salir de la partida al hub): lo de debajo no se pulsa hasta llegar.
      // Si Mapas no llega en WAIT_MS, se suspende (y se quita el inert)
      const there = env.routeId() === 'maps';
      setInert(!there);
      if (there) stopWait();
      else waitFor(() => env.routeId() === 'maps', () => setInert(false));
      // sin espera con plazo: la rejilla llega tarde (vistas previas) o se repinta al reintentar; el foco la busca
      // en cada recolocación y bloquea el Lobby en cuanto existe
      return paintMaps();
    }
    if (state.phase === 'game') {
      setInert(false);
      clearBubble();
      return renderGame();
    }
  }

  function paintWelcome() {
    setInert(true);
    clearBubble();
    clearCard();
    cheering = welcome;
    card = document.createElement('div');
    card.className = 'gt-welcome-wrap';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'gt-wt');
    card.style.cssText = '--c:#ffd447;--k:3;--s4:0.25s';
    card.innerHTML = `
      <div class="tut-backdrop"></div>
      <div class="sr-rays tut-rays" aria-hidden="true"></div>
      ${calm || !welcome ? '' : `<div class="tut-coins" aria-hidden="true">${coinsHtml()}</div>`}
      <div class="tut-card tut-welcome gt-glass">
        <span class="tut-badge" aria-hidden="true">${icon(welcome ? 'check' : 'flag', { size: 44 })}</span>
        <p class="tut-kicker">${esc(t(welcome ? 'tutorial.welcomeKicker' : 'tutorial.replayKicker'))}</p>
        <h2 class="tut-title" id="gt-wt"><span class="tut-shine">${esc(t('tutorial.welcomeTitle'))}</span></h2>
        ${name ? `<p class="tut-name">${esc(t('tutorial.welcomeName', { name }))}</p>` : ''}
        <p class="tut-p">${esc(t('tutorial.welcomeText'))}</p>
        <ol class="gt-parts">
          <li><b aria-hidden="true">1</b><span>${esc(t('tutorial.welcomePart1'))}</span></li>
          <li><b aria-hidden="true">2</b><span>${esc(t('tutorial.welcomePart2'))}</span></li>
        </ol>
        <div class="tut-actions tut-actions-welcome">
          <button type="button" class="primary tut-start" data-gt="start">${icon('play', { size: 22 })}${esc(t('tutorial.start'))}</button>
          <button type="button" class="tut-link" data-gt="skip">${esc(t('tutorial.skip'))}</button>
        </div>
      </div>`;
    root.append(card);
    card.querySelector('[data-gt="start"]').addEventListener('click', () => { tap(); stopCheer(); next(); });
    card.querySelector('[data-gt="skip"]').addEventListener('click', () => askSkip());
    if (welcome) {
      for (const ev of GESTURES) root.addEventListener(ev, celebrate, true);
      celebrate();
    }
    card.querySelector('[data-gt="start"]').focus({ preventScroll: true });
  }

  // ---------- Parte 1 ----------
  function hubButton(k) {
    return app?.querySelector(`.hub [data-hub="${k}"]`) ?? null;
  }
  function plan() {
    const present = [];
    const locked = {};
    for (const el of app?.querySelectorAll('.hub [data-hub]') ?? []) {
      if (!visible(el)) continue;
      const k = el.dataset.hub;
      present.push(k);
      // el nombre accesible del botón bloqueado lleva el motivo: «Amigos y grupo, bloqueado: requiere cuenta»
      if (el.dataset.locked === '1') locked[k] = (el.getAttribute('aria-label') ?? '').split(': ').slice(1).join(': ') || '—';
    }
    return planUi({ present, locked });
  }

  function makeBubble(cls = '') {
    clearBubble();
    bubble = document.createElement('div');
    bubble.className = `gt-bubble gt-glass ${cls}`;
    bubble.setAttribute('role', 'dialog');
    bubble.setAttribute('aria-modal', state.phase === 'ui' ? 'true' : 'false');
    bubble.setAttribute('aria-labelledby', 'gt-bt');
    root.append(bubble);
    return bubble;
  }

  function paintUi() {
    const p = plan();
    const v = uiView(state, p);
    const hadFocus = bubble?.contains(document.activeElement) ? document.activeElement.dataset?.gt : null;
    const b = makeBubble(calm ? '' : 'gt-enter');
    b.innerHTML = `
      <div class="gt-bubble-top">
        <span class="gt-part">${esc(t('tutorial.partUi'))}</span>
        <span class="gt-count" aria-hidden="true">${esc(t('tutorial.progressShort', { current: v.current, total: v.total }))}</span>
      </div>
      <div class="gt-meter" role="progressbar" aria-valuemin="1" aria-valuemax="${v.total}" aria-valuenow="${v.current}"
        aria-valuetext="${esc(t('tutorial.progress', { current: v.current, total: v.total }))}"><i style="--p:${(v.current / v.total).toFixed(3)}"></i></div>
      <div class="gt-bubble-body" aria-live="polite">
        <span class="gt-ico" aria-hidden="true">${icon(UI_ICON[v.id] ?? 'flag', { size: 30 })}</span>
        <div>
          <h2 class="gt-h" id="gt-bt">${esc(t(`tutorial.ui.${v.id}.t`))}</h2>
          <p class="gt-p">${esc(t(`tutorial.ui.${v.id}.d`))}</p>
          ${v.locked ? `<p class="gt-lock">${icon('lock', { size: 16 })}${esc(t('tutorial.lockedNote', { reason: v.locked }))}</p>` : ''}
        </div>
      </div>
      <div class="gt-actions">
        <button type="button" class="tut-link gt-skip" data-gt="skip">${esc(t('tutorial.skip'))}</button>
        <span class="gt-grow"></span>
        ${v.first ? '' : `<button type="button" class="ghost gt-btn" data-gt="back">${esc(t('tutorial.back'))}</button>`}
        <button type="button" class="primary gt-btn" data-gt="next">${esc(v.last ? t('tutorial.goButton') : t('tutorial.next'))}</button>
      </div>`;
    b.querySelector('[data-gt="skip"]').addEventListener('click', () => askSkip());
    b.querySelector('[data-gt="back"]')?.addEventListener('click', () => back());
    b.querySelector('[data-gt="next"]').addEventListener('click', () => next());
    const targets = v.targets;
    spot.show({ target: () => unionRect(targets.map((k) => hubButton(k)?.getBoundingClientRect())), bubble: b, pad: 10 });
    const want = hadFocus && b.querySelector(`[data-gt="${hadFocus}"]`);
    (want || b.querySelector('[data-gt="next"]')).focus({ preventScroll: true });
  }

  function next() {
    if (state.phase === 'welcome' || state.phase === 'ui') {
      tap();
      state = uiNext(state, plan());
      save();
      render();
    }
  }
  function back() {
    if (state.phase !== 'ui') return;
    tap();
    state = uiPrev(state, plan());
    save();
    paintUi();
  }

  // ---------- Mapas ----------
  function grid() { return app?.querySelector('.maps-grid') ?? null; }
  function lockLobby() {
    const btn = app?.querySelector('[data-lobby]');
    if (!btn || lobbyLocked === btn) return;
    unlockLobby();
    lobbyLocked = btn;
    btn.inert = true;
    btn.setAttribute('aria-disabled', 'true');
    btn.classList.add('gt-blocked');
    app?.querySelector('.freeplay-select')?.classList.add('gt-maps-pad'); // la última tarjeta no queda bajo el bocadillo
  }
  function unlockLobby() {
    if (!lobbyLocked) return;
    lobbyLocked.inert = false;
    lobbyLocked.removeAttribute('aria-disabled');
    lobbyLocked.classList.remove('gt-blocked');
    lobbyLocked = null;
    app?.querySelector('.gt-maps-pad')?.classList.remove('gt-maps-pad');
  }
  // el desempate no tiene hoyo: en el tutorial no se ofrece
  function hideTiebreak() {
    const tb = grid()?.querySelector('[data-play="tiebreak"]')?.closest('.map-card');
    tb?.classList.add('gt-gone'); // .map-card pone display: flex, que ganaría a [hidden]
  }

  function paintMaps() {
    const resumed = !!state.game;
    const b = makeBubble(`gt-dock${calm ? '' : ' gt-enter'}`);
    b.innerHTML = `
      <div class="gt-bubble-top">
        <span class="gt-part">${esc(t('tutorial.partUi'))}</span>
        <button type="button" class="tut-link gt-skip" data-gt="skip">${esc(t('tutorial.skip'))}</button>
      </div>
      <div class="gt-bubble-body" aria-live="polite">
        <span class="gt-ico" aria-hidden="true">${icon('map', { size: 30 })}</span>
        <div>
          <h2 class="gt-h" id="gt-bt">${esc(t('tutorial.mapsTitle'))}</h2>
          <p class="gt-p">${esc(t(resumed ? 'tutorial.mapsResume' : 'tutorial.mapsText'))}</p>
        </div>
      </div>`;
    b.querySelector('[data-gt="skip"]').addEventListener('click', () => askSkip());
    spot.show({
      target: () => {
        if (state.phase !== 'maps') return null;
        lockLobby(); // la pantalla de Mapas se vuelve a montar al reintentar: se vuelve a bloquear
        hideTiebreak();
        const g = grid();
        if (!g) return null;
        const r = g.getBoundingClientRect();
        const top = Math.max(r.top, 0);
        const bottom = Math.min(r.bottom, b.getBoundingClientRect().top - 8);
        return { left: r.left, top, width: r.width, height: Math.max(0, bottom - top) };
      },
      bubble: null,
      pad: 6,
    });
  }

  // ---------- Parte 2 ----------
  function hudVisible() {
    const vis = [];
    for (const [k, sel] of Object.entries(HUD_SEL)) {
      const el = [...(play?.view.querySelectorAll(sel) ?? [])].find(visible);
      if (el) vis.push(k);
    }
    return hudPlan(vis);
  }
  const hudEl = (k) => [...(play?.view.querySelectorAll(HUD_SEL[k]) ?? [])].find(visible) ?? null;

  function lockGame(on) {
    const g = play?.getGame();
    if (on && g && !g.disposed) {
      if (lockedGame !== g) {
        unlockGame();
        lockedGame = g;
        g.locked = true;
      }
      g.exitPointerLock?.();
    } else if (!on) unlockGame();
  }
  function unlockGame() {
    if (lockedGame && !lockedGame.disposed) lockedGame.locked = false;
    lockedGame = null;
  }

  function ensurePanel() {
    if (panel) return panel;
    panel = mountPlayPanel(root, {
      device, calm,
      onSkip: () => askSkip(),
      // «Entendido» (elemento) o «Continuar» (red de seguridad de los pasos que no se hacen con teclado)
      onAction: () => dispatch(continueShown ? { type: 'continue' } : { type: 'ack', hudCount: hudList.length }),
    });
    return panel;
  }

  function renderGame() {
    if (!play || state.phase !== 'game') return;
    if (play.getGame()?.paused) return hideForPause(); // al reanudar, el bucle lo vuelve a pintar
    pauseHidden = false;
    continueShown = false; // solo los pasos de cámara y apuntado lo vuelven a calcular abajo
    const v = gameView(state);
    const p = ensurePanel();
    p.show(true);
    p.place(play.view.querySelector('.hud'));
    root.classList.toggle('gt-hudstep', v.id === 'hud'); // el oscuro tapa el HUD: se explica, no se pulsa
    if (v.id === 'hud') {
      lockGame(true);
      hudList = hudVisible();
      p.render({ step: v, action: null, hud: true });
      paintHudBubble(v);
      return;
    }
    clearBubble();
    lockGame(false);
    if (v.id === 'element') {
      const g = play.getGame();
      if (!element) element = nearestElement(holeElements(play.course), g?.ball ?? { x: 0, z: 0 });
      g?.exitPointerLock?.(); // para poder pulsar «Entendido»
      p.render({ step: v, action: t('tutorial.understood'), element });
      return;
    }
    element = null;
    p.mark(null);
    continueShown = continueDue({ step: v.id, since: stepSince, now: now() });
    p.render({ step: v, action: continueShown ? t('tutorial.continue') : null });
  }

  function paintHudBubble(v) {
    const i = Math.min(v.hud, Math.max(0, hudList.length - 1));
    const k = hudList[i];
    const b = makeBubble(`gt-hud${calm ? '' : ' gt-enter'}`);
    const n = Math.max(1, hudList.length);
    b.innerHTML = `
      <div class="gt-bubble-top">
        <span class="gt-part">${esc(t('tutorial.game.hud.t'))}</span>
        <span class="gt-count" aria-hidden="true">${esc(t('tutorial.progressShort', { current: i + 1, total: n }))}</span>
      </div>
      <div class="gt-bubble-body" aria-live="polite">
        <p class="gt-p" id="gt-bt">${esc(k ? t(`tutorial.hud.${k}`) : t('tutorial.hud.settings'))}</p>
      </div>
      <div class="gt-actions">
        <button type="button" class="tut-link gt-skip" data-gt="skip">${esc(t('tutorial.skip'))}</button>
        <span class="gt-grow"></span>
        <button type="button" class="primary gt-btn" data-gt="next">${esc(t('tutorial.next'))}</button>
      </div>`;
    b.querySelector('[data-gt="skip"]').addEventListener('click', () => askSkip());
    b.querySelector('[data-gt="next"]').addEventListener('click', () => { tap(); dispatch({ type: 'ack', hudCount: hudList.length }); });
    spot.show({ target: () => hudEl(k)?.getBoundingClientRect() ?? null, bubble: b, pad: 8 });
    b.querySelector('[data-gt="next"]').focus({ preventScroll: true });
  }

  function dispatch(ev) {
    if (closed || state.phase !== 'game') return null;
    const before = state.game;
    const r = gameEvent(state, ev);
    if (r.notice) panel?.notice(t(`tutorial.notice.${r.notice}`));
    if (r.effect === 'retee') {
      panel?.notice(t('tutorial.retee'));
      const restart = play?.restart;
      setTimeout(() => { if (!closed) restart?.(); }, 0); // fuera del aviso del juego que se va a liberar
      return r;
    }
    if (r.state === state) return r;
    state = r.state;
    if (r.done.length) {
      panel?.celebrate(t('tutorial.stepDone'));
      if (vibrate) navigator.vibrate?.(18);
    }
    if (r.effect === 'finish') {
      save(); // fase 'done': se borra el progreso
      markSeen();
      showFinish();
      return r;
    }
    if (state.game !== before) {
      save(); // solo al cambiar de paso: onAim llega en cada fotograma
      stepSince = now();
    }
    if (state.game !== before || before === 'hud') renderGame();
    return r;
  }

  function showFinish() {
    finishing = true;
    clearBubble();
    lockGame(true);
    stopLoop();
    sfx.reward?.reveal?.(2);
    setTimeout(() => sfx.coins?.(), 350);
    if (vibrate) navigator.vibrate?.([40, 30, 90]);
    const held = play?.held;
    ensurePanel().finish({
      onKeep: () => { tap(); finishClose(); held?.(); }, // el resultado del hoyo (Siguiente, Repetir, Mapas) sale ahora
      onHome: () => { tap(); finishClose(); env.goHome(); },
    });
  }
  function finishClose() {
    unlockGame();
    close('finish');
  }

  /** Menú de pausa abierto: fuera el panel, el bocadillo y el foco (el panel quedaría encima de la hoja de pausa). */
  function hideForPause() {
    pauseHidden = true;
    panel?.show(false);
    panel?.mark(null);
    clearBubble();
    root.classList.remove('gt-hudstep');
  }

  // muestra la cámara y la bola en cada fotograma mientras dura la Parte 2
  function loop() {
    playLoop = requestAnimationFrame(loop);
    if (!play) return;
    const gone = playGone({ connected: play.view.isConnected, reattachSince, now: Date.now() });
    if (gone === 'leave') return leave();
    if (gone === 'wait') return;
    const g = play.getGame();
    if (g?.paused) {
      if (!pauseHidden) hideForPause();
      return;
    }
    if (pauseHidden) {
      // se reanudó: vuelve el panel (y el bocadillo del HUD). El plazo de «Continuar» cuenta de nuevo desde aquí,
      // salvo que ya se estuviera ofreciendo.
      if (!continueShown) stepSince = now();
      renderGame();
    }
    if (++frames % 30 === 0) panel?.place(play.view.querySelector('.hud')); // el HUD cambia de filas al girar
    if (!continueShown && continueDue({ step: state.game, since: stepSince, now: now() })) {
      g?.exitPointerLock?.(); // para poder pulsar «Continuar»
      renderGame();
      panel?.notice(t('tutorial.continueHint')); // región viva del panel (role=status)
    }
    const snap = gameSnapshot(g);
    if (!snap) return;
    for (const ev of sampleEvents(prevSnap, snap)) {
      dispatch(ev);
      if (!play) return;
    }
    prevSnap = snap;
    if (state.phase === 'game' && state.game === 'element' && element) {
      if (touchesElement(element, g.ball)) { dispatch({ type: 'touch' }); return; }
      const canvas = g.renderer?.domElement;
      const pos = canvas && g.camera ? projectPoint(g.camera.matrixWorldInverse?.elements, g.camera.projectionMatrix?.elements, element.x, 0.1, element.z, canvas.getBoundingClientRect()) : null;
      panel?.mark(pos);
    }
  }
  function startLoop() {
    if (!playLoop) playLoop = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (playLoop) cancelAnimationFrame(playLoop);
    playLoop = 0;
  }

  /**
   * La pantalla de partida se fue (Mapas del HUD, salir desde la pausa): vuelve a Mapas recordando el paso.
   * El estado cambia al momento (navegación y teclas bloqueadas desde ya); ir a Mapas se hace en una microtarea
   * para no navegar dentro del aviso del router.
   */
  function leave() {
    if (state.phase !== 'game') return;
    stopLoop();
    unlockGame();
    play = null;
    prevSnap = null;
    element = null;
    panel?.show(false);
    panel?.mark(null);
    clearBubble();
    reattachSince = 0;
    pauseHidden = false;
    root.classList.remove('gt-hudstep');
    state = leavePlay(state);
    save();
    // vuelve a Mapas (también si salió al inicio desde la pausa: el tutorial sigue donde estaba, o se salta)
    queueMicrotask(() => render());
  }

  /**
   * main.js lo llama desde playFreePlay. En Mapas (o ya en partida: reiniciar pinta otra pantalla) devuelve los
   * enganches; si no toca (otra fase, desempate) devuelve null y la partida sigue como siempre.
   */
  function playHooks(courseIndex) {
    if (closed || !canChooseMap(courseIndex)) return null;
    if (state.phase === 'maps') {
      state = chooseMap(state, courseIndex);
      save();
      clearBubble();
      unlockLobby();
      render();
    } else if (state.phase !== 'game') return null;
    else reattachSince = Date.now(); // reiniciar: la pantalla vieja se va y la nueva llega al cargar el motor
    playRoute = env.routeId();
    return {
      started({ view, course, getGame, restart }) {
        if (closed || state.phase !== 'game') return; // salió mientras cargaba el motor
        play = { view, course, getGame, restart, held: null };
        reattachSince = 0;
        pauseHidden = false;
        stepSince = now(); // el plazo de «Continuar» cuenta desde que se ve el paso
        continueShown = false;
        prevSnap = null;
        element = null;
        root.classList.add('gt-free');
        startLoop();
        renderGame();
      },
      wrap: (handlers) => tapHandlers(handlers, (name, args, original) => {
        if (closed || state.phase !== 'game') return null;
        switch (name) {
          case 'onAim': dispatch({ type: 'aim', p: args[0] ?? 0 }); break;
          case 'onStroke': if (args[0] > 0) dispatch({ type: 'stroke' }); break;
          case 'onOverviewChange': dispatch({ type: 'overview', on: !!args[0] }); break;
          case 'onWater': dispatch({ type: 'water' }); break;
          case 'onOut': dispatch({ type: 'out' }); break;
          case 'onLava': dispatch({ type: 'lava' }); break;
          case 'onFall': dispatch({ type: 'fall' }); break;
          case 'onSunk': {
            if (play) play.held = original; // el final del hoyo (resultado) espera a «Seguir practicando»
            const r = dispatch({ type: 'sunk' });
            if (r?.effect === 'finish' || r?.effect === 'retee') return 'hold';
            if (play) play.held = null;
            break;
          }
          default: break;
        }
        return null;
      }),
    };
  }

  // ---------- saltar ----------
  function askSkip() {
    if (confirmEl || closed) return;
    const g = play?.getGame();
    const wasLocked = g?.locked;
    if (g && !g.disposed) { g.locked = true; g.exitPointerLock?.(); }
    const from = document.activeElement;
    confirmEl = document.createElement('div');
    confirmEl.className = 'gt-confirm';
    confirmEl.innerHTML = `
      <div class="gt-confirm-card gt-glass" role="alertdialog" aria-modal="true" aria-labelledby="gt-ct" aria-describedby="gt-cd">
        <h2 class="gt-h" id="gt-ct">${esc(t('tutorial.skipTitle'))}</h2>
        <p class="gt-p" id="gt-cd">${esc(t('tutorial.skipText'))}</p>
        <div class="gt-actions">
          <button type="button" class="ghost gt-btn" data-gt="leave">${esc(t('tutorial.skipYes'))}</button>
          <button type="button" class="primary gt-btn" data-gt="stay">${esc(t('tutorial.skipNo'))}</button>
        </div>
      </div>`;
    root.append(confirmEl);
    const done = () => {
      confirmEl?.remove();
      confirmEl = null;
      if (g && !g.disposed && lockedGame !== g) g.locked = !!wasLocked;
    };
    confirmEl.querySelector('[data-gt="stay"]').addEventListener('click', () => {
      done();
      // en partida el foco no vuelve al panel: las teclas son del juego
      if (state.phase === 'game') document.activeElement?.blur?.();
      else if (from?.isConnected) from.focus?.({ preventScroll: true });
    });
    confirmEl.querySelector('[data-gt="leave"]').addEventListener('click', () => { done(); close('skip'); });
    confirmEl.querySelector('[data-gt="stay"]').focus({ preventScroll: true });
  }

  // ---------- cerrar ----------
  /** 'skip' y 'finish' borran el progreso y lo marcan visto; 'suspend' lo conserva para retomarlo. */
  function close(result) {
    if (closed) return;
    closed = true;
    stopWait();
    stopLoop();
    stopCheer();
    unlockGame();
    unlockLobby();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocusIn, true);
    if (result === 'suspend') save();
    else {
      state = skipTour(state);
      save();
      markSeen();
    }
    setInert(false);
    spot.destroy();
    panel?.destroy();
    root.classList.add('tut-out');
    setTimeout(() => root.remove(), calm ? 0 : 220);
    if (opener?.isConnected && state.phase !== 'game') opener.focus?.({ preventScroll: true });
    resolve(result);
  }

  // si la primera pintura falla, se suspende (quita el inert de #app) y el error llega a quien abrió
  try {
    render();
  } catch (err) {
    close('suspend');
    throw err;
  }

  return {
    promise,
    close,
    phase: () => state.phase,
    blocksNav: () => !closed && rulesBlockNav(state),
    playHooks,
    onRoute(id) {
      if (closed) return;
      // salir de la partida al inicio (pausa -> salir): a Mapas al momento, sin dejar el hub libre.
      // Otra ruta (el grupo entra en una sala, etc.): no se arrastra al jugador; se suspende y se retoma en el hub
      if (state.phase === 'game' && id !== playRoute) {
        if (id === 'hub') leave();
        else close('suspend');
      } else if (isForeignRoute(state.phase, id)) close('suspend'); // sala del grupo, etc.: se retoma en el hub
      else if (state.phase === 'maps' && id === 'maps') render();
      else if (state.phase === 'ui' && id === 'hub' && !waitTimer) render();
    },
  };
}
