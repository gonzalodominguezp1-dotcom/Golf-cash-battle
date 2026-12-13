// Panel de la Parte 2 del tutorial guiado (dentro de la partida de práctica). Solo vista: el estado y cuándo se cumple
// cada paso viven en guidedTourRules.js; guidedTour.js le dice qué pintar.
// Va anclado arriba, debajo de la fila del HUD, y es estrecho: no tapa la bola ni la zona de tiro.
// Icono animado del gesto (dedo en móvil, ratón o tecla en ordenador), barra de pasos, ✓ al cumplir y avisos breves.
import { icon } from './icons.js';
import { t } from '../screens/texts/index.js';
import '../screens/texts/tutorial.js';
import { GAME_STEPS } from '../screens/guidedTourRules.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOTICE_MS = 3200;
const CHEER_MS = 1000;
const CONFETTI = 22;

// ---------- iconos de gesto (SVG; se animan con CSS transform/opacity) ----------
const finger = (cls = '') => `<g class="gg-finger ${cls}"><circle cx="0" cy="0" r="9" class="gg-tip"/><circle cx="0" cy="0" r="15" class="gg-halo"/></g>`;
const mouse = (btn) => `<g class="gg-mouse" transform="translate(32 34)">
  <rect x="-13" y="-20" width="26" height="40" rx="13" class="gg-body"/>
  <path d="M0 -20 V-4" class="gg-line"/>
  ${btn === 'left' ? '<path d="M-13 -7 V-7 A13 13 0 0 1 0 -20 V-4 H-13 Z" class="gg-btn"/>' : ''}
  ${btn === 'right' ? '<path d="M13 -7 A13 13 0 0 0 0 -20 V-4 H13 Z" class="gg-btn"/>' : ''}
  ${btn === 'wheel' ? '<rect x="-2.5" y="-15" width="5" height="9" rx="2.5" class="gg-btn gg-wheel"/>' : ''}
</g>`;
const ball = '<circle cx="32" cy="22" r="7" class="gg-ball"/>';
const arrowsX = '<path d="M8 54 l-5 -4 l5 -4 M56 54 l5 -4 l-5 -4 M5 50 H59" class="gg-arrow"/>';

function gestureSvg(step, device) {
  const m = device === 'mobile';
  let body = '';
  switch (step) {
    case 'look':
      body = m ? `${arrowsX}<g transform="translate(32 32)">${finger('gg-swipe')}</g>` : `${arrowsX}<g class="gg-swipe">${mouse('right')}</g>`;
      break;
    case 'zoom':
      body = m
        ? '<g transform="translate(32 32)"><g class="gg-pinch-a">' + finger() + '</g><g class="gg-pinch-b">' + finger() + '</g></g>'
        : mouse('wheel');
      break;
    case 'overview':
      body = m
        ? '<rect x="12" y="18" width="40" height="28" rx="6" class="gg-key"/><path d="M22 32 h20" class="gg-line"/><g transform="translate(40 40)">' + finger('gg-tap') + '</g>'
        : '<g class="gg-tap"><rect x="6" y="22" width="52" height="22" rx="6" class="gg-key"/><path d="M18 36 h28" class="gg-line"/></g>';
      break;
    case 'aim':
      body = m ? `${ball}<g transform="translate(32 24)">${finger('gg-aim')}</g>` : `${ball}<g class="gg-aim">${mouse('left')}</g>`;
      break;
    case 'power':
      body = `<rect x="52" y="8" width="8" height="48" rx="4" class="gg-bar"/><rect x="52" y="8" width="8" height="48" rx="4" class="gg-fill"/>${
        m ? `${ball}<g transform="translate(32 24)">${finger('gg-pull')}</g>` : `<g transform="translate(-6 0)">${mouse('left')}</g>`}`;
      break;
    case 'shoot':
      body = `<g class="gg-shot">${ball}</g>${m ? `<g transform="translate(32 26)">${finger('gg-flick')}</g>` : `<g class="gg-click">${mouse('left')}</g>`}`;
      break;
    case 'element':
      return `<span class="gg-icon">${icon('eye', { size: 40 })}</span>`;
    default: // sink
      return `<span class="gg-icon">${icon('flag', { size: 40 })}</span>`;
  }
  return `<svg class="gg gg-${step}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${body}</svg>`;
}

