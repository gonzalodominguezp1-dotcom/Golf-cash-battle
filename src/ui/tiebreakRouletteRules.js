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
