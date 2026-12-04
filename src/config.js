// Reglas económicas de la plataforma. Todo configurable desde aquí.
export const PLAYERS_PER_MATCH = 8;
export const PLATFORM_COMMISSION = 0.1; // 10% del bote
export const HOLES_PER_MATCH = 3;
export const MAX_STROKES_PER_HOLE = 8;
// los hoyos largos (par alto) llevan su propio máximo de golpes
export const maxStrokesOf = (course) => course?.maxStrokes ?? MAX_STROKES_PER_HOLE;
// cuando el primero emboca, los demás tienen estos segundos; quien no emboque
// queda descalificado en el hoyo y se apunta el máximo de golpes
export const HOLE_TIME_LIMIT = 30;
export const STARTING_DEMO_CREDITS = 100;

export const TIERS = [
  { id: 'practice', name: 'Práctica', entryFee: 0, color: '#7bc96f' },
  { id: 'bronze', name: 'Bronce', entryFee: 1, color: '#cd7f32' },
  { id: 'silver', name: 'Plata', entryFee: 5, color: '#b8c4cc' },
  { id: 'gold', name: 'Oro', entryFee: 10, color: '#f2c94c' },
  { id: 'diamond', name: 'Diamante', entryFee: 25, color: '#6fd3f2' },
  { id: 'emerald', name: 'Esmeralda', entryFee: 50, color: '#2ee59d' },
];

export function potFor(tier) {
  return tier.entryFee * PLAYERS_PER_MATCH;
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Reparto por puestos (R6). Todo en CÉNTIMOS ENTEROS; el servidor hace lo mismo
// en `_settle_tournament` (supabase/migrations/20261204120000_premios_por_puesto.sql)
// y las dos reglas deben coincidir. `PLATFORM_COMMISSION` debe valer lo mismo que
// `_cfg('commission')` del servidor, y `SECOND_PLACE_BONUS` y `MIN_PLAYERS_FOR_PLACES`
// los mismos números que lleva esa migración.
//
// Fórmula «comisión descontada en cada puesto» (E = entrada, n = entradas que pagan):
//   plataforma: comisión sobre el bote (0,1·E·n)
//   3.º: E - 0,1·E            (recupera lo apostado menos comisión)
//   2.º: E + 0,3·E - 0,1·E    (un 30 % más, menos comisión)
//   1.º: el resto del bote neto (0,9·E·n - 2,1·E)
//   4.º en adelante: 0
// Con menos de MIN_PLAYERS_FOR_PLACES entradas el reparto por puestos dejaría al
// 1.º cobrando menos que el 2.º: se aplica el sistema anterior (todo el bote neto al 1.º).
// Empates: un grupo empatado en los puestos k..k+m-1 se reparte a partes iguales la
// SUMA de los premios de esos puestos; los céntimos que no se pueden repartir
// van a la plataforma (comisión).
// ---------------------------------------------------------------------------
export const SECOND_PLACE_BONUS = 0.3; // el 2.º gana un 30 % de su entrada
export const MIN_PLAYERS_FOR_PLACES = 4; // desde aquí se reparte por puestos
export const PRIZE_VARIANT = 'perPlace'; // 'perPlace' (activa) | 'netPot' (alternativa, solo calculada)

const toCents = (n) => Math.round(Number((n * 100).toFixed(4)));
/** Redondeo de céntimos a la media hacia arriba (igual que `round()` de numeric en Postgres para positivos). */
const cut = (cents, rate) => Math.round(Number((cents * rate).toFixed(6)));

/**
 * Premios por puesto de una mesa con `n` entradas que pagan, en céntimos.
 * `variant` 'perPlace' (la activa) o 'netPot' (alternativa: el 2.º cobra el 30 % del bote neto).
 * @returns {{ pot: number, fee: number, prizes: number[] }} `prizes[i]` es el premio del puesto i+1 (longitud n).
 */
export function placePrizesCents(entryFee, n, variant = PRIZE_VARIANT) {
  const entry = toCents(entryFee);
  const pot = entry * n;
  const fee = cut(pot, PLATFORM_COMMISSION);
  const net = pot - fee;
  const prizes = new Array(Math.max(0, n)).fill(0);
  if (n < 1) return { pot, fee, prizes };
  if (n < MIN_PLAYERS_FOR_PLACES) {
    prizes[0] = net;
    return { pot, fee, prizes };
  }
  const third = entry - cut(entry, PLATFORM_COMMISSION);
  const second = variant === 'netPot' ? cut(net, SECOND_PLACE_BONUS) : entry + cut(entry, SECOND_PLACE_BONUS) - cut(entry, PLATFORM_COMMISSION);
  prizes[0] = net - second - third;
  prizes[1] = second;
  prizes[2] = third;
  return { pot, fee, prizes };
}

/**
 * Reparte el bote entre las entradas que pagan. `positions` son los puestos de esas entradas
 * (1 = primero; los empatados comparten el mismo número y el siguiente puesto salta, como `rank()`).
 * Devuelve los céntimos de cada una en el mismo orden y lo que se queda la plataforma.
 */
export function settleCents(entryFee, positions, variant = PRIZE_VARIANT) {
  const n = positions.length;
  const { pot, prizes } = placePrizesCents(entryFee, n, variant);
  const payouts = positions.map((pos) => {
    const size = positions.filter((q) => q === pos).length;
    let sum = 0;
    for (let slot = pos; slot < pos + size; slot++) sum += prizes[slot - 1] ?? 0;
    return Math.floor(sum / size);
  });
  const paid = payouts.reduce((a, b) => a + b, 0);
  return { pot, payouts, paid, commission: pot - paid };
}

/** Premios por puesto de una mesa llena, en créditos: `[1.º, 2.º, 3.º]`. Para enseñarlos en pantalla. */
export function podiumFor(tier, variant = PRIZE_VARIANT) {
  return placePrizesCents(tier.entryFee, PLAYERS_PER_MATCH, variant).prizes.slice(0, 3).map((c) => c / 100);
}

/** Premio del 1.º de una mesa llena (sin empates). */
export function prizeFor(tier) {
  return podiumFor(tier)[0];
}