function confettiHtml() {
  const colors = ['#ffd447', '#10b981', '#38bdf8', '#ff6b8b', '#ffffff'];
  let out = '';
  for (let i = 0; i < CONFETTI; i++) {
    const x = Math.round(Math.random() * 100);
    const d = (Math.random() * 0.4).toFixed(2);
    const r = Math.round((Math.random() * 2 - 1) * 720);
    const dx = Math.round((Math.random() * 2 - 1) * 60);
    out += `<i style="left:${x}%;--dl:${d}s;--rot:${r}deg;--dx:${dx}px;background:${colors[i % colors.length]}"></i>`;
  }
  return out;
}

/**
 * mountPlayPanel(root, { device, calm, onSkip, onAction })
 *   render({ step: gameView, action: texto|null, element, hud }), mark(pos|null), notice(texto), celebrate(texto),
 *   place(hudEl), show(bool), finish({ onKeep, onHome }), actionButton(), finishEl, destroy()
 */
export function mountPlayPanel(root, { device = 'desktop', calm = false, onSkip, onAction }) {
  const el = document.createElement('section');
  el.className = 'gt-panel gt-glass';
  el.setAttribute('aria-label', t('tutorial.partGame'));
  el.innerHTML = `
    <div class="gt-panel-top">
      <span class="gt-part">${esc(t('tutorial.partGame'))}</span>
      <span class="gt-count" data-gp="count" aria-hidden="true"></span>
      <button type="button" class="tut-link gt-skip" data-gp="skip">${esc(t('tutorial.skip'))}</button>
    </div>
    <div class="gt-panel-main">
      <span class="gt-gesture" data-gp="gesture"></span>
      <div class="gt-panel-copy" data-gp="copy" aria-live="polite" aria-atomic="true"></div>
      <span class="gt-cheer" data-gp="cheer" aria-hidden="true">${icon('check', { size: 26 })}</span>
    </div>
    <ol class="gt-steps" data-gp="steps" aria-hidden="true">${GAME_STEPS.map(() => '<li></li>').join('')}</ol>
    <div class="gt-panel-actions" data-gp="actions" hidden><button type="button" class="primary gt-btn" data-gp="action"></button></div>
    <p class="gt-notice" data-gp="notice" role="status" hidden></p>`;
  root.append(el);
  const q = (k) => el.querySelector(`[data-gp="${k}"]`);
  q('skip').addEventListener('click', () => onSkip?.());
  q('action').addEventListener('click', () => onAction?.());

  const markEl = document.createElement('div');
  markEl.className = 'gt-mark';
  markEl.setAttribute('aria-hidden', 'true');
  markEl.hidden = true;
  root.append(markEl);

  let noticeTimer = 0;
  let cheerTimer = 0;
  let shownStep = null;
  let finishEl = null;
  let elementShown = null;

  function render({ step, action = null, element = null, hud = false }) {
    const s = step.id;
    q('count').textContent = t('tutorial.progressShort', { current: step.current, total: step.total });
    const lis = q('steps').children;
    for (let i = 0; i < lis.length; i++) {
      lis[i].className = i < step.index ? 'done' : i === step.index ? 'now' : '';
    }
    if (shownStep !== s) {
      q('gesture').innerHTML = gestureSvg(s, device);
      shownStep = s;
    }
    let text = '';
    if (s === 'element') text = t(element ? `tutorial.el.${element.kind}` : 'tutorial.el.none');
    else if (s !== 'hud') text = t(`tutorial.game.${s}.${device === 'mobile' ? 'mobile' : 'desktop'}`);
    elementShown = s === 'element' ? element : null;
    q('copy').innerHTML = `<h2 class="gt-h">${esc(t(`tutorial.game.${s}.t`))}</h2>${hud ? '' : `<p class="gt-p">${esc(text)}</p>`}
      ${s === 'element' && element ? `<p class="gt-sub" data-gp="off" hidden>${esc(t('tutorial.elementOff'))}</p>` : ''}`;
    el.classList.toggle('gt-panel-hud', hud);
    const act = q('actions');
    act.hidden = !action;
    if (action) q('action').textContent = action;
    if (s !== 'element') mark(null);
  }

  function mark(pos) {
    if (!pos) {
      markEl.hidden = true;
      const off = el.querySelector('[data-gp="off"]');
      if (off) off.hidden = !elementShown;
      return;
    }
    markEl.hidden = false;
    markEl.style.transform = `translate3d(${Math.round(pos.x)}px, ${Math.round(pos.y)}px, 0)`;
    const off = el.querySelector('[data-gp="off"]');
    if (off) off.hidden = true;
  }

  function notice(text) {
    const n = q('notice');
    n.textContent = text;
    n.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { n.hidden = true; }, NOTICE_MS);
  }

  function celebrate(text) {
    const c = q('cheer');
    c.setAttribute('data-label', text);
    el.classList.remove('gt-cheering');
    void el.offsetWidth; // reinicia la animación
    el.classList.add('gt-cheering');
    clearTimeout(cheerTimer);
    cheerTimer = setTimeout(() => el.classList.remove('gt-cheering'), CHEER_MS);
  }

  /** Debajo de la fila del HUD (que puede ocupar dos filas en móvil). */
  function place(hudEl) {
    const r = hudEl?.getBoundingClientRect?.();
    el.style.setProperty('--gt-top', `${Math.round((r?.bottom ?? 48) + 8)}px`);
  }

  function finish({ onKeep, onHome }) {
    el.hidden = true;
    markEl.hidden = true;
    finishEl = document.createElement('div');
    finishEl.className = 'gt-finish';
    finishEl.innerHTML = `
      <div class="tut-backdrop"></div>
      ${calm ? '' : `<div class="gt-confetti" aria-hidden="true">${confettiHtml()}</div>`}
      <div class="tut-card gt-glass gt-finish-card" role="dialog" aria-modal="true" aria-labelledby="gt-ft" aria-describedby="gt-fd">
        <span class="tut-badge gt-trophy" aria-hidden="true">${icon('trophy', { size: 44 })}</span>
        <p class="tut-kicker">${esc(t('tutorial.finishKicker'))}</p>
        <h2 class="tut-title" id="gt-ft"><span class="tut-shine">${esc(t('tutorial.finishTitle'))}</span></h2>
        <p class="tut-p" id="gt-fd">${esc(t('tutorial.finishText'))}</p>
        <div class="tut-actions gt-finish-actions">
          <button type="button" class="primary gt-btn" data-gt="keep">${esc(t('tutorial.keepPracticing'))}</button>
          <button type="button" class="ghost gt-btn" data-gt="home">${esc(t('tutorial.goHome'))}</button>
        </div>
      </div>`;
    root.append(finishEl);
    api.finishEl = finishEl;
    finishEl.querySelector('[data-gt="keep"]').addEventListener('click', () => onKeep?.());
    finishEl.querySelector('[data-gt="home"]').addEventListener('click', () => onHome?.());
    finishEl.querySelector('[data-gt="keep"]').focus({ preventScroll: true });
  }

  const api = {
    el,
    finishEl: null,
    render,
    mark,
    notice,
    celebrate,
    place,
    finish,
    show(on) { el.hidden = !on; if (!on) markEl.hidden = true; },
    actionButton: () => (!q('actions').hidden ? q('action') : null),
    destroy() {
      clearTimeout(noticeTimer);
      clearTimeout(cheerTimer);
      el.remove();
      markEl.remove();
      finishEl?.remove();
    },
  };
  return api;
}
