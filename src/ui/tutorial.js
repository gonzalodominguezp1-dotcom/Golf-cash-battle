import './skinReveal.css'; // rayos giratorios (.sr-rays) del revelado de skins
import './tutorial.css';
import { sfx } from '../game/audio.js';
import { icon } from './icons.js';
import { HOLE_TIME_LIMIT, PLATFORM_COMMISSION, SECOND_PLACE_BONUS } from '../config.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/tutorial.js';
import { startTour, nextStep, prevStep, toggleDevice, tourView, tutorialKey, firstPaint } from '../screens/tutorialRules.js';

// Popup de bienvenida tras verificar el email y tutorial por pasos.
//   openTutorial({ welcome: true, name, device, go, vibrate }) -> Promise<'skip'|'go'>
//   closeTutorial() lo cierra como «Saltar» (p. ej. al empezar una partida en vivo).
// Sin `welcome` arranca directo en el primer paso («Ver tutorial»). Un solo tutorial abierto a la vez.
// Teclado: el oyente va en `document` en captura, así que las teclas se paran antes de llegar a los atajos
// de main.js (en `window`) aunque el foco esté fuera de la tarjeta. #app queda `inert` mientras está abierto.
// Tab atrapado dentro, Esc = saltar, flechas = atrás/siguiente (reglas en tutorialKey).
// Sonido y vibración de celebración: el audio solo existe tras un gesto, así que si al abrir aún no suena,
// se lanzan en el primer toque o tecla dentro del diálogo (también al pulsar «Empezar tutorial»).

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const COINS = 16;
const GESTURES = ['pointerdown', 'touchend']; // las teclas llegan por onKey

const STEP_ICON = { intro: 'flag', controls: 'clubs', timer: 'hourglass', tables: 'coins', skins: 'skins', friends: 'users', finish: 'play' };

let open = null;
export const closeTutorial = () => open?.close('skip');

function coinsHtml() {
  let out = '';
  for (let i = 0; i < COINS; i++) {
    const x = Math.round(Math.random() * 100);
    const d = (Math.random() * 1.4).toFixed(2);
    const dur = (2.2 + Math.random() * 1.6).toFixed(2);
    const s = Math.round(22 + Math.random() * 22);
    const r = Math.round((Math.random() * 2 - 1) * 540);
    out += `<img class="tut-coin" src="/splash/coin.png" alt="" draggable="false" style="left:${x}%;width:${s}px;--dl:${d}s;--du:${dur}s;--rot:${r}deg">`;
  }
  return out;
}

function stepBody(v) {
  switch (v.id) {
    case 'controls': {
      const m = v.device === 'mobile';
      const lines = m ? ['mobileShot', 'mobileCamera', 'mobilePinch'] : ['desktopShot', 'desktopCamera', 'desktopKeys'];
      return `<h2 class="tut-h" id="tut-h">${esc(t(m ? 'tutorial.controlsTitleMobile' : 'tutorial.controlsTitleDesktop'))}</h2>
        <ul class="tut-list">${lines.map((k) => `<li>${esc(t(`tutorial.${k}`))}</li>`).join('')}</ul>
        <button type="button" class="ghost tut-swap" data-tut="swap">${esc(t(m ? 'tutorial.showDesktop' : 'tutorial.showMobile'))}</button>`;
    }
    case 'timer':
      return `<h2 class="tut-h" id="tut-h">${esc(t('tutorial.timerTitle'))}</h2><p class="tut-p">${esc(t('tutorial.timerText', { s: HOLE_TIME_LIMIT }))}</p>`;
    case 'tables':
      return `<h2 class="tut-h" id="tut-h">${esc(t('tutorial.tablesTitle'))}</h2><p class="tut-p">${esc(t('tutorial.tablesText', { pct: Math.round(PLATFORM_COMMISSION * 100), bonus: Math.round(SECOND_PLACE_BONUS * 100) }))}</p><p class="tut-note">${esc(t('tutorial.tablesNote'))}</p>`;
    case 'finish':
      return `<h2 class="tut-h tut-h-big" id="tut-h">${esc(t('tutorial.finishTitle'))}</h2><p class="tut-p">${esc(t('tutorial.finishText'))}</p>`;
    default:
      return `<h2 class="tut-h" id="tut-h">${esc(t(`tutorial.${v.id}Title`))}</h2><p class="tut-p">${esc(t(`tutorial.${v.id}Text`))}</p>`;
  }
}

