// Motor de la música de los mapas (pieces/*.js): JavaScript puro, sin WebAudio. Corre en un Worker (pieceWorker.js) y se
// mide en Node. Cada nota distinta (instrumento, tono, duración y acento) se calcula una vez y se copia donde se repite:
// así una pista tarda poco también en un móvil.
// Costura del bucle: todo se escribe en un búfer circular, así que lo que suena tras el final cae al principio.
//
// Una pieza es un objeto:
//   { id, title, stepSeconds, steps, echo?: { steps, feedback }, instruments, notes() }
//   instruments: { nombre: { voice, gain, send?, echo? } }  · send: parte que va a la sala · echo: parte que va al eco
//   notes(): [{ ins, step, len, midi, vel }]                · step y len en pasos (admiten decimales); midi null en golpes
// `voice` es una función ({ f, dur, vel, rate, seed }) => Float32Array; las de abajo cubren casi todo.
import { blep, reverb, rng } from './synthCore.js';

export const MUSIC_RATE = 22050; // mono: 88 KB por segundo
const TAU = Math.PI * 2;
const TARGET_RMS = 0.14, PEAK = 0.9; // igual que las demás pistas del juego
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

export const pieceSeconds = (piece) => piece.steps * piece.stepSeconds;
export const pieceFrames = (piece, rate = MUSIC_RATE) => Math.round(pieceSeconds(piece) * rate);

/** Calcula la pista entera. `pause` se espera de vez en cuando (en el hilo principal cede el paso; en el Worker, nada). */
export async function renderPiece(piece, rate = MUSIC_RATE, pause = null) {
  const n = pieceFrames(piece, rate);
  const dry = new Float32Array(n), wet = new Float32Array(n), far = piece.echo ? new Float32Array(n) : null;
  const cache = new Map();
  for (const { ins, step, len, midi = null, vel } of piece.notes()) {
    const { voice, gain, send = 0.25, echo = 0 } = piece.instruments[ins];
    const accent = Math.max(0.25, Math.min(1, Math.round(vel * 4) / 4)); // solo para el brillo: el volumen usa `vel`
    const key = `${ins}|${midi}|${len}|${accent}`;
    let note = cache.get(key);
    if (!note) {
      note = voice({ f: midi === null ? 0 : hz(midi), dur: len * piece.stepSeconds, vel: accent, rate, seed: cache.size + 1 });
      cache.set(key, note);
      if (pause) await pause();
    }
    const from = Math.round(step * piece.stepSeconds * rate), g = gain * vel, s = g * send, e = far ? g * echo : 0;
    for (let i = 0, k = from % n; i < note.length; i++) {
      dry[k] += note[i] * g;
      wet[k] += note[i] * s;
      if (e) far[k] += note[i] * e;
      if (++k === n) k = 0;
    }
  }
  if (far) {
    const gap = Math.round(piece.echo.steps * piece.stepSeconds * rate);
    for (let r = 1, g = piece.echo.feedback; g > 0.03 && r <= 12; r++, g *= piece.echo.feedback) {
      for (let i = 0, k = (r * gap) % n; i < n; i++) {
        dry[k] += far[i] * g;
        wet[k] += far[i] * g * 0.3;
        if (++k === n) k = 0;
      }
      if (pause) await pause();
    }
  }
  reverb(dry, wet, rate);
  level(dry);
  return dry;
}

/** Quita la componente continua y deja la pista al volumen común sin saturar. */
function level(d) {
  let mean = 0, sum = 0, peak = 1e-6;
  for (let i = 0; i < d.length; i++) mean += d[i];
  mean /= d.length;
  for (let i = 0; i < d.length; i++) {
    d[i] -= mean;
    sum += d[i] * d[i];
    peak = Math.max(peak, Math.abs(d[i]));
  }
  const g = Math.min(TARGET_RMS / Math.sqrt(sum / d.length || 1), PEAK / peak);
  for (let i = 0; i < d.length; i++) d[i] *= g;
}

// ---------- voces: cada función devuelve un `voice` ----------
/** Ataque con curva, sostén y cierre a cero. */
const envelope = (t, dur, attack, release) => (t < attack ? (t / attack) ** 1.3 : 1) * (t > dur ? Math.max(0, 1 - (t - dur) / release) ** 2 : 1);
/** Vibrato que entra a los `late` segundos. */
const wobble = (t, depth, speed, seed, late = 0.18) => (depth ? 1 + depth * Math.min(1, Math.max(0, (t - late) / 0.5)) * Math.sin(TAU * speed * t + seed) : 1);

