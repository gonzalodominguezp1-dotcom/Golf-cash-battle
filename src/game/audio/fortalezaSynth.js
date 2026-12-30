// Instrumentos de la música de La Fortaleza de los Espectros: JavaScript puro, para calcularla en un Worker y medirla en Node.
// Costura del bucle, como en krakenSynth.js: se escribe en un búfer circular y la reverberación da antes una vuelta con el final.
import { TAU, canvas, stack } from './fortalezaKit.js';
import { STEP_SECONDS, buildScore, loopFrames } from './fortalezaScore.js';

export const MUSIC_RATE = 22050;
const TARGET_RMS = 0.14, PEAK = 0.9; // las dos capas juntas: el mismo volumen que El Barco del Kraken

/** Calcula las dos capas. `pause` se espera de vez en cuando (en el hilo principal cede el paso; en el Worker, nada). */
export async function renderFortalezaLayers(rate = MUSIC_RATE, pause = null) {
  const score = buildScore(), layers = {};
  for (const name of ['vigilia', 'cima']) {
    const dry = new Float32Array(loopFrames(rate)), wet = new Float32Array(dry.length);
    let seed = 0;
    for (const n of score[name]) {
      const o = { rate, seed: ++seed, dur: n.len * STEP_SECONDS, f: n.midi == null ? 0 : 440 * 2 ** ((n.midi - 69) / 12) };
      const { d, send, gain } = INSTRUMENTS[n.ins](o), from = Math.round(n.step * STEP_SECONDS * rate), g = gain * n.vel;
      for (let i = 0, k = from; i < d.length; i++, k++) {
        if (k >= dry.length) k -= dry.length;
        dry[k] += d[i] * g;
        wet[k] += d[i] * g * send;
      }
      if (pause) await pause();
    }
    nave(dry, wet, rate);
    if (pause) await pause();
    layers[name] = dry;
  }
  level(layers.vigilia, layers.cima);
  return layers;
}

function level(a, b) {
  let sum = 0, peak = 1e-6;
  for (let i = 0; i < a.length; i++) {
    const v = a[i] + b[i];
    sum += v * v;
    peak = Math.max(peak, Math.abs(v), Math.abs(a[i]));
  }
  const g = Math.min(TARGET_RMS / Math.sqrt(sum / a.length || 1), PEAK / peak);
  for (let i = 0; i < a.length; i++) { a[i] *= g; b[i] *= g; }
}

/** Nave de piedra: cuatro retardos que se mezclan entre sí (matriz de Hadamard), unos 3 s de cola y cada vez más sorda. */
function nave(dry, wet, rate) {
  const n = dry.length, sizes = [0.0437, 0.0531, 0.0673, 0.0797].map((s) => Math.round(s * rate));
  const lines = sizes.map((s) => new Float32Array(s)), at = [0, 0, 0, 0], lp = [0, 0, 0, 0];
  const keep = sizes.map((s) => 10 ** ((-3 * s) / rate / 3.2)), damp = 1 - Math.exp((-TAU * 2600) / rate);
  for (let t = -Math.round(rate * 5); t < n; t++) {
    const x = wet[t < 0 ? t + n : t] * 0.5;
    for (let k = 0; k < 4; k++) lp[k] += damp * (lines[k][at[k]] - lp[k]);
    const a = lp[0] * keep[0], b = lp[1] * keep[1], c = lp[2] * keep[2], d = lp[3] * keep[3];
    lines[0][at[0]] = x + (a + b + c + d) / 2;
    lines[1][at[1]] = x + (a - b + c - d) / 2;
    lines[2][at[2]] = x + (a + b - c - d) / 2;
    lines[3][at[3]] = x + (a - b - c + d) / 2;
    for (let k = 0; k < 4; k++) if (++at[k] === sizes[k]) at[k] = 0;
    if (t >= 0) dry[t] += (a + b - c + d) * 0.6;
  }
}

/** Envolvente de nota sostenida, ya calculada: pasado `dur` se apaga en `release`. */
function held(n, rate, dur, attack, release) {
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    env[i] = (t < attack ? Math.sin(((Math.PI / 2) * t) / attack) ** 2 : 1) * (t > dur ? Math.max(0, 1 - (t - dur) / release) ** 2 : 1);
  }
  return env;
}

