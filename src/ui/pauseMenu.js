// Menú de pausa de la partida («vestuario del caddie»). Capa propia (.pause), no un .overlay: así stopLive() y los
// `.overlay` remove de main.js no la borran sin querer y el Enter/Esc global no pulsa su primer botón a ciegas.
import './pauseMenu.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/pause.js';
import { icon } from './icons.js';
import { onControl, swallow } from './keys.js';
import { coin, esc, h } from '../screens/shared.js';
import { settings as globalSettings } from '../settings/settings.js';
import { pauseTitle, pauseChips, quitWarning, clockLine } from './pauseRules.js';
import { tierRootClass } from './matchmakingRules.js';
import { installDocHidden } from './matchmakingView.js';

const CLOSE_MS = 160;
const FOCUSABLE = 'button:not([disabled]), summary, input, select, textarea, [tabindex]:not([tabindex="-1"])';
const mq = (q) => (typeof matchMedia === 'function' ? matchMedia(q).matches : false);

/** Pie de confirmación: aviso + «Seguir jugando» (primario) + «Salir» (peligro). */
function confirmFoot(text) {
  return `
    <p class="pause-warn" role="alert">${esc(text)}</p>
    <div class="pause-confirm">
      <button type="button" class="pause-keep">${icon('play')}${esc(t('pause.resume'))}</button>
      <button type="button" class="pause-out danger">${icon('logout')}${esc(t('pause.quitNow'))}</button>
    </div>`;
}

/** Atrapa el foco dentro de `box` con Tab / Shift+Tab. Devuelve true si lo ha movido. */
function trapTab(e, box) {
  const items = [...box.querySelectorAll(FOCUSABLE)].filter((n) => !n.closest?.('details:not([open]) > :not(summary)'));
  if (!items.length) return false;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !box.contains(active))) { last.focus(); return true; }
  if (!e.shiftKey && (active === last || !box.contains(active))) { first.focus(); return true; }
  return false;
}

/**
 * Espacio y teclas mantenidas, igual en la pausa y en la confirmación. Espacio nunca llega al juego (alternaría la
 * vista del mapa) y en un control lo sigue pulsando el navegador. Devuelve true si la tecla ya está resuelta.
 */
function commonKeys(e) {
  if (e.code !== 'Space' && e.code !== 'Enter') return false;
  const inSettings = !!e.target?.closest?.('.sp');
  if (e.code === 'Space') swallow(e);
  if (e.repeat && !inSettings) { // con el foco en un botón, el navegador generaría el clic
    e.preventDefault();
    swallow(e);
    return true;
  }
  if (e.code !== 'Space') return false;
  if (!inSettings && !onControl(e)) e.preventDefault();
  return true;
}

/** Sigue abierta. Si la pantalla se repintó sin cerrarla, la cierra aquí. */
function stillOpen(el, open, close) {
  if (open && !el.isConnected) close({ silent: true });
  return open && el.isConnected;
}

function remove(el) {
  el.classList.add('is-closing');
  // sigue tapando el juego mientras se anima, pero sus botones ya no hacen nada
  el.addEventListener('click', (e) => { e.preventDefault(); swallow(e); }, true);
  const timer = setTimeout(() => el.remove(), CLOSE_MS);
  timer?.unref?.();
}

/**
 * Pie de confirmación de salida en una tarjeta suelta (para el «atrás» del navegador, sin juego abierto).
 * `{ text, tier?, onQuit }` → `{ el, isOpen, close({ silent }) }`. Cancelar solo la cierra.
 */
export function openQuitConfirm(root, { text, tier = null, onQuit }) {
  installDocHidden();
  const el = h(`
    <div class="pause is-standalone ${tierRootClass(tier)}" role="alertdialog" aria-modal="true" aria-label="${esc(t('pause.quit'))}">
      <div class="pause-scrim"></div>
      <section class="pause-panel"><footer class="pause-foot is-confirm">${confirmFoot(text)}</footer></section>
    </div>`);
  const opener = document.activeElement;
  let open = true;
  const close = ({ silent = false } = {}) => {
    if (!open) return false;
    open = false;
    window.removeEventListener('keydown', onKey, true);
    if (silent) el.remove();
    else remove(el);
    return true;
  };
  const cancel = () => { if (close()) opener?.focus?.(); };
  const onKey = (e) => {
    if (!stillOpen(el, open, close) || commonKeys(e)) return;
    if (e.code === 'Escape') { e.preventDefault(); swallow(e); cancel(); }
    else if (e.code === 'Enter') swallow(e); // el botón con foco lo pulsa el navegador; nadie más lo procesa
    else if (e.code === 'Tab' && trapTab(e, el.querySelector('.pause-panel'))) e.preventDefault();
  };
  window.addEventListener('keydown', onKey, true);
  el.querySelector('.pause-keep').addEventListener('click', cancel);
  el.querySelector('.pause-scrim').addEventListener('click', cancel);
  el.querySelector('.pause-out').addEventListener('click', () => { if (close()) onQuit?.(); });
  root.append(el);
  el.querySelector('.pause-keep').focus?.();
  return {
    el,
    get isOpen() { return stillOpen(el, open, close); },
    close,
  };
}

