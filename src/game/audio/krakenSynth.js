// Instrumentos de la música de El Barco del Kraken: síntesis propia en JavaScript puro, sin WebAudio. Así se calcula en un
// Worker (krakenWorker.js) sin parar el juego y se puede medir en Node.
// Costura del bucle: todo se escribe en un búfer circular (lo que suena tras el final cae al principio) y la reverberación
// da una vuelta previa con el final del bucle, así que no hay corte ni hace falta fundido.
import { STEP_SECONDS, buildScore, loopFrames } from './krakenScore.js';

export const MUSIC_RATE = 22050; // mono: 7 MB por capa
const TAU = Math.PI * 2;
const TARGET_RMS = 0.14, PEAK = 0.9; // las dos capas juntas; igual que audio/arcadeMusic.js
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Calcula las dos capas. `pause` se espera de vez en cuando (en el hilo principal cede el paso; en el Worker, nada). */
export async function renderKrakenLayers(rate = MUSIC_RATE, pause = null) {
  const score = buildScore(), layers = {};
  for (const name of ['calma', 'tormenta']) {
    const dry = new Float32Array(loopFrames(rate)), wet = new Float32Array(dry.length);
    let i = 0;
    for (const n of score[name]) {
      INSTRUMENTS[n.ins]({ dry, wet, rate, from: Math.round(n.step * STEP_SECONDS * rate), dur: n.len * STEP_SECONDS, f: n.midi == null ? 0 : hz(n.midi), vel: n.vel, seed: ++i });
      if (pause && i % 6 === 0) await pause();
    }
    reverb(dry, wet, rate);
    if (pause) await pause();
    layers[name] = dry;
  }
  level(layers.calma, layers.tormenta);
  return layers;
}

/** Mismo volumen para las dos: el que deja la mezcla completa sin saturar. */
function level(a, b) {
  let sum = 0, peak = 1e-6;
  for (let i = 0; i < a.length; i++) {
    const v = a[i] + b[i];
    sum += v * v;
    peak = Math.max(peak, Math.abs(v), Math.abs(a[i]));
  }
  const g = Math.min(TARGET_RMS / Math.sqrt(sum / a.length || 1), PEAK / peak);
  for (let i = 0; i < a.length; i++) {
    a[i] *= g;
    b[i] *= g;
  }
}

/** Sala grande: seis peines con filtro y tres pasa-todo (Schroeder), sumados a la señal seca. */
function reverb(dry, wet, rate) {
  const n = dry.length, k = rate / 44100;
  const combs = [1687, 1601, 2053, 2251, 1867, 2399].map((d) => ({ b: new Float32Array(Math.round(d * k * 1.35)), i: 0, lp: 0 }));
  const passes = [556, 441, 225].map((d) => ({ b: new Float32Array(Math.round(d * k)), i: 0 }));
  const pre = Math.round(rate * 5);
  for (let t = -pre; t < n; t++) {
    const x = wet[t < 0 ? t + n : t];
    let y = 0;
    for (const c of combs) {
      const o = c.b[c.i];
      c.lp = o * 0.62 + c.lp * 0.38;
      c.b[c.i] = x + c.lp * 0.86;
      if (++c.i === c.b.length) c.i = 0;
      y += o;
    }
    y /= 6;
    for (const p of passes) {
      const o = p.b[p.i], v = y + o * 0.5;
      p.b[p.i] = v;
      if (++p.i === p.b.length) p.i = 0;
      y = o - v * 0.5;
    }
    if (t >= 0) dry[t] += y;
  }
}

/** Suma una muestra en la posición i (circular) y su parte a la reverberación. */
const add = ({ dry, wet }, i, v, send) => {
  const k = i % dry.length;
  dry[k] += v;
  wet[k] += v * send;
};
/** Escalón suavizado de la sierra (polyBLEP): evita el siseo del solapamiento. */
const blep = (p, dt) => {
  if (p < dt) { const x = p / dt; return x + x - x * x - 1; }
  if (p > 1 - dt) { const x = (p - 1) / dt; return x * x + x + x + 1; }
  return 0;
};

/**
 * Nota sostenida: sierras desafinadas por un filtro paso bajo de dos polos que se abre con la nota, con vibrato opcional.
 * formants: además, tres filtros de vocal (coro).
 */
