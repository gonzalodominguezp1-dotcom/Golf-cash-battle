// Modo carrera: vueltas, posiciones y tiempos. Sin three.js ni DOM (lo usan el juego, los bots y las pruebas).
//
// La pista es una línea central cerrada (muestras cada pocos cm; la 0 es la línea de meta) en el sentido de carrera.
// Cada bola lleva un contador de vuelta: el índice de la muestra más cercana, «desenrollado» (sigue subiendo al pasar
// por la meta). Se busca solo cerca del último (no salta a otro tramo de la pista que pase al lado) y la bola, entre
// muros, no puede atajar: cruzar la meta hacia delante con la vuelta entera hecha es acabar.

const BACK = 12; // muestras hacia atrás que se miran (la bola puede rebotar hacia atrás)
const AHEAD = 40; // y hacia delante (un tiro fuerte avanza ~0,11 m por paso de física)

/** Índice de la muestra de `center` más cercana a (x, z). */
export function nearestSample(center, x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < center.length; i++) {
    const dx = center[i][0] - x, dz = center[i][1] - z;
    const d = dx * dx + dz * dz;
    if (d < bd) [best, bd] = [i, d];
  }
  return best;
}

/**
 * Contador de vueltas de una bola. laps: vueltas de la carrera. Empieza en la muestra más cercana a (x, z), que
 * tiene que estar pasada la meta (la parrilla).
 * update(x, z) -> true la primera vez que cruza la meta con las vueltas hechas.
 * progress: vueltas hechas en fracción (0..laps), para ordenar a los que aún corren.
 */
export function createLapTracker(center, { x, z, laps = 1 }) {
  const n = center.length;
  let u = nearestSample(center, x, z);
  let finished = false;
  return {
    get progress() { return Math.min(laps, u / n); },
    get finished() { return finished; },
    get index() { return ((u % n) + n) % n; },
    update(px, pz) {
      if (finished) return false;
      let best = u, bd = Infinity;
      for (let k = u - BACK; k <= u + AHEAD; k++) {
        const c = center[((k % n) + n) % n];
        const dx = c[0] - px, dz = c[1] - pz;
        const d = dx * dx + dz * dz;
        if (d < bd) [best, bd] = [k, d];
      }
      u = best;
      if (u >= n * laps) {
        finished = true;
        return true;
      }
      return false;
    },
  };
}

/**
 * Clasificación: primero los que han acabado (por tiempo), luego los que corren (por lo que llevan de vuelta).
 * racers: [{ id, finishTick|null, progress, dnf? }]. Devuelve la lista ordenada (copia).
 */
export function raceOrder(racers) {
  return [...racers].sort((a, b) => {
    const fa = a.finishTick != null && !a.dnf, fb = b.finishTick != null && !b.dnf;
    if (fa && fb) return a.finishTick - b.finishTick;
    if (fa !== fb) return fa ? -1 : 1;
    if (!!a.dnf !== !!b.dnf) return a.dnf ? 1 : -1;
    return b.progress - a.progress;
  });
}

/**
 * Tiempo total estimado (s) de quien aún corre, a su ritmo medio: lo que lleva de vuelta (progress, 0..laps) y los
 * segundos que han pasado. null si no llegaría antes del tiempo límite (o si casi no se ha movido). Sin simular nada:
 * es lo que se usa al acabar tú, para no congelar el móvil calculando la física del resto.
 */
export function estimateRaceTime({ progress, elapsed, laps = 1, limit }) {
  const p = Math.min(0.999, Math.max(0, progress / laps));
  if (p <= 0.03 || !(elapsed > 0)) return null;
  const total = elapsed / p;
  return total <= limit ? total : null;
}

/** 83.456 s -> «1:23.45». */
export function formatRaceTime(sec) {
  if (sec == null || !Number.isFinite(sec)) return '—';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(2)}`;
}

const RECORD_KEY = 'gcb.race.best';

/** Mejor tiempo guardado de un circuito (segundos) o null. */
export function bestTime(storage, track) {
  try {
    const all = JSON.parse(storage?.getItem(RECORD_KEY) ?? '{}');
    return typeof all[track] === 'number' ? all[track] : null;
  } catch { return null; }
}

/** Guarda el tiempo si mejora el récord. Devuelve true si es récord nuevo. */
export function saveBestTime(storage, track, sec) {
  if (!storage || !Number.isFinite(sec)) return false;
  let all = {};
  try { all = JSON.parse(storage.getItem(RECORD_KEY) ?? '{}') ?? {}; } catch { all = {}; }
  if (typeof all[track] === 'number' && all[track] <= sec) return false;
  all[track] = Math.round(sec * 1000) / 1000;
  try { storage.setItem(RECORD_KEY, JSON.stringify(all)); } catch { return false; }
  return true;
}
