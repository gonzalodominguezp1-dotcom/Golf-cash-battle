// Reglas puras del menú de pausa: textos que dependen del modo y de la partida. Sin DOM.
import { t } from '../screens/texts/index.js';
import { fmt } from '../screens/shared.js';
import '../screens/texts/pause.js';

/** Aviso de la confirmación de salida. Dice lo que pasa de verdad (ver `leave_tournament`). */
export function quitWarning({ mode, entryFee = 0, holesLeft = 0, tiebreak = false } = {}) {
  if (mode === 'free') return t('pause.quitFree');
  if (mode === 'live') {
    const fee = fmt(entryFee);
    return tiebreak || holesLeft <= 0 ? t('pause.quitLiveTiebreak', { fee }) : t('pause.quitLive', { fee });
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

/** Aviso del reloj: solo si el hoyo tiene límite (`secs` no nulo). */
export function clockLine({ mode, secs }) {
  if (secs == null) return null;
  return t(mode === 'live' ? 'pause.clockLive' : 'pause.clockPractice', { s: secs });
}