/**
 * Sierras desafinadas por un filtro que se abre con la nota: cuerdas, metales, bajo, sintetizadores.
 * detune en centésimas; cut: corte (Hz); bright y bite: brillo extra del ataque (Hz) y cuánto dura (s);
 * formants: [[Hz, Q, ganancia]] en lugar del filtro (coro: [[640, 5, 0.6], [1080, 7, 0.45], [2600, 9, 0.18]]).
 */
export const saw = ({ detune = [-6, 6], attack = 0.05, release = 0.2, cut = 1500, bright = 0, bite = 0.12, vibrato = 0, vibRate = 5.3, formants = null }) => ({ f, dur, vel, rate, seed }) => {
  const rise = Math.min(attack, dur * 0.6), out = new Float32Array(Math.ceil((dur + release) * rate));
  const voices = detune.map((c, i) => ({ r: 2 ** (c / 1200), p: (seed * 0.37 + i * 0.29) % 1 }));
  const F = formants?.map(([fc, q, g]) => ({ k: 2 * Math.sin((Math.PI * Math.min(fc, rate / 7)) / rate), q: 1 / q, g, lo: 0, band: 0 }));
  let lo = 0, band = 0, k = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, env = envelope(t, dur, rise, release), dt = (f * wobble(t, vibrato, vibRate, seed)) / rate;
    let x = 0, y = 0;
    for (const v of voices) {
      const d = dt * v.r;
      v.p += d;
      if (v.p >= 1) v.p -= 1;
      x += 2 * v.p - 1 - blep(v.p, d);
    }
    x /= voices.length;
    if (F) {
      for (const s of F) {
        s.lo += s.k * s.band;
        s.band += s.k * (x - s.lo - s.q * s.band);
        y += s.band * s.g;
      }
    } else {
      if (i % 16 === 0) k = 2 * Math.sin((Math.PI * Math.min(rate * 0.18, cut * (0.35 + 0.65 * env) + (bright && bright * vel * Math.exp(-t / bite)))) / rate);
      lo += k * band;
      band += k * (x - lo - 1.15 * band);
      y = lo;
    }
    out[i] = y * env;
  }
  return out;
};

/**
 * Tubo o lengüeta: onda fija hecha con `harmonics` (amplitud de cada armónico desde el 1). Flauta, silbido, órgano,
 * acordeón, tarareo. breath: ruido de aire (0..0.3); scoop: semitonos por debajo de los que arranca y en `slide` s llega;
 * detune: varias copias (acordeón: [-9, 9]); tremolo y tremRate: vaivén de volumen.
 */
export const pipe = ({ harmonics = [1], attack = 0.05, release = 0.12, vibrato = 0, vibRate = 5, late = 0.18, breath = 0, scoop = 0, slide = 0.06, detune = [0], tremolo = 0, tremRate = 5 }) => ({ f, dur, rate, seed }) => {
  const rise = Math.min(attack, dur * 0.6), out = new Float32Array(Math.ceil((dur + release) * rate));
  const size = 2048, wave = new Float32Array(size + 1), noise = rng(seed * 11 + 5);
  let total = 0;
  harmonics.forEach((a, h) => {
    if (!a || f * (h + 1) > rate * 0.45) return;
    total += Math.abs(a);
    for (let i = 0; i <= size; i++) wave[i] += a * Math.sin((TAU * (h + 1) * i) / size);
  });
  const voices = detune.map((c, i) => ({ r: 2 ** (c / 1200), p: (seed * 0.31 + i * 0.41) % 1 }));
  const norm = 1 / ((total || 1) * voices.length), kb = 2 * Math.sin((Math.PI * Math.min(f * 1.5, rate / 7)) / rate);
  let lo = 0, band = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, bend = scoop && t < slide ? 2 ** ((-scoop * (1 - t / slide)) / 12) : 1, dt = (f * bend * wobble(t, vibrato, vibRate, seed, late)) / rate;
    let y = 0;
    for (const v of voices) {
      v.p += dt * v.r;
      if (v.p >= 1) v.p -= 1;
      const at = v.p * size, j = at | 0;
      y += wave[j] + (wave[j + 1] - wave[j]) * (at - j);
    }
    y *= norm;
    if (breath) {
      lo += kb * band;
      band += kb * (noise() * 2 - 1 - lo - 0.35 * band);
      y += band * breath * (1 + 2 * Math.exp(-t / 0.04));
    }
    out[i] = y * envelope(t, dur, rise, release) * (tremolo ? 1 - tremolo * (0.5 + 0.5 * Math.sin(TAU * tremRate * t)) : 1);
  }
  return out;
};

