// Banda del pasodoble de La Plaza de Las Ventas: JavaScript puro, para calcularlo en un Worker y medirlo en Node.
// Costura del bucle: se escribe en un búfer circular y la reverberación da antes una vuelta con el final.
import { TAU, canvas, stack } from './fortalezaKit.js';
import { LOOP_FRAMES, MUSIC_RATE, STEP_FRAMES, buildScore } from './ventasScore.js';

const TARGET_RMS = 0.14, PEAK = 0.9; // el mismo volumen que El Barco y La Fortaleza

/** Calcula la pista (mono). `pause` se espera de vez en cuando: en el hilo principal cede el paso; en el Worker, nada. */
export async function renderVentas(pause = null) {
  const dry = new Float32Array(LOOP_FRAMES), wet = new Float32Array(LOOP_FRAMES), hechas = new Map();
  for (const n of buildScore()) {
    // la misma nota del mismo instrumento se repite mucho: se calcula una vez
    const key = `${n.ins} ${n.midi} ${n.len.toFixed(2)}`;
    if (!hechas.has(key)) {
      hechas.set(key, BANDA[n.ins]({ seed: hechas.size + 1, dur: (n.len * STEP_FRAMES) / MUSIC_RATE, f: n.midi == null ? 0 : 440 * 2 ** ((n.midi - 69) / 12) }));
      if (pause) await pause();
    }
    const { d, gain, send } = hechas.get(key), g = gain * n.vel;
    for (let i = 0, k = n.step * STEP_FRAMES; i < d.length; i++, k++) {
      if (k >= LOOP_FRAMES) k -= LOOP_FRAMES;
      dry[k] += d[i] * g;
      wet[k] += d[i] * g * send;
    }
  }
  if (pause) await pause();
  plaza(dry, wet);
  if (pause) await pause();
  return nivela(dry);
}

/** Volumen final. Los picos de la percusión se doblan con suavidad en vez de bajar toda la banda. */
function nivela(d) {
  let sum = 0;
  for (const v of d) sum += v * v;
  let g = TARGET_RMS / Math.sqrt(sum / d.length || 1);
  for (let pass = 0; pass < 3; pass++) {
    let s = 0;
    for (const v of d) { const y = PEAK * Math.tanh((v * g) / PEAK); s += y * y; }
    g *= TARGET_RMS / Math.sqrt(s / d.length);
  }
  for (let i = 0; i < d.length; i++) d[i] = PEAK * Math.tanh((d[i] * g) / PEAK);
  return d;
}

/** Eco del graderío: cuatro retardos mezclados, cola corta (1,2 s): suena al aire libre, no a nave. */
function plaza(dry, wet) {
  const n = dry.length, sizes = [0.0311, 0.0397, 0.0523, 0.0641].map((s) => Math.round(s * MUSIC_RATE));
  const lines = sizes.map((s) => new Float32Array(s)), at = [0, 0, 0, 0], lp = [0, 0, 0, 0];
  const keep = sizes.map((s) => 10 ** ((-3 * s) / MUSIC_RATE / 1.2)), damp = 1 - Math.exp((-TAU * 3200) / MUSIC_RATE);
  for (let t = -Math.round(MUSIC_RATE * 2.5); t < n; t++) {
    const x = wet[t < 0 ? t + n : t] * 0.5;
    for (let k = 0; k < 4; k++) lp[k] += damp * (lines[k][at[k]] - lp[k]);
    const a = lp[0] * keep[0], b = lp[1] * keep[1], c = lp[2] * keep[2], d = lp[3] * keep[3];
    lines[0][at[0]] = x + (a + b + c + d) / 2;
    lines[1][at[1]] = x + (a - b + c - d) / 2;
    lines[2][at[2]] = x + (a + b - c - d) / 2;
    lines[3][at[3]] = x + (a - b - c + d) / 2;
    for (let k = 0; k < 4; k++) if (++at[k] === sizes[k]) at[k] = 0;
    if (t >= 0) dry[t] += (a + b - c + d) * 0.5;
  }
}

/**
 * Viento: armónicos que se abren al atacar (brillo) y se cierran al soltar. `voces` son los músicos, algo desafinados.
 * `amps(brillo)` da los armónicos de cada momento; se recalculan cada 64 muestras.
 */
