// Panel de la votación de «Volver a jugar» en sala. Solo dibuja la `view` del controlador (src/match/replayController.js).
import './replayPanel.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/replay.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Cuándo se anuncia la cuenta atrás con lector de pantalla (cada segundo sería ruido). */
export const ANNOUNCE_AT = [10, 5, 3, 1];

/** Últimos segundos en los que el anillo pasa a color de aviso (el número sigue visible). */
export const WARN_SECONDS = 3;

/** Estado del anillo de cuenta atrás: `offset` 0 = lleno, 1 = vacío (pathLength 1); `warn` en los últimos segundos. */
export function ringState(v) {
  const total = Number(v?.total) > 0 ? Number(v.total) * 1000 : 1;
  const left = Math.max(0, Math.min(1, (Number(v?.ms) || 0) / total));
  return { offset: Number((1 - left).toFixed(4)), warn: Number(v?.seconds) <= WARN_SECONDS };
}

/** Marcado del anillo: círculo de fondo, círculo que se vacía y el número de segundos en el centro. */
export function ringHtml() {
  return '<div class="replay-ring" aria-hidden="true"><svg viewBox="0 0 100 100" focusable="false"><circle class="replay-ring-bg" cx="50" cy="50" r="44" pathLength="1"></circle><circle class="replay-ring-fg" cx="50" cy="50" r="44" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0"></circle></svg><span class="replay-secs"></span></div>';
}

/**
 * mountReplayPanel(root, { onAccept, onDecline }) -> { update(view|null), close() }
 * update(view) pinta o actualiza (sin reconstruir mientras la estructura es la misma); update(null) lo quita.
 */
export function mountReplayPanel(root, { onAccept, onDecline, tierLabel = () => null }) {
  let el = null;
  let lastKey = '';
  let lastAnnounced = null;

  function build(v) {
    const ask = v.proposedByMe ? t('replay.askMine') : `${t('replay.askOther', { name: esc(v.proposer) })} ${t('replay.askOtherAction')}`;
    const tier = tierLabel(v.tierId);
    const rows = [
      ...v.accepted.map((n) => ({ n, yes: true })),
      ...v.waiting.map((n) => ({ n, yes: false })),
    ].map((m) => `<li class="${m.yes ? 'is-yes' : 'is-wait'}"><b>${esc(m.n)}</b><span class="replay-state">${m.yes ? '✓ ' + esc(t('replay.acceptedState')) : '… ' + esc(t('replay.waitingState'))}</span></li>`).join('');
    // quien aún no ha aceptado ve los botones; quien ya aceptó, solo el estado
    const actions = v.iAccepted
      ? ''
      : `<div class="replay-actions"><button type="button" class="primary" data-replay="accept">${esc(t('replay.accept'))}</button><button type="button" class="ghost" data-replay="decline">${esc(t('replay.decline'))}</button></div>`;
    return `<section class="replay" role="dialog" aria-modal="true" aria-labelledby="replay-title">
      <h2 id="replay-title">${esc(t('replay.title'))}</h2>
      <p class="replay-ask">${ask}</p>
      ${tier ? `<p class="replay-table"><b>${esc(t('replay.table', { name: tier.name, fee: tier.fee }))}</b> ${esc(t('replay.feeNote'))}</p>` : ''}
      <div class="replay-count" aria-hidden="true">${ringHtml()}<span class="replay-prog"></span></div>
      <ul class="replay-members">${rows}</ul>
      ${actions}
      <p class="replay-msg" role="status"></p>
      <p class="replay-sr" aria-live="polite"></p>
    </section>`;
  }

  return {
    get isOpen() { return !!el?.isConnected; },
    update(v) {
      if (!v) { this.close(); return; }
      const key = JSON.stringify([v.tierId, v.proposedByMe, v.proposer, v.iAccepted, v.accepted, v.waiting]);
      if (!el?.isConnected || key !== lastKey) {
        el?.remove();
        el = document.createElement('div');
        el.className = 'overlay replay-overlay';
        el.innerHTML = build(v);
        el.querySelector('[data-replay="accept"]')?.addEventListener('click', () => onAccept?.());
        el.querySelector('[data-replay="decline"]')?.addEventListener('click', () => onDecline?.());
        root.append(el);
        lastKey = key;
        el.querySelector('[data-replay="accept"]')?.focus?.();
        lastAnnounced = null;
      }
      el.querySelector('.replay-secs').textContent = t('replay.secondsLeft', { n: v.seconds });
      el.querySelector('.replay-prog').textContent = t('replay.progress', { a: v.accepted.length, b: v.accepted.length + v.waiting.length });
      const ring = ringState(v);
      el.querySelector('.replay-ring-fg').setAttribute('stroke-dashoffset', String(ring.offset));
      el.querySelector('.replay-ring').classList.toggle('is-warn', ring.warn);
      el.querySelector('.replay-msg').textContent = v.error || '';
      if (ANNOUNCE_AT.includes(v.seconds) && lastAnnounced !== v.seconds) {
        lastAnnounced = v.seconds;
        el.querySelector('.replay-sr').textContent = t('replay.countLabel', { n: v.seconds });
      }
    },
    close() {
      el?.remove();
      el = null;
      lastKey = '';
    },
  };
}
