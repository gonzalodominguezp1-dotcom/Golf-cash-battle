// Reglas puras de la pantalla de resultado: veredictos, etiquetas y números. Sin DOM.
import { t } from '../screens/texts/index.js';
import { fmt } from '../screens/shared.js';
import { TIERS as SKIN_TIERS } from '../progress/skins.js';
import '../screens/texts/results.js';

const NEAR_LIMIT = 4; // golpes de diferencia desde los que ya no es un «casi»
const MEDALS = { 1: 'gold', 2: 'silver', 3: 'bronze' };
/** Color del número de puesto: oro, plata y bronce en los tres primeros. */
export const medalOf = (position) => MEDALS[position] ?? 'none';

/** «5 monedas» / «1 moneda». */
export const coinsText = (n) => t(n === 1 ? 'results.coinsOne' : 'results.coinsMany', { n: fmt(n) });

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

/** Golpes de un hoyo si se saben; `null` si no. */
const known = (n) => (Number.isFinite(n) && n > 0 ? n : null);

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
        position, medal: medalOf(position), cells,
        total: partial ? null : known(r.total),
        payout: r.payout > 0 ? r.payout : null,
        notes: [
          outside && t('results.botTag'),
          r.tiebreak != null && t('results.rowTiebreak', { d: r.tiebreak.toFixed(2) }),
          r.me && outOfTime != null && t('results.rowOutOfTime', { n: outOfTime }),
        ].filter(Boolean),
      };
    }),
  };
}

const ROW_STEP = 60;
const ROWS_MAX = 400;

/** Retraso (ms) de entrada de cada fila: de abajo arriba, y la tuya la última. */
export function entryDelays(rows) {
  const step = rows.length > 1 ? Math.min(ROW_STEP, ROWS_MAX / (rows.length - 1)) : 0;
  const order = rows.map((_, i) => i).reverse().sort((a, b) => Number(!!rows[a].me) - Number(!!rows[b].me));
  const out = [];
  order.forEach((i, k) => { out[i] = Math.round(k * step); });
  return out;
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

/** Frase honesta del «casi», o `null` si no hay (ganas o la diferencia es de 4 golpes o más). */
export function nearMiss({ myTotal, winnerTotal, tiebreak = null }) {
  if (tiebreak && tiebreak.position > 1 && tiebreak.mine != null && tiebreak.best != null) {
    return t('results.nearTiebreak', { d: Math.max(0, tiebreak.mine - tiebreak.best).toFixed(2) });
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
  const won = position === 1 || payout > 0;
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

/**
 * Skin bloqueada más cercana: el mayor `ratio` por debajo de 1 (empate: la de menor tier).
 * Excluye las de serie y las de código secreto. `null` si no queda ninguna.
 */
export function nextGoal(progress, skins) {
  let best = null;
  for (const skin of skins) {
    if (!skin.unlock || skin.unlock.code) continue;
    const req = progress.requirement(skin);
    if (!(req.ratio < 1)) continue;
    const order = SKIN_TIERS[skin.tier]?.order ?? 0;
    if (!best || req.ratio > best.ratio || (req.ratio === best.ratio && order < best.order)) {
      best = { skinId: skin.id, name: skin.name, req, ratio: req.ratio, order };
    }
  }
  if (!best) return null;
  const pct = Math.floor(best.ratio * 100);
  return { skinId: best.skinId, name: best.name, text: `${best.req.text} · ${pct} %`, ratio: best.ratio };
}

/** «Racha de N victorias» desde 2; `null` antes. */
export function streakLine(streak) {
  return streak >= 2 ? t('results.streak', { n: streak }) : null;
}

/** Botón de revancha: `{ label, price }`. El precio va aparte porque la moneda es un icono. */
export function againLabel(tier) {
  const fee = tier?.entryFee ?? 0;
  return fee > 0 ? { label: t('results.again'), price: fmt(fee) } : { label: t('results.againFree'), price: null };
}

/**
 * Podio: `[2.º, 1.º, 3.º]` (los que existan) y mi fila si queda fuera del top 3.
 * Solo cuentan las filas con puesto numérico (los bots del vivo van al final sin puesto).
 */
export function podiumOrder(rows) {
  const ranked = (rows ?? []).filter((r) => typeof r.position === 'number');
  const top = ranked.slice(0, 3);
  const podium = [top[1], top[0], top[2]].filter(Boolean);
  const me = ranked.find((r) => r.me);
  return { podium, meOutside: me && !top.includes(me) ? me : null };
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
