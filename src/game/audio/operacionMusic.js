// Música de La Gran Operación: instrumentos y mezcla en JavaScript puro. Son notas cortas y repetidas: cada una se calcula
// una vez, así que basta con ir a trozos en el hilo del juego, sin Worker. Una sola capa, en mono.
// Costura del bucle: se escribe en un búfer circular, eco incluido.
import { canvas, swell } from './fortalezaKit.js';
import { STEP_SECONDS, buildScore, loopFrames } from './operacionScore.js';

export const MUSIC_RATE = 22050;
const TARGET_RMS = 0.12, PEAK = 0.9; // algo por debajo de las demás: tiene que dejar oír el monitor
const ECO = [[0.031, 0.16], [0.047, -0.13], [0.071, 0.1], [0.113, 0.07]]; // sala pequeña: [retardo s, ganancia]

const INSTRUMENTS = {
  bajo(c, f) {
    c.ring(0, [[f, 0.16, 0.8], [f * 2, 0.12, 0.5], [f * 3, 0.08, 0.3], [f * 4, 0.05, 0.18], [f * 5, 0.03, 0.1]]);
    c.hiss(0, 0.03, () => 700, (t) => 0.3 * Math.exp(-t / 0.006));
  },
  pizz(c, f) {
    c.ring(0, [1, 2, 3, 4, 5, 6].map((h) => [f * h, 0.085 / h ** 0.7, 0.6 / h]));
    c.hiss(0, 0.02, () => 1900, (t) => 0.2 * Math.exp(-t / 0.004));
  },
  marimba(c, f) {
    c.ring(0, [[f, 0.15, 0.8], [f * 3.98, 0.035, 0.22], [f * 9.6, 0.01, 0.08]]);
    c.hiss(0, 0.015, () => 1400, (t) => 0.2 * Math.exp(-t / 0.003));
  },
  // doble lengüeta: el segundo y el tercer armónico mandan sobre el primero
  fagot(c, f, dur) {
    c.glide(0, dur + 0.05, (t) => f * (1 - 0.03 * Math.exp(-t / 0.02)), (t) => Math.min(1, t / 0.018, Math.max(0, (dur + 0.05 - t) / 0.05)) * (0.75 + 0.25 * Math.exp(-t / 0.08)), [0.3, 0.42, 0.34, 0.2, 0.1, 0.08, 0.05]);
  },
  caja(c) { c.ring(0, [[610, 0.018, 0.6], [930, 0.012, 0.35]]); },
  escobilla(c) { c.hiss(0, 0.09, () => 3000, swell(0.02, 0.09), { q: 0.8 }); },
  latido(c) { c.glide(0, 0.25, (t) => 58 + 50 * Math.exp(-t / 0.025), (t) => Math.exp(-t / 0.055) * Math.min(1, t / 0.004), [1, 0.5, 0.25]); },
};
const LARGO = { bajo: 1.1, pizz: 0.6, marimba: 1.05, caja: 0.13, escobilla: 0.1, latido: 0.3 };

/** Calcula el bucle. `pause` se espera de vez en cuando, para ceder el hilo. */
export async function renderOperacionLoop(rate = MUSIC_RATE, pause = async () => {}) {
  const n = loopFrames(rate), dry = new Float32Array(n), notes = {};
  for (const { ins, step, len, midi, vel } of buildScore()) {
    const key = `${ins}|${midi}|${ins === 'fagot' ? len : ''}`, from = Math.round(step * STEP_SECONDS * rate);
    if (!notes[key]) {
      const dur = len * STEP_SECONDS * 0.9, c = canvas(LARGO[ins] ?? dur + 0.05, rate, 60 + Object.keys(notes).length);
      INSTRUMENTS[ins](c, midi === null ? 0 : 440 * 2 ** ((midi - 69) / 12), dur);
      notes[key] = c.d;
    }
    const d = notes[key];
    for (let i = 0; i < d.length; i++) dry[(from + i) % n] += d[i] * vel;
    await pause();
  }
  const out = dry.slice();
  await pause();
  for (const [s, g] of ECO) {
    const lag = Math.round(s * rate);
    for (let i = 0, k = n - lag; i < n; i++, k++) { if (k >= n) k -= n; out[i] += dry[k] * g; }
    await pause();
  }
  let sum = 0, peak = 1e-6;
  for (let i = 0; i < n; i++) { const v = out[i], w = v < 0 ? -v : v; sum += v * v; if (w > peak) peak = w; }
  await pause();
  const g = Math.min(TARGET_RMS / Math.sqrt(sum / n || 1), PEAK / peak);
  for (let a = 0; a < n; a += 1 << 17) {
    const part = out.subarray(a, a + (1 << 17));
    for (let i = 0; i < part.length; i++) part[i] *= g;
    await pause();
  }
  return out;
}

export async function renderOperacionMusic(ctx) {
  let since = performance.now();
  const data = await renderOperacionLoop(MUSIC_RATE, async () => {
    if (performance.now() - since < 6) return;
    await new Promise((r) => { setTimeout(r, 0); });
    since = performance.now();
  });
  const out = ctx.createBuffer(1, data.length, MUSIC_RATE);
  out.copyToChannel(data, 0);
  return out;
}
