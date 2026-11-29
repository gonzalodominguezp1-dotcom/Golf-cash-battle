// Reglas puras del menú de pausa: textos que dependen del modo y de la partida. Sin DOM.
import { t } from '../screens/texts/index.js';
import { fmt } from '../screens/shared.js';
import '../screens/texts/pause.js';

/**
 * En qué punto de la partida está el jugador: lo usan el título de la pausa y el aviso de salida.
 * `index` es el hoyo que se ve (no cuántos lleva) y `sent`, si ese hoyo ya está registrado.
 */
export function holePlace({ index = 0, holes = 1, sent = false, tiebreak = false, finished = false }) {
  const holesLeft = tiebreak ? 0 : Math.max(0, holes - index - (sent ? 1 : 0));
  return { holeIndex: index, holes, holesLeft, sent, tiebreak, finished };
}

/** Lo mismo en vivo, con lo que dice el servidor. `tying`: ya se sabe que juega el desempate (aviso a la vista). */
export function livePlace({ hole = -1, tying = false, match }) {
  const { holes, me } = match;
  const played = me.holesPlayed ?? 0;
  const index = hole >= 0 ? hole : Math.min(played, holes - 1); // -1: volvió a entrar y no hay hoyo en pantalla
  return holePlace({ index, holes, sent: played > index, tiebreak: tying || index >= holes, finished: !!me.finished });
}

/** Aviso de la confirmación de salida. Dice lo que pasa de verdad (ver `leave_tournament`). */
export function quitWarning({ mode, entryFee = 0, holesLeft = 0, sent = false, tiebreak = false, finished = false } = {}) {
  if (mode === 'free') return t('pause.quitFree');
  if (mode === 'live') {
    const fee = fmt(entryFee);
    if (finished) return t('pause.quitLiveDone');
    if (tiebreak) return t('pause.quitLiveTiebreak', { fee });
    if (holesLeft <= 0) return t('pause.quitLiveRound', { fee });
    return t(sent ? 'pause.quitLiveSent' : 'pause.quitLive', { fee });
  }
  return entryFee > 0 ? t('pause.quitPracticePaid', { fee: fmt(entryFee) }) : t('pause.quitPractice');
}

/** Título de la pausa: «Hoyo 2 de 3», «Desempate», «Modo Libre · Hoyo 7». */
export function pauseTitle({ mode, holeIndex = 0, holes = 1, tiebreak = false, courseNumber = 1 } = {}) {
  if (mode === 'free') return tiebreak ? t('pause.titleFreeTiebreak') : t('pause.titleFree', { n: courseNumber });
  if (tiebreak) return t('pause.titleTiebreak');
  return t('pause.titleHole', { n: holeIndex + 1, total: holes });
}

/** Fichas de contexto: [{ key, text, fee? }]. `fee` solo en la mesa de pago (el componente pinta la moneda). */
export function pauseChips({ par, strokes = 0, courseName, tier = null } = {}) {
  const chips = [];
  if (par != null) chips.push({ key: 'par', text: t('pause.chipPar', { n: par }) });
  chips.push({ key: 'strokes', text: t(strokes === 1 ? 'pause.chipStroke' : 'pause.chipStrokes', { n: strokes }) });
  if (courseName) chips.push({ key: 'course', text: courseName });
  if (tier) chips.push({ key: 'table', text: tier.name, fee: tier.entryFee > 0 ? tier.entryFee : null });
  return chips;
}

/** Aviso del reloj: solo si el hoyo tiene límite (`secs` no nulo) y aún queda tiempo. */
export function clockLine({ mode, secs }) {
  if (!(secs > 0)) return null;
  return t(mode === 'live' ? 'pause.clockLive' : 'pause.clockPractice', { s: secs });
}
