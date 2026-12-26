// Convierte la partitura de arcadeScore.js en un bucle de audio, una sola vez, con OfflineAudioContext (que calcula
// fuera del hilo principal). Memoria: mono a 22.050 Hz son 9,7 MB para 1 min 50 s; en estéreo a 44.100 serían 38,7.
// El brillo perdido por encima de 11 kHz encaja con el sonido retro, y la anchura estéreo la añade audio.js al sonar.
//
// Pocos nodos: cada voz es un oscilador fijo con su tono y volumen programados, no uno por nota.
// Costura: se calculan dos compases de más y esa cola (eco y notas que se apagan) se suma al principio. Por eso no
// puede haber nada no lineal en el grafo (ni compresor ni distorsión).

import { BPM, DRUMS, LOOP_SECONDS, STEP_SECONDS, STEPS_PER_BAR, buildScore, loopFrames } from './arcadeScore.js';

export const MUSIC_RATE = 22050;
const TAIL_SECONDS = 2 * STEPS_PER_BAR * STEP_SECONDS;
const TARGET_RMS = 0.14; // unos -17 dB: bajo los efectos
const PEAK = 0.9;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const rest = () => new Promise((r) => { setTimeout(r, 0); }); // cede el hilo entre tandas
/** Frecuencia de vaivén con ciclos enteros en el bucle: el vaivén también casa en la costura. */
const looped = (f) => Math.round(f * LOOP_SECONDS) / LOOP_SECONDS;

/** Bucle listo para sonar en `ctx`. */
export async function renderArcadeMusic(ctx) {
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  let rate = MUSIC_RATE;
  let off;
  try {
    off = new Offline(1, Math.ceil(loopFrames(rate) + TAIL_SECONDS * rate), rate);
  } catch {
    rate = 44100; // navegadores antiguos que no admiten frecuencias bajas
    off = new Offline(1, Math.ceil(loopFrames(rate) + TAIL_SECONDS * rate), rate);
  }
  await schedule(off, buildScore());
  const rendered = await new Promise((ok, fail) => {
    off.oncomplete = (e) => ok(e.renderedBuffer); // Safari antiguo no devuelve promesa
    off.startRendering()?.then(ok, fail);
  });
  const data = rendered.getChannelData(0);
  const frames = loopFrames(rate);
  foldTail(data, frames);
  await level(data, frames);
  const out = ctx.createBuffer(1, frames, rate);
  out.copyToChannel(data.subarray(0, frames), 0);
  return out;
}

/** Suma al principio lo que suena después del final del bucle. */
export function foldTail(data, frames) {
  for (let i = frames; i < data.length; i++) data[i - frames] += data[i];
}