function viento({ seed, dur, f }, { amps, ataque, suelta, voces = [0], vibrato = 0, brillo, soplo = 0 }) {
  const c = canvas(dur + suelta, MUSIC_RATE, seed), d = c.d;
  const env = (t) => Math.min(1, t / ataque) * (0.82 + 0.18 * Math.exp(-t / 0.09)) * (t > dur ? Math.max(0, 1 - (t - dur) / suelta) ** 2 : 1);
  voces.forEach((cents, v) => {
    const hz = f * 2 ** (cents / 1200);
    let ph = ((seed * 0.37 + v * 0.29) % 1) * TAU, a = null;
    for (let i = 0; i < d.length; i++) {
      const t = i / MUSIC_RATE, e = env(t);
      if (i % 64 === 0) a = amps(brillo * (0.45 + 0.55 * e), hz);
      // la nota entra un poco baja y sube, como en un metal de verdad
      ph += (TAU * hz * (1 - 0.012 * Math.exp(-t / 0.018) + vibrato * Math.min(1, t / 0.35) * Math.sin(TAU * 5.4 * t + v))) / MUSIC_RATE;
      d[i] += (stack(ph, a) / voces.length) * e;
    }
  });
  if (soplo) c.hiss(0, Math.min(0.12, dur), () => Math.min(f * 4, 3000), (t) => soplo * Math.exp(-t / 0.03), { q: 1.5 });
  // sin clic al final
  const z = Math.min(d.length, 60);
  for (let i = 0; i < z; i++) d[d.length - 1 - i] *= i / z;
  return d;
}
/** Metal: todos los armónicos, con un resalte ancho en `centro` (la campana) y caída que depende del brillo. */
const metal = (centro, max) => (b, f) => Array.from({ length: Math.min(max, Math.floor((MUSIC_RATE * 0.42) / f)) }, (_, k) => {
  const h = (k + 1) * f;
  return 0.5 * Math.exp(-h / (b * 2600)) * (0.45 + Math.exp(-(((h - centro) / (centro * 0.75)) ** 2)));
});
/** Clarinete: mandan los impares. */
const cana = (b, f) => Array.from({ length: Math.min(11, Math.floor((MUSIC_RATE * 0.42) / f)) }, (_, k) => ((k % 2 ? 0.12 : 1) * 0.55 * Math.exp(-(k * f) / (b * 2400))) / (1 + k * 0.35));

const golpe = (sec, seed, fn) => { const c = canvas(sec, MUSIC_RATE, seed); fn(c); return c.d; };
const BANDA = {
  trompeta: (o) => ({ d: viento(o, { amps: metal(1300, 14), ataque: 0.016, suelta: 0.07, voces: [-5, 4], vibrato: 0.004, brillo: 1, soplo: 0.05 }), gain: 0.62, send: 0.35 }),
  clarinete: (o) => ({ d: viento(o, { amps: cana, ataque: 0.02, suelta: 0.06, voces: [-4, 5], vibrato: 0.002, brillo: 0.9, soplo: 0.03 }), gain: 0.5, send: 0.35 }),
  bombardino: (o) => ({ d: viento(o, { amps: metal(520, 14), ataque: 0.035, suelta: 0.12, voces: [-4, 4], vibrato: 0.006, brillo: 0.5 }), gain: 0.85, send: 0.4 }),
  trompa: (o) => ({ d: viento(o, { amps: metal(480, 10), ataque: 0.014, suelta: 0.06, voces: [0], brillo: 0.4 }), gain: 0.42, send: 0.35 }),
  tuba: (o) => ({ d: viento(o, { amps: metal(240, 10), ataque: 0.02, suelta: 0.09, voces: [0], brillo: 0.24 }), gain: 0.95, send: 0.15 }),
  bombo: ({ seed }) => ({
    d: golpe(0.7, seed, (c) => {
      c.glide(0, 0.68, (t) => 58 + 46 * Math.exp(-t / 0.035), (t) => Math.exp(-t / 0.13) * Math.min(1, t / 0.003), [1, 0.4, 0.16]);
      c.hiss(0, 0.1, () => 700, (t) => 0.5 * Math.exp(-t / 0.015));
    }), gain: 0.6, send: 0.2,
  }),
  platillo: ({ seed }) => ({
    d: golpe(1.1, seed, (c) => {
      c.hiss(0, 1.08, () => 3100, (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.2), { q: 0.8 });
      c.ring(0, [[2130, 0.12, 0.08], [3170, 0.1, 0.07], [4410, 0.08, 0.06]]);
    }), gain: 0.3, send: 0.25,
  }),
  caja: ({ seed }) => ({
    d: golpe(0.22, seed, (c) => {
      c.hiss(0, 0.2, () => 2600, (t) => Math.exp(-t / 0.04), { q: 0.6 });
      c.ring(0, [[196, 0.03, 0.6], [331, 0.02, 0.35]]);
    }), gain: 0.24, send: 0.2,
  }),
  castanuela: ({ seed }) => ({ d: golpe(0.09, seed, (c) => c.ring(0, [[1180, 0.007, 0.7], [2240, 0.005, 0.5], [3650, 0.003, 0.25]])), gain: 0.3, send: 0.3 }),
};