function sustained(o, { gain, detune, attack, release, cut, bright = 0, bite = 0.12, vibrato = 0, vibRate = 5.3, send = 0.3, formants = null }) {
  const { rate, from, dur, f, vel, seed } = o;
  const total = dur + release, n = Math.round(total * rate), voices = detune.map((c, i) => ({ r: 2 ** (c / 1200), p: ((seed * 0.37 + i * 0.29) % 1) }));
  let lo = 0, band = 0;
  const F = formants?.map(([fc, q, g]) => ({ k: 2 * Math.sin((Math.PI * fc) / rate), q: 1 / q, g, lo: 0, band: 0 }));
  for (let i = 0; i < n; i++) {
    const t = i / rate, env = (t < attack ? (t / attack) ** 1.3 : 1) * (t > dur ? Math.max(0, 1 - (t - dur) / release) ** 2 : 1);
    const vib = vibrato ? 1 + vibrato * Math.min(1, Math.max(0, (t - 0.18) / 0.5)) * Math.sin(TAU * vibRate * t + seed) : 1, dt = (f * vib) / rate;
    let x = 0;
    for (const v of voices) {
      const d = dt * v.r;
      v.p += d;
      if (v.p >= 1) v.p -= 1;
      x += 2 * v.p - 1 - blep(v.p, d);
    }
    x /= voices.length;
    let y;
    if (F) {
      y = 0;
      for (const s of F) {
        s.lo += s.k * s.band;
        s.band += s.k * (x - s.lo - s.q * s.band);
        y += s.band * s.g;
      }
    } else {
      const c = Math.min(rate * 0.2, cut * (0.35 + 0.65 * env) + bright * vel * Math.exp(-t / bite)), k = 2 * Math.sin((Math.PI * c) / rate);
      lo += k * band;
      band += k * (x - lo - 1.15 * band);
      y = lo;
    }
    add(o, from + i, y * env * vel * gain, send);
  }
}
/** Golpe de membrana: tono que cae más un chasquido de ruido. */
function drum(o, { gain, high, low, glide, decay, click, clickDecay, send }) {
  const { rate, from, vel, seed } = o, n = Math.round(decay * 6 * rate), noise = rng(seed * 7 + 3);
  let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    ph += (TAU * (low + (high - low) * Math.exp(-t / glide))) / rate;
    lp += 0.35 * (noise() * 2 - 1 - lp);
    add(o, from + i, (Math.sin(ph) * Math.exp(-t / decay) + 0.35 * Math.sin(ph * 1.59) * Math.exp(-t / (decay * 0.4)) + lp * click * Math.exp(-t / clickDecay)) * Math.min(1, t / 0.002) * vel * gain, send);
  }
}
function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const INSTRUMENTS = {
  cuerdas: (o) => sustained(o, { gain: 0.5, detune: [-9, 1, 10], attack: Math.min(0.3, o.dur * 0.3), release: 0.35, cut: 1500, vibrato: 0.003, send: 0.35 }),
  violin: (o) => sustained(o, { gain: 0.58, detune: [-3, 4], attack: 0.07, release: 0.2, cut: 2600, bright: 700, vibrato: 0.0065, vibRate: 5.7, send: 0.45 }),
  trompa: (o) => sustained(o, { gain: 0.62, detune: [-4, 3], attack: 0.06, release: 0.22, cut: 950, bright: 900, bite: 0.18, vibrato: 0.002, send: 0.45 }),
  bajo: (o) => sustained(o, { gain: 0.6, detune: [-5, 5], attack: 0.03, release: 0.12, cut: 420, bright: 380, send: 0.1 }),
  metal: (o) => sustained(o, { gain: 0.62, detune: [-7, 0, 8], attack: 0.03, release: 0.12, cut: 850, bright: 1900, bite: 0.14, send: 0.3 }),
  picado: (o) => sustained(o, { gain: 0.62, detune: [-8, 7], attack: 0.006, release: 0.07, cut: 1500, bright: 1400, bite: 0.04, send: 0.18 }),
  coro: (o) => sustained(o, { gain: 0.42, detune: [-14, -5, 4, 13], attack: 0.35, release: 0.5, cut: 0, vibrato: 0.005, vibRate: 4.9, send: 0.6, formants: [[640, 5, 0.6], [1080, 7, 0.45], [2600, 9, 0.18]] }),
  arpa(o) {
    // cuerda pulsada: cinco parciales, cada uno un resonador que se apaga (sin un seno por muestra)
    const { rate, from, f, vel } = o, n = Math.round(1.2 * rate), parts = [];
    for (let h = 1; h <= 5 && f * h < rate * 0.45; h++) {
      const w = (TAU * f * h * (1 + 0.0004 * h * h)) / rate, d = Math.exp(-(2.6 + 1.7 * h) / rate);
      parts.push({ a: 2 * d * Math.cos(w), b: d * d, y1: Math.sin(w) / h ** 1.25, y2: 0 });
    }
    for (let i = 0; i < n; i++) {
      let y = 0;
      for (const p of parts) {
        const v = p.y1;
        p.y1 = p.a * v - p.b * p.y2;
        p.y2 = v;
        y += v;
      }
      const t = i / rate;
      add(o, from + i, y * Math.min(1, t / 0.003) * Math.min(1, (1.2 - t) / 0.08) * vel * 0.42, 0.4);
    }
  },
  pandero: (o) => drum(o, { gain: 0.8, high: 190, low: 92, glide: 0.03, decay: 0.13, click: 0.5, clickDecay: 0.025, send: 0.25 }),
  taiko: (o) => drum(o, { gain: 0.66, high: 128, low: 54, glide: 0.05, decay: 0.3, click: 0.7, clickDecay: 0.03, send: 0.3 }),
  gong(o) {
    const { rate, from, vel } = o, n = Math.round(3.4 * rate);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      let y = 0;
      for (const [f, d, a] of [[82.4, 1.4, 1], [123.6, 1.1, 0.5], [207.1, 0.8, 0.4], [311.8, 0.6, 0.3], [474.6, 0.45, 0.22]]) y += Math.sin(TAU * f * t + 0.6 * Math.sin(TAU * 1.7 * t)) * Math.exp(-t / d) * a;
      add(o, from + i, y * Math.min(1, t / 0.02) * Math.min(1, (3.4 - t) / 0.2) * vel * 0.3, 0.5);
    }
  },
  plato(o) { // redoble que crece y rompe en el compás siguiente
    const { rate, from, dur, vel, seed } = o, noise = rng(seed), n = Math.round((dur + 1.4) * rate);
    let last = 0, lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, w = noise() * 2 - 1;
      lp += 0.6 * (w - last - lp);
      last = w;
      add(o, from + i, lp * (t < dur ? 0.55 * (t / dur) ** 2.2 : Math.exp(-(t - dur) / 0.4) * Math.min(1, (dur + 1.4 - t) / 0.1)) * vel * 0.4, 0.3);
    }
  },
};