/** Deja el bucle a un volumen fijo sin saturar, por tandas para no parar el hilo. */
async function level(data, frames) {
  const slice = 1 << 19;
  let sum = 0;
  let peak = 1e-6;
  for (let a = 0; a < frames; a += slice) {
    for (let i = a; i < Math.min(frames, a + slice); i++) {
      sum += data[i] * data[i];
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
    await rest();
  }
  const g = Math.min(TARGET_RMS / Math.sqrt(sum / frames || 1), PEAK / peak);
  for (let a = 0; a < frames; a += slice) {
    for (let i = a; i < Math.min(frames, a + slice); i++) data[i] *= g;
    await rest();
  }
}

async function schedule(ctx, score) {
  const gain = (v, to) => {
    const g = ctx.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  };
  const filter = (type, f, q, to) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(to);
    return n;
  };
  const osc = (type, to, detune = 0) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.connect(to);
    o.start(0);
    return o;
  };
  const master = gain(1, ctx.destination);

  // eco a corchea con puntillo, oscurecido en cada vuelta
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 3 * STEP_SECONDS;
  const back = filter('lowpass', 2400, 0.5, echo);
  echo.connect(gain(0.32, back));
  echo.connect(gain(0.5, master));

  // bombeo: el bombo agacha el colchón y el bajo
  const pump = gain(1, master);
  pump.gain.setValueAtTime(1, 0);
  score.drums.forEach((name, bar) => {
    for (const [step] of DRUMS[name].kick ?? []) {
      if (step % 4) continue;
      const t = (bar * STEPS_PER_BAR + step) * STEP_SECONDS;
      pump.gain.setValueAtTime(1, t);
      pump.gain.linearRampToValueAtTime(0.5, t + 0.012);
      pump.gain.linearRampToValueAtTime(1, t + 0.32);
    }
  });

  /** Envolvente de una nota: ataque, caída a `sustain` y cierre a cero antes de la siguiente. */
  const shape = (param, { step, len, vel }, { attack, decay, sustain, release }) => {
    const t = step * STEP_SECONDS;
    const end = t + len * STEP_SECONDS;
    const hold = Math.max(t + attack, end - release);
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(vel, t + attack);
    if (t + attack + decay < hold) {
      param.linearRampToValueAtTime(vel * sustain, t + attack + decay);
      param.setValueAtTime(vel * sustain, hold);
    }
    param.linearRampToValueAtTime(0, end);
    return t;
  };

  // bajo: sierra y cuadrada con filtro que se cierra en cada nota
  const bassEnv = gain(0, gain(0.34, pump));
  const bassLp = filter('lowpass', 400, 3, bassEnv);
  const bassOscs = [osc('sawtooth', bassLp), osc('square', gain(0.5, bassLp), -6)];
  for (const n of score.bass) {
    const t = shape(bassEnv.gain, n, { attack: 0.006, decay: 0.12, sustain: 0.6, release: 0.02 });
    for (const o of bassOscs) o.frequency.setValueAtTime(hz(n.midi), t);
    bassLp.frequency.setValueAtTime(1100 * n.vel, t);
    bassLp.frequency.linearRampToValueAtTime(320, t + 0.16);
  }
  await rest();

  // colchón: cuatro voces de dos sierras desafinadas, con el filtro que respira
  const padLp = filter('lowpass', 850, 0.6, gain(0.075, pump));
  osc('sine', gain(320, padLp.frequency)).frequency.value = looped(0.055);
  for (let v = 0; v < 4; v++) {
    const env = gain(0, padLp);
    const pair = [osc('sawtooth', env, -7 - v), osc('sawtooth', env, 7 + v)];
    for (const n of score.pad) {
      const t = shape(env.gain, n, { attack: 0.18, decay: 0.3, sustain: 0.8, release: 0.12 });
      for (const o of pair) o.frequency.setValueAtTime(hz(n.voices[v]), t);
    }
    await rest();
  }

  // arpegio: cuadrada corta con eco
  const arpOut = gain(0.14, master);
  arpOut.connect(gain(0.45, back));
  const arpEnv = gain(0, filter('lowpass', 2300, 1.2, arpOut));
  const arpOsc = osc('square', arpEnv);
  for (const [i, n] of score.arp.entries()) {
    arpOsc.frequency.setValueAtTime(hz(n.midi), shape(arpEnv.gain, n, { attack: 0.004, decay: 0.07, sustain: 0.25, release: 0.02 }));
    if (i % 200 === 199) await rest();
  }

  // melodía: dos sierras suaves con un vibrato ligero y eco
  const leadOut = gain(0.18, master);
  leadOut.connect(gain(0.4, back));
  const leadEnv = gain(0, filter('lowpass', 1900, 0.8, leadOut));
  const leads = [osc('sawtooth', leadEnv, -5), osc('triangle', leadEnv, 5)];
  const vibrato = gain(7, null);
  osc('sine', vibrato).frequency.value = looped(5.2);
  for (const o of leads) vibrato.connect(o.detune);
  for (const n of score.lead) {
    const t = shape(leadEnv.gain, n, { attack: 0.02, decay: 0.25, sustain: 0.7, release: 0.06 });
    for (const o of leads) o.frequency.setValueAtTime(hz(n.midi), t);
  }
  await rest();

  // batería: un búfer por patrón, una fuente por compás; la cola de cada compás se solapa con el siguiente
  const kit = drumKit(ctx.sampleRate);
  const bars = {};
  const drumOut = gain(0.8, master);
  for (const [bar, name] of score.drums.entries()) {
    if (name === 'none') continue;
    if (!bars[name]) {
      const data = drumBar(DRUMS[name], kit, ctx.sampleRate);
      bars[name] = ctx.createBuffer(1, data.length, ctx.sampleRate);
      bars[name].copyToChannel(data, 0);
      await rest();
    }
    const src = ctx.createBufferSource();
    src.buffer = bars[name];
    src.connect(drumOut);
    src.start(bar * STEPS_PER_BAR * STEP_SECONDS);
  }
}

/** Golpes de batería sintetizados (bombo, caja con puerta, platos y timbal). */
function drumKit(rate) {
  let s = 12345;
  const white = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x3fffffff - 1; };
  const hit = (dur, fn) => Float32Array.from({ length: Math.round(dur * rate) }, (_x, i) => fn(i / rate) * Math.min(1, (dur - i / rate) / 0.01));
  const drop = (from, to, glide) => { // tono que cae, por fase acumulada
    let ph = 0;
    return (t) => Math.sin(ph += (2 * Math.PI * (to + (from - to) * Math.exp(-t / glide))) / rate);
  };
  const bright = () => { let last = 0; return () => { const w = white(); const v = (w - last) / 2; last = w; return v; }; };
  const kick = drop(170, 48, 0.035);
  const body = drop(240, 180, 0.03);
  const tom = drop(210, 95, 0.09);
  const [snare, hat, open] = [bright(), bright(), bright()];
  let lp = 0;
  return {
    kick: hit(0.32, (t) => kick(t) * Math.exp(-t / 0.11) * 0.95 + white() * Math.exp(-t / 0.003) * 0.15),
    snare: hit(0.3, (t) => {
      lp += 0.5 * (white() - lp);
      const gate = t < 0.17 ? 0.5 + 0.5 * Math.exp(-t / 0.04) : Math.exp(-(t - 0.17) / 0.018) * 0.5;
      return body(t) * Math.exp(-t / 0.05) * 0.45 + (lp * 0.45 + snare() * 0.25) * gate;
    }),
    hat: hit(0.06, (t) => hat() * Math.exp(-t / 0.014) * 0.34),
    open: hit(0.2, (t) => open() * Math.exp(-t / 0.06) * 0.3),
    tom: hit(0.35, (t) => tom(t) * Math.exp(-t / 0.12) * 0.7),
  };
}

function drumBar(pattern, kit, rate) {
  const step = (60 * rate) / BPM / 4;
  const data = new Float32Array(Math.ceil(step * STEPS_PER_BAR + 0.35 * rate));
  for (const [name, hits] of Object.entries(pattern)) {
    for (const [at, vel] of hits) {
      const from = Math.round(at * step);
      kit[name].forEach((v, i) => { data[from + i] += v * vel; });
    }
  }
  return data;
}