/** Tubos: senos en proporciones de registro de órgano, con un soplo mínimo al atacar. Sin vibrato: frío. */
function pipes({ rate, seed, dur, f }, stops, { attack, release, chiff = 0.05 }) {
  const c = canvas(dur + release, rate, seed), d = c.d, env = held(d.length, rate, dur, attack, release);
  stops.forEach(([ratio, a], k) => {
    const hz = f * ratio * (1 + 0.0007 * Math.sin(seed * 1.7 + k * 2.1));
    if (hz > rate * 0.4) return;
    const w = (TAU * hz) / rate, ph = (seed * 0.61 + k * 0.37) * TAU, turn = 2 * Math.cos(w);
    for (let i = 0, y = Math.sin(ph), y1 = Math.sin(ph - w); i < d.length; i++) {
      d[i] += a * y * env[i];
      const next = turn * y - y1;
      y1 = y;
      y = next;
    }
  });
  if (chiff) c.hiss(0, 0.3, () => Math.min(f * 6, 2600), (t) => chiff * Math.min(1, t / 0.02) * Math.exp(-t / 0.07), { q: 2 });
  return c.d;
}

/** Cuerda: sierras desafinadas (suma de armónicos con caída) por un paso bajo; `formants` la convierte en voz. */
function bowed({ rate, seed, dur, f }, { detune, attack, release, cut, vibrato = 0, formants = null, top = 16 }) {
  const { d } = canvas(dur + release, rate, seed), env = held(d.length, rate, dur, attack, release);
  const amps = [];
  for (let h = 1; h <= top && f * h < rate * 0.4; h++) {
    const hz = f * h;
    amps.push((formants ? 0.04 + formants.reduce((s, [fc, bw, g]) => s + g * Math.exp(-(((hz - fc) / bw) ** 2)), 0) : 1 / Math.sqrt(1 + (hz / cut) ** 4)) / h ** (formants ? 0.5 : 1));
  }
  detune.forEach((cents, v) => {
    const r = f * 2 ** (cents / 1200);
    let ph = ((seed * 0.37 + v * 0.29) % 1) * TAU;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate;
      ph += (TAU * r * (vibrato ? 1 + vibrato * Math.min(1, t / 1.2) * Math.sin(TAU * (4.6 + v * 0.23) * t + seed + v) : 1)) / rate;
      d[i] += (stack(ph, amps) / detune.length) * env[i];
    }
  });
  return d;
}

const INSTRUMENTS = {
  organo: (o) => ({ d: pipes(o, [[1, 0.6], [2, 0.36], [3, 0.12], [4, 0.14], [6, 0.04]], { attack: 0.35, release: 0.6 }), gain: 0.5, send: 0.4 }),
  // los armónicos 2 y 3 hacen que el pedal se note en el altavoz de un móvil
  pedal: (o) => ({ d: pipes(o, [[0.5, 0.3], [1, 0.8], [2, 0.42], [3, 0.2], [4, 0.1]], { attack: 0.3, release: 0.6, chiff: 0.03 }), gain: 0.5, send: 0.25 }),
  tubos: (o) => ({ d: pipes(o, [[1, 0.6], [2, 0.3], [4, 0.1], [5.98, 0.05]], { attack: 0.12, release: 0.5, chiff: 0.08 }), gain: 0.5, send: 0.6 }),
  contrabajo: (o) => ({ d: bowed(o, { detune: [-7, 6], attack: 0.8, release: 0.7, cut: 420, top: 12 }), gain: 0.6, send: 0.3 }),
  chelo: (o) => ({ d: bowed(o, { detune: [-3, 4], attack: 0.28, release: 0.5, cut: 760, vibrato: 0.004 }), gain: 0.62, send: 0.55 }),
  latido: (o) => ({ d: bowed(o, { detune: [-6, 6], attack: 0.03, release: 0.12, cut: 620, top: 12 }), gain: 0.6, send: 0.25 }),
  // coro sintético en «o» cerrada
  coro: (o) => ({ d: bowed(o, { detune: [-12, 1, 11], attack: 1.1, release: 1.2, vibrato: 0.005, top: 11, formants: [[430, 150, 1], [820, 180, 0.6], [2500, 350, 0.1]] }), gain: 0.55, send: 0.8 }),
  // campana lejana: parciales de bronce (con la tercera menor), sin apenas golpe
  campana(o) {
    const c = canvas(7, o.rate, o.seed);
    c.ring(0, [[0.5, 1, 0.5], [1, 0.85, 0.6], [1.19, 0.6, 0.35], [1.5, 0.45, 0.2], [2, 0.4, 0.28], [2.67, 0.22, 0.1], [4.1, 0.1, 0.05]].map(([k, s, a]) => [o.f * k, s, a]));
    return { d: c.d, gain: 0.45, send: 0.9 };
  },
  bombo(o) {
    const c = canvas(1.5, o.rate, o.seed);
    c.glide(0, 1.5, (t) => 47 + 48 * Math.exp(-t / 0.05), (t) => Math.exp(-t / 0.22) * Math.min(1, t / 0.004), [1, 0.35, 0.12]);
    c.hiss(0, 0.2, () => 420, (t) => 0.5 * Math.exp(-t / 0.03));
    return { d: c.d, gain: 0.75, send: 0.4 };
  },
};
