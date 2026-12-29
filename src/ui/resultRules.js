// Reglas puras de la pantalla de resultado: veredictos, etiquetas y números. Sin DOM.
import { t } from '../screens/texts/index.js';
import { readTiebreak } from '../game/courses.js';
import { fmt } from '../screens/shared.js';
import '../screens/texts/results.js';

const NEAR_LIMIT = 4; // golpes de diferencia desde los que ya no es un «casi»
const MEDALS = { 1: 'gold', 2: 'silver', 3: 'bronze' };
/** Color del número de puesto: oro, plata y bronce en los tres primeros. */
export const medalOf = (position) => MEDALS[position] ?? 'none';

/** Etiqueta de un hoyo («¡Birdie!»). Misma salida que la antigua `scoreLabel` de main.js. */
export function scoreLabel(strokes, par) {
  if (strokes === 1) return t('results.ace');
  const d = strokes - par;
  if (d === -3) return t('results.albatross');
  if (d === -2) return t('results.eagle');
  if (d === -1) return t('results.birdie');
  if (d === 0) return t('results.par');
  if (d === 1) return t('results.bogey');
  if (d === 2) return t('results.doubleBogey');
  return t('results.over', { n: d });
}

/** Etiqueta sin exclamaciones, para una línea suelta («Mejor hoyo: Birdie»). */
function plainLabel(strokes, par) {
  if (strokes === 1) return t('results.bestAce');
  const d = strokes - par;
  if (d <= -3) return t('results.bestAlbatross');
  if (d === -2) return t('results.bestEagle');
  if (d === -1) return t('results.bestBirdie');
  if (d === 0) return t('results.bestPar');
  if (d === 1) return t('results.bestBogey');
  if (d === 2) return t('results.bestDouble');
  return t('results.over', { n: d });
}

/**
 * Marca de una tarjeta de golf: 'ring2' (eagle o mejor, y hoyo en uno) | 'ring' (birdie) | 'none' (par, o sin datos) |
 * 'box' (bogey) | 'box2' (doble bogey o peor).
 */
export function strokeMark(strokes, par) {
  if (strokes == null || par == null) return 'none';
  const d = strokes - par;
  if (strokes === 1 || d <= -2) return 'ring2';
  if (d === -1) return 'ring';
  if (d === 0) return 'none';
  return d === 1 ? 'box' : 'box2';
}

/** Ganador de la partida: el 1.º puesto (los empatados en cabeza comparten el 1.º). Sin puesto numérico no se gana. */
export const isWinner = (position) => position === 1;

/**
 * Pone arriba a quien va primero: orden estable por puesto, los que no tienen puesto numérico (bots del vivo) al final.
 * No modifica el array que recibe.
 */
export function winnersFirst(rows) {
  const rank = (r) => (typeof r.position === 'number' ? r.position : Infinity);
  return rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r);
}

/** Golpes de un hoyo si se saben (0 es el pleno de La Ruleta); `null` si no. */
const known = (n) => (Number.isFinite(n) && n >= 0 ? n : null);

/**
 * Marcador: una fila por jugador, en el orden que llega, y una celda por hoyo. Lo que no se sabe queda en `null`.
 * Los bots del vivo llegan sin puesto numérico. `byHole` son sus golpes hoyo a hoyo, con `null` en los que faltan.
 * @param {{ rows: object[], pars: (number|null)[], final?: boolean, outOfTime?: number|null }} o `outOfTime`: número
 *   del hoyo en el que te quedaste fuera de tiempo
 */
export function scoreboard({ rows, pars, final = false, outOfTime = null }) {
  const missing = t(final ? 'results.cellUnknown' : 'results.cellPending');
  const cell = (raw, par) => {
    const strokes = known(raw);
    if (strokes == null) return { strokes, mark: 'none', label: missing };
    if (par == null) return { strokes, mark: 'none', label: null };
    const over = strokes - par;
    return { strokes, mark: strokeMark(strokes, par), label: over > 2 ? t('results.overPar', { n: over }) : plainLabel(strokes, par) };
  };
  return {
    holes: pars.map((par, i) => ({ n: i + 1, par })),
    par: pars.every((p) => p != null) ? pars.reduce((a, p) => a + p, 0) : null,
    hasPay: rows.some((r) => r.payout > 0),
    rows: rows.map((r) => {
      const scores = r.byHole ?? r.scores ?? [];
      const cells = pars.map((par, i) => cell(scores[i], par));
      const position = typeof r.position === 'number' ? r.position : null;
      const outside = !!r.isBot && position == null; // bot del vivo: no compite por el premio
      // el total de un bot solo suma los hoyos que se vieron en este móvil: con huecos no es su total
      const partial = outside && final && cells.some((c) => c.strokes == null);
      return {
        id: r.id, name: r.name, me: !!r.me, isBot: !!r.isBot, avatar: r.avatar ?? null, frame: r.frame ?? null,
        position, medal: medalOf(position), winner: final && isWinner(position), cells,
        total: partial || (!r.total && cells.every((c) => c.strokes == null)) ? null : known(r.total), // 0 sin hoyos jugados: aún no hay total
        payout: r.payout > 0 ? r.payout : null,
        notes: [
          outside && t('results.botTag'),
          r.tiebreak != null && t('results.rowTiebreak', { r: tiebreakText(readTiebreak(r.tiebreak)) }),
          r.me && outOfTime != null && t('results.rowOutOfTime', { n: outOfTime }),
        ].filter(Boolean),
      };
    }),
  };
}