/**
 * Cuerpo que resuena y se apaga: modes = [[relación con la fundamental, amplitud, segundos de caída]]. Campanas, celesta,
 * marimba, arpa, koto, guitarra, clavecín, piano. hold: si no es null, la nota se corta al acabar `dur` con ese apagado (s).
 * bend: semitonos por encima de los que arranca (koto); tremolo y tremRate como en `pipe`; noise: golpe de púa o macillo.
 */
export const strike = ({ modes, attack = 0.002, tail = null, hold = null, bend = 0, bendTime = 0.05, tremolo = 0, tremRate = 6, noise = 0, noiseDecay = 0.008 }) => ({ f, dur, vel, rate, seed }) => {
  const long = tail ?? Math.min(4, Math.max(...modes.map((m) => m[2])) * 5), secs = hold === null ? long : Math.min(long, dur + hold);
  const out = new Float32Array(Math.ceil(secs * rate)), hit = rng(seed * 7 + 3), fade = Math.min(0.05, secs * 0.2);
  // cuánto sube el tono en cada muestra: igual para todos los modos
  const slide = bend ? Float64Array.from(out, (_, i) => 2 ** ((bend * Math.exp(-(i / rate) / bendTime)) / 12)) : null;
  modes.forEach(([ratio, amp, decay], m) => {
    if (f * ratio > rate * 0.45) return;
    const a = m ? amp * (0.55 + 0.45 * vel) : amp; // más fuerte, más brillante
    if (bend) {
      let p = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / rate;
        p += (TAU * f * ratio * slide[i]) / rate;
        out[i] += a * Math.sin(p) * Math.exp(-t / decay);
      }
      return;
    }
    const w = (TAU * f * ratio) / rate, d = Math.exp(-1 / (decay * rate)), c = 2 * d * Math.cos(w), dd = d * d;
    let y1 = a * d * Math.sin(w), y2 = 0;
    for (let i = 1; i < out.length; i++) {
      out[i] += y1;
      const y = c * y1 - dd * y2;
      y2 = y1;
      y1 = y;
    }
  });
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    let g = Math.min(1, t / attack) * Math.min(1, (secs - t) / fade);
    if (hold !== null && t > dur) g *= Math.max(0, 1 - (t - dur) / hold) ** 2;
    if (tremolo) g *= 1 - tremolo * (0.5 + 0.5 * Math.sin(TAU * tremRate * t));
    out[i] = (out[i] + (noise ? (hit() * 2 - 1) * noise * vel * Math.exp(-t / noiseDecay) : 0)) * g;
  }
  return out;
};

/** Membrana: tono que cae de `high` a `low` (Hz) más un chasquido. Bombo, timbal, taiko, pandero, conga. */
export const drum = ({ high, low, glide = 0.04, decay = 0.2, click = 0.4, clickDecay = 0.02 }) => ({ rate, seed }) => {
  const out = new Float32Array(Math.ceil(decay * 6 * rate)), noise = rng(seed * 7 + 3);
  let p = 0, lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    p += (TAU * (low + (high - low) * Math.exp(-t / glide))) / rate;
    lp += 0.35 * (noise() * 2 - 1 - lp);
    out[i] = (Math.sin(p) * Math.exp(-t / decay) + 0.35 * Math.sin(p * 1.59) * Math.exp(-t / (decay * 0.4)) + lp * click * Math.exp(-t / clickDecay)) * Math.min(1, t / 0.002);
  }
  return out;
};

/**
 * Ruido entre `low` y `high` Hz: platos, maracas, palmas, escobillas, viento. attack y decay en segundos; con `swell`
 * crece durante toda la nota y luego cae; claps: golpes seguidos muy juntos (palmas: 3).
 */
export const noise = ({ low = 200, high = 8000, attack = 0.001, decay = 0.05, swell = false, claps = 1 }) => ({ dur, rate, seed }) => {
  const rise = swell ? dur : attack, gap = 0.011, secs = rise + (claps - 1) * gap + decay * 6;
  const out = new Float32Array(Math.ceil(secs * rate)), white = rng(seed * 13 + 1);
  const a = 1 - Math.exp((-TAU * low) / rate), b = 1 - Math.exp((-TAU * Math.min(high, rate * 0.45)) / rate);
  let slow = 0, fast = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, w = white() * 2 - 1;
    fast += b * (w - fast);
    slow += a * (fast - slow);
    let g = t < rise ? (t / rise) ** (swell ? 2.2 : 1) : 0;
    if (t >= rise) for (let c = 0; c < claps; c++) { const at = t - rise - c * gap; if (at >= 0) g = Math.exp(-at / (c === claps - 1 ? decay : 0.006)); }
    out[i] = (fast - slow) * g * Math.min(1, (secs - t) / 0.01);
  }
  return out;
};
