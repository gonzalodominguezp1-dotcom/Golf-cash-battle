// Parte pura de la ruleta de mapas del desempate (sin DOM).

/** Vueltas enteras por todo el catálogo antes de frenar en el elegido. */
export const ROULETTE_LOOPS = 3;

/**
 * La tira que pasa de derecha a izquierda: todos los mapas repetidos, con una vuelta de cola para que no se vea el
 * final. `index` es la posición en la que se para (el mapa elegido).
 */
export function rouletteStrip(courses, winner, loops = ROULETTE_LOOPS) {
  const at = Math.max(0, courses.indexOf(winner));
  return { cards: Array.from({ length: loops + 1 }, () => courses).flat(), index: loops * courses.length + at };
}

/** Curva de frenado de la tira: la misma que `cubic-bezier()` en tiebreakRoulette.css. */
export const SPIN_CURVE = [0.12, 0.72, 0.12, 1];
/** Al arrancar pasan más mapas que fotogramas hay: por debajo de este hueco los tics se agrupan. */
export const TICK_MIN_GAP_MS = 45;

/**
 * Cuándo entra cada mapa bajo la marca del centro (cuando la cruza el hueco entre dos tarjetas):
 * [{ card, at }] en ms desde el arranque. El último es la entrada del ganador (`index`).
 */
export function rouletteTicks(index, spinMs, minGap = TICK_MIN_GAP_MS) {
  const [x1, y1, x2, y2] = SPIN_CURVE;
  const bez = (a, b, s) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * b + s ** 3;
  const ticks = [];
  for (let card = 1; card <= index; card++) {
    const y = (card - 0.5) / index;
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (bez(y1, y2, mid) < y) lo = mid;
      else hi = mid;
    }
    const at = bez(x1, x2, lo) * spinMs;
    if (!ticks.length || at - ticks.at(-1).at >= minGap) ticks.push({ card, at });
  }
  return ticks;
}