/**
 * Abre el menú de pausa. El juego lo pausa quien llama (main.js); aquí vive la interfaz.
 * Ver el contrato en 02-DOCS/wiki/ftd/pantallas-partida-rediseno.md §6.3.
 */
export function openPauseMenu(root, o) {
  installDocHidden();
  const store = o.settingsStore ?? globalSettings;
  const free = o.mode === 'free';
  const chips = pauseChips({ ...o.chips, tier: free ? null : o.tier });
  const chipHtml = chips
    .map((c) => `<li data-chip="${c.key}">${esc(c.text)}${c.fee ? ` ${coin(c.fee)}` : ''}</li>`)
    .join('');
  const el = h(`
    <div class="pause ${tierRootClass(o.tier)}" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="pause-scrim"></div>
      <section class="pause-panel">
        <span class="pause-grip" aria-hidden="true"></span>
        <div class="pause-main">
          <header class="pause-head">
            <span class="pause-kicker">${esc(t('pause.kicker'))}</span>
            <h2 id="pause-title">${esc(pauseTitle({ mode: o.mode, ...o.title }))}</h2>
            <ul class="pause-context">${chipHtml}</ul>
            <button type="button" class="pause-close" aria-label="${esc(t('pause.closeLabel'))}">${icon('close')}</button>
          </header>
          <p class="pause-clock" hidden></p>
          <button type="button" class="pause-resume">${icon('play')}<span>${esc(t('pause.resume'))}</span></button>
          <div class="pause-quick" role="group" aria-label="${esc(t('pause.quickLabel'))}">
            ${o.canFullscreen ? `<button type="button" class="pause-q" data-q="fullscreen" aria-pressed="false"><span class="pause-q-ico">${icon('fullscreen')}</span><span class="pause-q-txt">${esc(t('pause.fullscreen'))}</span></button>` : ''}
            <button type="button" class="pause-q" data-q="overview" aria-pressed="${!!o.isOverview}"><span class="pause-q-ico">${icon('eye')}</span><span class="pause-q-txt">${esc(t('pause.overview'))}</span></button>
            <button type="button" class="pause-q" data-q="sound" aria-pressed="false"><span class="pause-q-ico">${icon('sound')}</span><span class="pause-q-txt"></span></button>
            ${free && o.actions.onRestart ? `<button type="button" class="pause-q" data-q="restart"><span class="pause-q-ico">${icon('restart')}</span><span class="pause-q-txt">${esc(t('pause.restart'))}</span></button>` : ''}
            ${free && o.actions.onMap ? `<button type="button" class="pause-q" data-q="map"><span class="pause-q-ico">${icon('map')}</span><span class="pause-q-txt">${esc(t('pause.map'))}</span></button>` : ''}
          </div>
        </div>
        <div class="pause-side">
          <details class="pause-settings">
            <summary>${icon('gear')}<span>${esc(t('pause.settings'))}</span></summary>
            <div class="pause-sp-host"></div>
          </details>
          <footer class="pause-foot">
            <button type="button" class="pause-quit">${icon('logout')}${esc(t('pause.quit'))}</button>
          </footer>
        </div>
      </section>
    </div>`);

  const panel = el.querySelector('.pause-panel');
  const foot = el.querySelector('.pause-foot');
  const quitBtnHtml = foot.innerHTML;
  const details = el.querySelector('.pause-settings');
  if (mq('(min-width: 900px)') || mq('(max-height: 500px)')) details.setAttribute('open', '');

  let open = true;
  let confirming = false;
  let settingsPanel = null;
  const opener = document.activeElement;
  const offs = [];

  // ---------- accesos rápidos con estado ----------
  const fsBtn = el.querySelector('[data-q="fullscreen"]');
  const soundBtn = el.querySelector('[data-q="sound"]');
  const syncFullscreen = () => {
    if (!fsBtn) return;
    const on = !!document.fullscreenElement;
    fsBtn.setAttribute('aria-pressed', String(on));
    fsBtn.classList.toggle('on', on); // el texto no cambia: el estado lo dice aria-pressed
  };
  const syncSound = () => {
    const muted = !!store.peek().sound.muted;
    soundBtn.setAttribute('aria-pressed', String(muted));
    soundBtn.classList.toggle('on', muted);
    soundBtn.querySelector('.pause-q-txt').textContent = muted ? t('pause.soundMuted') : t('pause.sound');
    soundBtn.querySelector('.pause-q-ico').innerHTML = icon(muted ? 'mute' : 'sound');
  };
  syncFullscreen();
  syncSound();
  el.querySelector('[data-q="overview"]').classList.toggle('on', !!o.isOverview);
  if (fsBtn) {
    fsBtn.addEventListener('click', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    });
    document.addEventListener('fullscreenchange', syncFullscreen);
    offs.push(() => document.removeEventListener('fullscreenchange', syncFullscreen));
  }
  soundBtn.addEventListener('click', () => store.patch({ sound: { muted: !store.peek().sound.muted } }));
  offs.push(store.subscribe(syncSound));

  // ---------- reloj de la partida ----------
  const clockEl = el.querySelector('.pause-clock');
  const tickClock = () => {
    const secs = o.clock?.() ?? null;
    const line = clockLine({ mode: o.mode, secs });
    clockEl.hidden = !line;
    clockEl.textContent = line ?? '';
  };
  tickClock();
  const clockTimer = o.clock ? setInterval(tickClock, 500) : null;
  clockTimer?.unref?.();
  offs.push(() => clearInterval(clockTimer));

  // ---------- ajustes ----------
  if (o.mountSettings) settingsPanel = o.mountSettings(el.querySelector('.pause-sp-host'));

  // ---------- cierre ----------
  function cleanup() {
    open = false;
    window.removeEventListener('keydown', onKey, true);
    for (const off of offs) off();
    settingsPanel?.destroy?.();
    settingsPanel = null;
  }
  function close({ silent = false } = {}) {
    if (!open) return;
    cleanup();
    if (silent) el.remove();
    else {
      remove(el);
      opener?.focus?.();
      o.actions.onResume?.();
    }
  }

  // ---------- confirmación de salida ----------
  function askQuit() {
    confirming = true;
    foot.classList.add('is-confirm');
    foot.innerHTML = confirmFoot(quitWarning({ mode: o.mode, ...o.quit }));
    foot.querySelector('.pause-keep').addEventListener('click', () => close());
    foot.querySelector('.pause-out').addEventListener('click', () => {
      close({ silent: true });
      o.actions.onQuit?.();
    });
    foot.querySelector('.pause-keep').focus?.();
  }
  function cancelQuit() {
    confirming = false;
    foot.classList.remove('is-confirm');
    foot.innerHTML = quitBtnHtml;
    const quit = foot.querySelector('.pause-quit');
    quit.addEventListener('click', askQuit);
    quit.focus?.();
  }

  // ---------- teclas: en captura, para que Esc no llegue al juego y lo reabra en el mismo pulso ----------
  function onKey(e) {
    if (!stillOpen(el, open, close) || commonKeys(e)) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      swallow(e);
      if (confirming) cancelQuit();
      else close();
      return;
    }
    if (e.code === 'Tab') {
      if (trapTab(e, panel)) e.preventDefault();
      return;
    }
    if (e.target?.closest?.('.sp')) return; // dentro de los ajustes, teclas y flechas son del control con foco
    if (e.code === 'Enter') {
      swallow(e);
      if (onControl(e)) return; // el botón con foco lo pulsa el navegador
      e.preventDefault();
      if (!confirming) close();
    }
  }
  window.addEventListener('keydown', onKey, true);

  el.querySelector('.pause-scrim').addEventListener('click', () => close());
  el.querySelector('.pause-close').addEventListener('click', () => close());
  el.querySelector('.pause-resume').addEventListener('click', () => close());
  el.querySelector('.pause-quit').addEventListener('click', askQuit);
  el.querySelector('[data-q="overview"]').addEventListener('click', () => {
    o.actions.onOverview?.();
    close();
  });
  el.querySelector('[data-q="restart"]')?.addEventListener('click', () => {
    close();
    o.actions.onRestart?.();
  });
  el.querySelector('[data-q="map"]')?.addEventListener('click', () => {
    close({ silent: true });
    o.actions.onMap?.();
  });

  root.append(el);
  el.querySelector('.pause-resume').focus?.();
  return {
    el,
    get isOpen() { return stillOpen(el, open, close); },
    close,
  };
}
