// Diálogo «Invitar a un amigo» de la Sala: se abre desde el «+» de los asientos y lista SOLO a los amigos conectados.
// La lista se pide al abrir (carga, vacío y error con reintento). Modal accesible: foco atrapado, Esc y clic fuera cierran
// y el foco vuelve al «+». Un solo diálogo a la vez por documento.
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { sortOnlineFirst } from '../account/friendRules.js';
import { avatarHtml, esc } from './shared.js';
import { invitableFriends, openSeats } from './salaRules.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/friends.js';
import './texts/sala.js';

const open = new WeakMap(); // documento -> diálogo abierto
let seq = 0;

/**
 * openInviteDialog({ scope, doc, loadFriends, getParty, invite, icon, returnTo }) -> { el, closed, close() }
 * loadFriends(): Promise<lista de amigos>; getParty(): sala actual; invite(nombre): Promise (la invitación real).
 */
export function openInviteDialog({ scope, doc = scope.doc, loadFriends, getParty, invite, icon, returnTo = null }) {
  open.get(doc)?.close({ restoreFocus: false });
  const sc = scope.child();
  const id = `inv${++seq}`;
  let status = 'loading', friends = [], closed = false, busy = false;
  const el = doc.createElement('div');
  el.className = 'overlay reason-overlay invite-overlay';
  el.innerHTML = `<div class="reason-card invite-card" role="dialog" aria-modal="true" aria-labelledby="${id}-t" aria-describedby="${id}-d">`
    + `<div class="reason-head"><h2 class="reason-title" id="${id}-t">${esc(t('room.inviteTitle'))}</h2></div>`
    + `<p class="reason-body" id="${id}-d">${esc(t('room.inviteHint'))}</p>`
    + '<div class="invite-list" data-invite-body="1" aria-live="polite"></div>'
    + `<div class="reason-actions"><button type="button" class="close reason-btn reason-btn-ghost" data-invite-close="1">${esc(t('room.inviteClose'))}</button></div></div>`;
  const card = el.querySelector('[role="dialog"]');
  const listBox = el.querySelector('[data-invite-body]');
  const handle = {
    el,
    get closed() { return closed; },
    close({ restoreFocus = true } = {}) {
      if (closed) return;
      closed = true;
      if (open.get(doc) === handle) open.delete(doc);
      el.remove();
      sc.dispose();
      try { if (restoreFocus) returnTo?.focus?.(); } catch { /* el «+» pudo desaparecer */ }
    },
  };

  const row = (f) => `<li class="friend invite-row">
      ${avatarHtml({ size: 'sm', frame: frameById(f.frame), av: fromWire(f.avatar), initial: f.name })}
      <span class="friend-name"><span class="friend-who"><i class="online-dot" role="img" aria-label="${esc(t('friends.online'))}"></i><b>${esc(f.name)}</b></span><small>${esc(t('friends.level', { n: f.level }))}</small></span>
      <button type="button" class="chip-btn" data-invite="${esc(f.name)}" aria-label="${esc(`${t('friends.invite')} ${f.name}`)}">${icon('user-plus')}${esc(t('friends.invite'))}</button>
    </li>`;

  function render() {
    if (closed) return;
    const list = status === 'ready' ? sortOnlineFirst(invitableFriends(friends, getParty())) : [];
    listBox.innerHTML = status === 'loading' ? `<p class="sub" role="status">${esc(t('room.inviteLoading'))}</p>`
      : status === 'error' ? `<div class="scr-state scr-state-error" role="alert"><p>${esc(t('room.inviteError'))}</p><button type="button" class="chip-btn" data-invite-retry="1">${icon('restart')}${esc(t('common.retry'))}</button></div>`
        : list.length ? `<ul class="friend-list invite-friends">${list.map(row).join('')}</ul>`
          : `<p class="sub" data-invite-none="1">${esc(t('room.inviteNone'))}</p>`;
    for (const b of listBox.querySelectorAll('[data-invite]')) sc.on(b, 'click', () => send(b.dataset.invite));
    const retry = listBox.querySelector('[data-invite-retry]');
    if (retry) sc.on(retry, 'click', load);
    // el botón con foco pudo desaparecer (se invitó, o se repintó): el foco no se pierde, va al siguiente «Invitar» o a «Cerrar»
    if (!card.contains(doc.activeElement)) (listBox.querySelector('[data-invite]') ?? listBox.querySelector('[data-invite-retry]') ?? el.querySelector('[data-invite-close]'))?.focus?.();
  }

  function load() {
    status = 'loading';
    render();
    Promise.resolve().then(loadFriends).then((d) => {
      if (closed) return;
      friends = Array.isArray(d) ? d : (d?.friends ?? []);
      status = 'ready';
      render();
    }, () => {
      if (closed) return;
      status = 'error';
      render();
    });
  }

  async function send(name) {
    if (busy) return;
    busy = true;
    try { await invite(name); } catch { /* el aviso lo da partyWatch.apply */ }
    busy = false;
    if (closed) return;
    if (openSeats(getParty()) <= 0) handle.close(); else render(); // sin plazas: ya no hay a quién invitar
  }

  const focusables = () => [...card.querySelectorAll('button')];
  sc.on(el, 'click', (e) => { if (e.target === el) handle.close(); });
  sc.on(el.querySelector('[data-invite-close]'), 'click', () => handle.close());
  sc.on(el, 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); handle.close(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation?.(); return; } // pulsan el botón con foco, no el «primario» global
    if (e.key !== 'Tab') return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], on = doc.activeElement;
    if (e.shiftKey && on === first) { e.preventDefault?.(); last.focus?.(); } else if (!e.shiftKey && on === last) { e.preventDefault?.(); first.focus?.(); }
    else if (!items.includes(on)) { e.preventDefault?.(); first.focus?.(); }
  });

  open.set(doc, handle);
  doc.body.append(el);
  render();
  el.querySelector('[data-invite-close]')?.focus?.({ preventScroll: true });
  load();
  return handle;
}
