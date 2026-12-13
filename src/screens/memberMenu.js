// Menú de la tarjeta de otro jugador en la Sala: Expulsar (solo el líder), Ver perfil y Reportar.
// Mismo patrón que inviteDialog: overlay modal con foco atrapado, Esc y clic fuera cierran y el foco vuelve a la tarjeta.
// Un solo menú a la vez por documento.
import { esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/sala.js';

const open = new WeakMap(); // documento -> menú abierto
let seq = 0;

const ICONS = { kick: 'close', profile: 'user', report: 'flag' };
const LABELS = { kick: 'room.kick', profile: 'room.menuProfile', report: 'room.menuReport' };

/**
 * openMemberMenu({ scope, doc, name, actions, onAction, icon, returnTo }) -> { el, closed, close() }
 * actions: ids de memberActions(); onAction(id): se llama tras cerrar el menú (sin devolver el foco: la acción lo gestiona).
 * returnTo: { focus() } al que vuelve el foco al cerrar sin acción.
 */
export function openMemberMenu({ scope, doc = scope.doc, name, actions, onAction, icon, returnTo = null }) {
  open.get(doc)?.close({ restoreFocus: false });
  const sc = scope.child();
  const id = `mm${++seq}`;
  let closed = false;
  const el = doc.createElement('div');
  el.className = 'overlay reason-overlay member-overlay';
  el.innerHTML = `<div class="reason-card member-card" role="dialog" aria-modal="true" aria-labelledby="${id}-t" aria-describedby="${id}-d">`
    + `<div class="reason-head"><h2 class="reason-title" id="${id}-t">${esc(t('room.menuTitle', { name }))}</h2></div>`
    + `<p class="reason-body" id="${id}-d">${esc(t('room.menuHint'))}</p>`
    + `<ul class="member-actions">${actions.map((a) => `<li><button type="button" class="chip-btn member-action member-action-${esc(a)}" data-member-action="${esc(a)}">${icon(ICONS[a] ?? 'user')}${esc(t(LABELS[a]))}</button></li>`).join('')}</ul>`
    + `<div class="reason-actions"><button type="button" class="close reason-btn reason-btn-ghost" data-member-close="1">${esc(t('room.menuClose'))}</button></div></div>`;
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
      try { if (restoreFocus) returnTo?.focus?.(); } catch { /* la tarjeta pudo desaparecer */ }
    },
  };

  const buttons = () => [...card.querySelectorAll('button')];
  sc.on(el, 'click', (e) => { if (e.target === el) handle.close(); });
  sc.on(el.querySelector('[data-member-close]'), 'click', () => handle.close());
  for (const b of el.querySelectorAll('[data-member-action]')) {
    sc.on(b, 'click', () => { handle.close({ restoreFocus: false }); onAction?.(b.dataset.memberAction); });
  }
  sc.on(el, 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); handle.close(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation?.(); return; } // pulsan el botón con foco, no el «primario» global
    if (e.key !== 'Tab') return;
    const items = buttons();
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], on = doc.activeElement;
    if (e.shiftKey && on === first) { e.preventDefault?.(); last.focus?.(); } else if (!e.shiftKey && on === last) { e.preventDefault?.(); first.focus?.(); }
    else if (!items.includes(on)) { e.preventDefault?.(); first.focus?.(); }
  });

  open.set(doc, handle);
  doc.body.append(el);
  (el.querySelector('[data-member-action="profile"]') ?? el.querySelector('[data-member-action]') ?? el.querySelector('[data-member-close]'))?.focus?.({ preventScroll: true });
  return handle;
}
