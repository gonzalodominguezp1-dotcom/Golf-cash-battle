// Ventana «Elige el mapa» de la carrera en sala: se abre desde «Empezar carrera» y un toque en un circuito elige y empieza.
// Mismo patrón modal que inviteDialog: foco atrapado, Esc, clic fuera y «Cancelar» cierran sin empezar nada y el foco
// vuelve a donde estaba. Un solo diálogo a la vez por documento.
import { RACE_TRACKS } from '../game/race/raceTracks.js';
import { esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/race.js';

const BASE = import.meta.env?.BASE_URL ?? '/';
const open = new WeakMap(); // documento -> diálogo abierto
let seq = 0;

/**
 * openRaceTrackDialog({ scope, doc, selected, calm, onPick, returnTo }) -> { el, closed, close() }
 * selected: id del circuito marcado (recibe el foco) o null. onPick(id): el circuito elegido, con la ventana ya cerrada.
 * calm: movimiento reducido del ajuste del juego (el del sistema va en sala.css).
 */
export function openRaceTrackDialog({ scope, doc = scope.doc, selected = null, calm = false, onPick, returnTo = null }) {
  open.get(doc)?.close({ restoreFocus: false });
  const sc = scope.child();
  const id = `race${++seq}`;
  let closed = false;
  const el = doc.createElement('div');
  el.className = `overlay reason-overlay race-overlay${calm ? ' is-calm' : ''}`;
  const item = (track) => {
    const on = track.id === selected;
    return `<button type="button" class="race-track${on ? ' is-selected' : ''}" data-race-track="${esc(track.id)}">`
      + `<img src="${esc(BASE + track.preview)}" alt="" />`
      + `<span class="race-track-text"><b>${esc(track.name)}</b><small>${esc(t(`race.pickInfo_${track.id}`))}</small>${on ? `<em>${esc(t('race.pickChosen'))}</em>` : ''}</span></button>`;
  };
  // tabindex en la tarjeta: un toque en su fondo deja el foco dentro (Enter no llega al «botón principal» global)
  el.innerHTML = `<div class="reason-card race-card" role="dialog" aria-modal="true" aria-labelledby="${id}-t" aria-describedby="${id}-d" tabindex="-1">`
    + `<div class="reason-head"><h2 class="reason-title" id="${id}-t">${esc(t('race.pickTitle'))}</h2></div>`
    + `<p class="reason-body" id="${id}-d">${esc(t('race.pickHint'))}</p>`
    + `<div class="race-tracks">${RACE_TRACKS.map(item).join('')}</div>`
    + `<div class="reason-actions"><button type="button" class="close reason-btn reason-btn-ghost" data-race-cancel="1">${esc(t('race.pickCancel'))}</button></div></div>`;
  const card = el.querySelector('[role="dialog"]');
  const handle = {
    el,
    get closed() { return closed; },
    close({ restoreFocus = true } = {}) {
      if (closed) return;
      closed = true;
      if (open.get(doc) === handle) open.delete(doc);
      el.remove();
      sc.dispose();
      try { if (restoreFocus) returnTo?.focus?.(); } catch { /* el botón pudo desaparecer */ }
    },
  };

  sc.on(el, 'click', (e) => { if (e.target === el) handle.close(); });
  sc.on(el.querySelector('[data-race-cancel]'), 'click', () => handle.close());
  for (const b of el.querySelectorAll('[data-race-track]')) {
    sc.on(b, 'click', () => {
      if (closed) return; // doble toque
      handle.close({ restoreFocus: false });
      onPick?.(b.dataset.raceTrack);
    });
  }
  sc.on(el, 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); handle.close(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation?.(); return; } // pulsan el botón con foco, no el «primario» global
    if (e.key !== 'Tab') return;
    const items = [...card.querySelectorAll('button')];
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], on = doc.activeElement;
    if (e.shiftKey && on === first) { e.preventDefault?.(); last.focus?.(); } else if (!e.shiftKey && on === last) { e.preventDefault?.(); first.focus?.(); }
    else if (!items.includes(on)) { e.preventDefault?.(); first.focus?.(); }
  });

  // si la pantalla se desmonta y libera su ámbito, la ventana no se queda colgando del body
  sc.sub(() => handle.close({ restoreFocus: false }));
  open.set(doc, handle);
  doc.body.append(el);
  const tracks = [...el.querySelectorAll('[data-race-track]')];
  (tracks.find((b) => b.dataset.raceTrack === selected) ?? tracks[0])?.focus?.({ preventScroll: true });
  return handle;
}