/** `scrollTop` de la lista para ver tu fila entera y media de la siguiente. 0 si ya se ve sin desplazar. */
export function scrollFor({ top, height, view }) {
  return top + height > view ? top + height * 1.5 - view : 0;
}

/** Tono de un hoyo: 'ace' | 'great' (eagle o mejor) | 'good' (birdie) | 'par' | 'bad' (bogey) | 'worse'. */
export function scoreTone(strokes, par) {
  if (strokes === 1) return 'ace';
  const d = strokes - par;
  if (d <= -2) return 'great';
  if (d === -1) return 'good';
  if (d === 0) return 'par';
  if (d === 1) return 'bad';
  return 'worse';
}

/** «3 golpes en 21.4 s» o, sin embocar, «8 golpes, a 2.10 m». */
export function tiebreakText({ strokes, sunk, seconds, distance, legacy }) {
  if (legacy) return `${distance.toFixed(2)} m`; // resultados anteriores al desempate con mapa sorteado
  const n = t(strokes === 1 ? 'results.tbStroke' : 'results.tbStrokes', { n: strokes });
  if (!sunk) return t('results.tbMissed', { n, d: distance.toFixed(2) });
  return seconds == null ? n : t('results.tbSunk', { n, s: seconds.toFixed(1) });
}

// por cuánto se ha perdido el desempate: golpes, tiempo o metros, lo primero que os separe
function nearTiebreak({ mine, best }) {
  const a = readTiebreak(mine), b = readTiebreak(best);
  if (a.strokes !== b.strokes) return t(a.strokes - b.strokes === 1 ? 'results.nearTiebreakOne' : 'results.nearTiebreak', { d: a.strokes - b.strokes });
  if (b.sunk && a.sunk) return t('results.nearTiebreakTime', { s: Math.max(0, a.seconds - b.seconds).toFixed(1) });
  if (b.sunk) return t('results.nearTiebreakCup');
  return t('results.nearTiebreakDistance', { d: Math.max(0, a.distance - b.distance).toFixed(2) });
}

/** Frase honesta del «casi», o `null` si no hay (ganas o la diferencia es de 4 golpes o más). */
export function nearMiss({ myTotal, winnerTotal, tiebreak = null }) {
  if (tiebreak && tiebreak.position > 1 && tiebreak.mine != null && tiebreak.best != null) {
    return nearTiebreak(tiebreak);
  }
  const diff = myTotal - winnerTotal;
  if (!(diff > 0) || diff >= NEAR_LIMIT) return null;
  return diff === 1 ? t('results.nearOne') : t('results.nearMany', { n: diff });
}

/** Perdiendo por 4 golpes o más no hay «casi»: se enseña tu mejor hoyo. `null` en cualquier otro caso. */
export function bestHoleLine({ myTotal, winnerTotal, card }) {
  const { best, bestIndex, bestLabel } = cardSummary(card);
  if (!best || !(myTotal - winnerTotal >= NEAR_LIMIT)) return null;
  return t(best.strokes < best.par || best.strokes === 1 ? 'results.bestHoleGood' : 'results.bestHole', { label: bestLabel, n: bestIndex + 1 });
}

/**
 * Veredicto del final de partida. `status`: 'settled' (con dinero) | 'practice' | 'cancelled'.
 * Devuelve `{ kicker, title, medal, tone }`. `nearMiss` es la frase de `nearMiss()` o null.
 */