export function openTutorial({ welcome = false, name = '', device = 'desktop', go = () => {}, vibrate = false } = {}) {
  if (open) return open.promise;
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  const calm = reduced();
  const opener = document.activeElement;
  const root = document.createElement('div');
  root.className = `tut-root${calm ? ' tut-calm' : ''}`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'tut-h');
  document.body.append(root);
  document.body.classList.add('sk-noscroll');
  // el hub de debajo no recibe foco ni clics mientras está abierto
  const app = document.getElementById('app');
  const appWasInert = !!app?.inert;
  if (app) app.inert = true;

  let tour = startTour(device);
  let closed = false;

  const close = (result, target) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocusIn, true);
    stopGestures();
    if (app) app.inert = appWasInert;
    document.body.classList.remove('sk-noscroll');
    root.classList.add('tut-out');
    setTimeout(() => root.remove(), calm ? 0 : 220);
    open = null;
    if (target) go(target);
    else if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    resolve(result);
  };
  open = { promise, close };

  const focusables = () => [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[hidden]'));
  const primary = () => root.querySelector('[data-tut="start"], [data-tut="next"]');
  function onKey(e) {
    e.stopPropagation(); // los atajos globales (1-6, Esc = atrás, Enter) no deben actuar bajo el diálogo
    if (cheering) celebrate(e);
    const list = focusables();
    const v = tourView(tour);
    const { action, index } = tutorialKey({
      key: e.key, shiftKey: e.shiftKey, phase: root.dataset.phase,
      focus: list.indexOf(document.activeElement), count: list.length, first: v.first, last: v.last,
    });
    if (action === 'none') return;
    if (action === 'refocus') { primary()?.focus({ preventScroll: true }); return; }
    e.preventDefault();
    if (action === 'skip') close('skip');
    else if (action === 'focus') list[index].focus();
    else if (action === 'next') move(nextStep(tour));
    else if (action === 'prev') move(prevStep(tour));
  }
  // el foco que se escapa (a un aviso fuera de #app, por ejemplo) vuelve a la tarjeta
  function onFocusIn(e) {
    if (!root.contains(e.target)) primary()?.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocusIn, true);

  const tap = () => sfx.tap();

  // celebración: al abrir si ya hay audio; si no, en el primer gesto dentro del diálogo (main.js
  // desbloquea el audio en `document` en captura, antes que estos oyentes de `root`)
  let cheering = welcome;
  let soundDone = false;
  let buzzDone = !vibrate;
  function celebrate(e) {
    // saltar no celebra
    if (e?.key === 'Escape' || e?.target?.closest?.('[data-tut="skip"]')) return;
    if (!soundDone && sfx.reward.reveal(2) > 0) {
      soundDone = true;
      setTimeout(() => sfx.coins(), 350);
    }
    // sin gesto previo el navegador ignora la vibración y devuelve false: se reintenta en el siguiente
    if (!buzzDone) buzzDone = navigator.vibrate?.([40, 30, 90]) !== false;
    if (soundDone && buzzDone) stopGestures();
  }
  function stopGestures() {
    cheering = false;
    for (const ev of GESTURES) root.removeEventListener(ev, celebrate, true);
  }
  // en silencio reveal() devuelve 0: se reintenta en cada gesto hasta salir del popup (no suena, como debe)
  if (welcome) for (const ev of GESTURES) root.addEventListener(ev, celebrate, true);

  function paintWelcome() {
    root.dataset.phase = 'welcome';
    root.style.cssText = '--c:#ffd447;--k:3;--s4:0.25s';
    root.innerHTML = `
      <div class="tut-backdrop"></div>
      <div class="sr-rays tut-rays" aria-hidden="true"></div>
      ${calm ? '' : `<div class="tut-coins" aria-hidden="true">${coinsHtml()}</div>`}
      <div class="tut-card tut-welcome">
        <span class="tut-badge" aria-hidden="true">${icon('check', { size: 44 })}</span>
        <p class="tut-kicker">${esc(t('tutorial.welcomeKicker'))}</p>
        <h2 class="tut-title" id="tut-h"><span class="tut-shine">${esc(t('tutorial.welcomeTitle'))}</span></h2>
        ${name ? `<p class="tut-name">${esc(t('tutorial.welcomeName', { name }))}</p>` : ''}
        <p class="tut-p">${esc(t('tutorial.welcomeText'))}</p>
        <div class="tut-actions tut-actions-welcome">
          <button type="button" class="primary tut-start" data-tut="start">${icon('play', { size: 22 })}${esc(t('tutorial.start'))}</button>
          <button type="button" class="tut-link" data-tut="skip">${esc(t('tutorial.skip'))}</button>
        </div>
      </div>`;
    root.querySelector('[data-tut="start"]').addEventListener('click', () => { tap(); stopGestures(); paintTour(); });
    root.querySelector('[data-tut="skip"]').addEventListener('click', () => close('skip'));
    celebrate();
    root.querySelector('[data-tut="start"]').focus({ preventScroll: true });
  }

  function move(next) {
    tap();
    tour = next;
    paintStep();
  }

  function paintTour() {
    root.dataset.phase = 'tour';
    root.style.cssText = '';
    root.innerHTML = `
      <div class="tut-backdrop"></div>
      <div class="tut-card tut-step">
        <div class="tut-top">
          <div class="tut-bar" role="progressbar" aria-valuemin="1" data-tut="bar"><i></i></div>
          <button type="button" class="tut-link tut-skip" data-tut="skip">${esc(t('tutorial.skip'))}</button>
        </div>
        <div class="tut-body" data-tut="body" aria-live="polite"></div>
        <div class="tut-actions">
          <button type="button" class="ghost tut-back" data-tut="back">${esc(t('tutorial.back'))}</button>
          <button type="button" class="primary tut-next" data-tut="next"></button>
        </div>
      </div>`;
    root.querySelector('[data-tut="skip"]').addEventListener('click', () => close('skip'));
    root.querySelector('[data-tut="back"]').addEventListener('click', () => move(prevStep(tour)));
    root.querySelector('[data-tut="next"]').addEventListener('click', () => {
      const v = tourView(tour);
      if (!v.last) return move(nextStep(tour));
      tap();
      close('go', 'freeplay');
    });
    paintStep();
    root.querySelector('[data-tut="next"]').focus({ preventScroll: true });
  }

  function paintStep() {
    const v = tourView(tour);
    const bar = root.querySelector('[data-tut="bar"]');
    bar.style.setProperty('--pct', `${v.pct}%`);
    bar.setAttribute('aria-valuemax', String(v.total));
    bar.setAttribute('aria-valuenow', String(v.current));
    bar.setAttribute('aria-valuetext', t('tutorial.progress', { current: v.current, total: v.total }));
    const body = root.querySelector('[data-tut="body"]');
    const hadFocus = root.contains(document.activeElement) ? document.activeElement.dataset?.tut : null;
    body.innerHTML = `<span class="tut-ill tut-ill-${v.id}" aria-hidden="true">${icon(STEP_ICON[v.id], { size: 64 })}</span>
      <p class="tut-count">${esc(t('tutorial.progress', { current: v.current, total: v.total }))}</p>
      ${stepBody(v)}`;
    body.querySelector('[data-tut="swap"]')?.addEventListener('click', () => { tap(); tour = toggleDevice(tour); paintStep(); });
    const back = root.querySelector('[data-tut="back"]');
    back.hidden = v.first;
    const next = root.querySelector('[data-tut="next"]');
    next.textContent = v.last ? t('tutorial.finishFreeplay') : t('tutorial.next');
    next.classList.toggle('tut-go', v.last);
    // el foco no se pierde al repintar: vuelve al botón que lo tenía (o a Siguiente si ya no está)
    const want = hadFocus && root.querySelector(`[data-tut="${hadFocus}"]:not([hidden])`);
    (want || next).focus({ preventScroll: true });
  }

  // si la primera pintura falla, se cierra (quita el inert de #app) y el error llega a quien abrió
  firstPaint(() => (welcome ? paintWelcome() : paintTour()), close);
  return promise;
}
