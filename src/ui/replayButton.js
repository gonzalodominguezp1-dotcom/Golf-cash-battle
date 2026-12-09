// «Volver a jugar» en sala, dentro del propio botón del resultado final (sin popup). Cuando alguien de la sala vota, el
// botón pasa a pastilla, enseña un icono de usuario por miembro (encendido = ya ha aceptado) y cuenta atrás con los
// segundos que manda el servidor. Solo dibuja la `view` del controlador (src/match/replayController.js); no decide plazos.
import './replayButton.css';
import { t } from '../screens/texts/index.js';
import '../screens/texts/replay.js';
import { icon } from './icons.js';

/** Texto y números del botón para una votación. null si no hay votación a la vista. */
export function replayButtonState(v) {
  if (!v) return null;
  const ready = v.accepted.length;
  const total = ready + v.waiting.length;
  const totalMs = (Number(v.total) > 0 ? Number(v.total) : 1) * 1000;
  return {
    ready,
    total,
    secs: v.seconds,
    ratio: Number(Math.max(0, Math.min(1, (Number(v.ms) || 0) / totalMs)).toFixed(3)),
    text: t('replay.btnSearching', { n: v.seconds }),
    hint: v.iAccepted ? '' : t('replay.btnJoinHint'),
    status: t('replay.btnReady', { a: ready, b: total }),
  };
}

const original = new WeakMap(); // botón -> su contenido de siempre
const built = new WeakMap(); // botón -> { total } de la estructura pintada

function liveRegion(btn) {
  const root = btn.closest?.('.rs') ?? btn.parentNode;
  if (!root) return null;
  let live = root.querySelector?.('.rp-live');
  if (!live) {
    live = btn.ownerDocument.createElement('p');
    live.className = 'rp-live';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    root.append(live);
  }
  return live;
}

/**
 * Pinta (o quita, con `v` = null) el estado de votación en el botón. Idempotente: se puede llamar cada tick; mientras el
 * número de miembros no cambie, solo se tocan clases y textos (los iconos no se rehacen).
 */
export function paintReplayButton(btn, v) {
  if (!btn) return;
  const s = replayButtonState(v);
  if (!s) {
    if (original.has(btn) && btn.classList.contains('is-voting')) btn.innerHTML = original.get(btn);
    btn.classList.remove('is-voting', 'is-invite');
    btn.removeAttribute?.('aria-disabled');
    btn.style.removeProperty?.('--rp');
    original.delete(btn);
    built.delete(btn);
    const live = btn.closest?.('.rs')?.querySelector?.('.rp-live');
    if (live) live.textContent = '';
    return;
  }
  if (!btn.classList.contains('is-voting') || built.get(btn)?.total !== s.total) {
    if (!btn.classList.contains('is-voting')) original.set(btn, btn.innerHTML);
    btn.classList.add('is-voting');
    const users = Array.from({ length: s.total }, (_, i) => `<span class="rp-user" style="--i:${i}">${icon('user')}</span>`).join('');
    btn.innerHTML = `<span class="rp-users" aria-hidden="true">${users}</span><span class="rp-sr"></span><span class="rp-text"></span>`;
    built.set(btn, { total: s.total });
  }
  btn.classList.toggle('is-invite', !v.iAccepted);
  if (v.iAccepted) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
  btn.style.setProperty('--rp', String(s.ratio));
  btn.querySelectorAll('.rp-user').forEach((u, i) => u.classList.toggle('is-on', i < s.ready));
  btn.querySelector('.rp-sr').textContent = [s.text, s.hint, s.status].filter(Boolean).join(' ');
  btn.querySelector('.rp-text').textContent = s.text;
  const live = liveRegion(btn);
  if (live && live.textContent !== s.status) live.textContent = s.status;
}