export function verdict({ status, position, total, payout = 0, nearMiss: near = null }) {
  if (status === 'cancelled') {
    return { kicker: t('results.kickerRefund'), title: t('results.onlyBots'), medal: 'none', tone: 'refund' };
  }
  const won = position === 1; // 2.º y 3.º cobran premio, pero no «ganan»
  const placeTitle = t('results.placeOf', { n: position, total });
  if (status === 'practice') {
    return {
      kicker: t('results.kickerPractice'),
      title: won ? t('results.won') : placeTitle,
      medal: medalOf(position),
      tone: 'practice',
    };
  }
  if (won) return { kicker: t('results.kickerWin'), title: t('results.won'), medal: 'gold', tone: 'win' };
  const close = position <= 3 && !!near;
  return {
    kicker: t('results.kickerPlace', { n: position }),
    title: position <= 3 && near ? near : placeTitle,
    medal: medalOf(position),
    tone: close ? 'close' : 'loss',
  };
}

/** Resumen de la tarjeta: total, vs par ('E', '-2', '+3'), birdies y mejor hoyo. Ignora los hoyos sin jugar (null). */
export function cardSummary(holes) {
  const played = (holes ?? []).filter(Boolean);
  const total = played.reduce((a, x) => a + x.strokes, 0);
  const diff = total - played.reduce((a, x) => a + x.par, 0);
  const best = played.length ? played.reduce((a, x) => (x.strokes - x.par < a.strokes - a.par ? x : a)) : null;
  return {
    total,
    vsPar: diff > 0 ? `+${diff}` : diff === 0 ? 'E' : String(diff),
    birdies: played.filter((x) => x.strokes < x.par).length,
    best,
    bestIndex: best ? holes.indexOf(best) : -1, // número de hoyo real aunque falte alguno por jugar
    bestLabel: best ? plainLabel(best.strokes, best.par) : null,
  };
}

/** Detalles de tu tarjeta: `[{ label, value }]`. Vacío sin hoyos jugados; sin algún par, solo el total. */
export function cardStats(card) {
  const played = (card ?? []).filter(Boolean);
  const { total, vsPar, birdies, bestIndex, bestLabel } = cardSummary(card);
  if (!played.length) return [];
  const stats = [{ label: t('results.cardTotal'), value: String(total) }];
  if (played.some((x) => x.par == null)) return stats;
  return [
    ...stats,
    { label: t('results.cardVsPar'), value: vsPar },
    { label: t('results.cardBirdies'), value: String(birdies) },
    { label: t('results.cardBest'), value: t('results.cardBestValue', { n: bestIndex + 1, label: bestLabel }) },
  ];
}

/** «Racha de N victorias» desde 2; `null` antes. */
export function streakLine(streak) {
  return streak >= 2 ? t('results.streak', { n: streak }) : null;
}

/** Línea legal del bote. Vacía en práctica sin dinero. */
export function legalLine({ mode, pot = 0, commission = 0, prize = 0, cancelled = false }) {
  if (cancelled) return t('results.legalCancelled');
  if (!(pot > 0)) return '';
  const vars = { pot: fmt(pot), commission: fmt(commission), prize: fmt(prize) };
  return t(mode === 'live' ? 'results.legalLive' : 'results.legalLocal', vars);
}

/** Qué se enseña como premio: `{ kind: 'win'|'pot'|'none'|'refund', amount, label }`. */
export function prizeLine({ status, payout = 0, pot = 0 }) {
  if (status === 'cancelled') return { kind: 'refund', amount: null, label: t('results.refunded') };
  if (status === 'practice') return { kind: 'none', amount: null, label: t('results.noMoney') };
  if (payout > 0) return { kind: 'win', amount: payout, label: null };
  return { kind: 'pot', amount: pot, label: t('results.pot') };
}

/** Cabecera del estado `hole`: título, subtítulo y tono. */
export function holeHero({ strokes, par, dq = false, distance = null }) {
  if (dq) return { title: t('results.timeUp'), sub: t('results.timeUpSub', { n: strokes }), tone: 'worse' };
  if (distance != null) return { title: t('results.toCup', { d: distance.toFixed(2) }), sub: '', tone: 'par' };
  return {
    title: scoreLabel(strokes, par),
    sub: t(strokes === 1 ? 'results.stroke' : 'results.strokes', { n: strokes, par }),
    tone: scoreTone(strokes, par),
  };
}

/** Título del estado `waiting`. */
export function waitingTitle(n) {
  if (!(n > 0)) return t('results.waitClosing');
  return n === 1 ? t('results.waitOne') : t('results.waitMany', { n });
}

/** Marco de prestigio recién desbloqueado (`{ name, frame }`) o `null`. `framesUnlocked(level)` llega por parámetro. */
export function prestigeUnlocked(gained, framesUnlocked) {
  if (!gained) return null;
  const now = framesUnlocked(gained.level.level);
  if (now.length <= framesUnlocked(gained.levelBefore).length) return null;
  const frame = now.at(-1);
  return { name: frame.name, frame };
}
