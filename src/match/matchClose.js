// Cierre de una partida: pagar el premio y sumar la XP, cada cosa una sola vez. Sin DOM.
// Regla en local: una partida terminada se cierra, paga y suma la XP aunque el jugador se haya ido; enseñar el
// resultado, solo si sigue en ella (`isCurrent`). Un abandono no llega a cerrarse, así que no registra nada.
import { leaders } from './MatchService.js';

/** Paga el premio. Las llamadas repetidas comparten el mismo cierre; si falla, se puede repetir. */
function settleOnce(match, tiebreak = {}) {
  match.closing ??= Promise.resolve()
    .then(() => match.service.finish(match, tiebreak))
    .catch((e) => {
      match.closing = null;
      throw e;
    });
  return match.closing;
}

/**
 * Cierra la partida local y, con el cierre confirmado, suma la XP una vez: `record(resumen)` devuelve lo ganado, que
 * se guarda para enseñarlo después. Devuelve `{ result, won, gained }`; si el cierre falla, se puede repetir.
 */
export async function settleLocalMatch(match, tiebreak, record) {
  const result = await settleOnce(match, tiebreak);
  if (!match.outcome) {
    const won = result.me.position === 1; // 2.º y 3.º cobran, pero ganar es ser 1.º
    const gained = record({
      position: result.me.position,
      won,
      entryFee: match.tier.entryFee,
      holes: match.myHoles.filter(Boolean),
      tiebreakWon: won && tiebreak.me !== undefined,
    });
    match.outcome = { result, won, gained };
  }
  return match.outcome;
}

/** Guarda un hoyo y sigue: resultado del hoyo, o final si era el último. `recordMatch` suma la XP de la partida. */
export async function recordLocalHole({ match, last, record, isCurrent, onHole, onLast, onError, recordMatch }) {
  let standings;
  try {
    standings = await record();
  } catch {
    if (isCurrent()) onError();
    return;
  }
  if (isCurrent()) {
    if (last) onLast();
    else onHole(standings);
    return;
  }
  // se fue con la partida ya acabada y sin empate: se cierra igual. Con empate, salir es abandonar el desempate
  if (last && leaders(match.players).length < 2) await settleLocalMatch(match, {}, recordMatch).catch(() => {});
}

/** Final de una partida local: la cierra (si no lo estaba ya) y enseña el resultado. `fail(retry)`: el cierre falló. */
export async function finishLocalMatch(options) {
  const { match, tiebreak = {}, isCurrent, record, show, fail } = options;
  let end;
  try {
    end = await settleLocalMatch(match, tiebreak, record);
  } catch {
    if (isCurrent()) fail(() => finishLocalMatch(options));
    return;
  }
  if (!isCurrent() || match.shown) return;
  match.shown = true;
  show(end);
}

export const RECORDED_KEY = 'gcb.tournaments.recorded';

// con el almacén bloqueado, leer `localStorage` lanza
const browserStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

/**
 * Suma la XP de una partida en vivo una sola vez, aunque se vuelva a entrar o se recargue la página. `null` si ya estaba.
 * `rows`: clasificación con bots (solo se usa si la partida se canceló). `parOf(i)`: par del hoyo i.
 */
export function recordOnce({ match, rows, parOf, record, storage = browserStorage() }) {
  let seen = [];
  try {
    const saved = JSON.parse(storage.getItem(RECORDED_KEY) ?? '[]');
    if (Array.isArray(saved)) seen = saved;
  } catch { /* almacén vacío, roto o bloqueado */ }
  if (seen.includes(match.id)) return null;
  try {
    storage.setItem(RECORDED_KEY, JSON.stringify([match.id, ...seen].slice(0, 50)));
  } catch { /* sin almacén no se puede recordar */ }
  const { me } = match;
  // solo bots (se devolvió la entrada): cuenta como una partida de práctica
  const cancelled = match.status === 'cancelled';
  const mine = rows.find((r) => r.id === 'me');
  const position = cancelled ? mine?.position ?? 1 : me.position ?? match.players.length;
  const won = cancelled ? position === 1 : me.position === 1;
  const tied = match.players.filter((p) => p.total === me.total).length;
  return record({
    position,
    won,
    entryFee: cancelled ? 0 : match.tier.entryFee,
    holes: me.scores.map((strokes, i) => ({ strokes, par: parOf(i) })),
    tiebreakWon: !cancelled && won && tied > 1,
  });
}
