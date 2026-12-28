// Efectos propios de El Barco del Kraken (conjunto 'barco'): síntesis propia, sin archivos. Misma forma que arcadeSfx.js.
import { SFX_RATE } from './arcadeSfx.js';

const TAU = Math.PI * 2;

/**
 * Un tentáculo contra la cubierta: golpe grave, las tablas que ceden una tras otra de la borda al centro (la onda del
 * brazo dura 0,2 s), astillas y el agua que cae detrás.
 */
function tentaculo() {
  const n = Math.round(1.7 * SFX_RATE), d = new Float32Array(n);
  let s = 90210;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const hit = (at, dur, fn) => { const from = Math.round(at * SFX_RATE), m = Math.min(Math.round(dur * SFX_RATE), n - from); for (let i = 0; i < m; i++) d[from + i] += fn(i / SFX_RATE); };
  // cuerpo: caída de tono; el segundo armónico se oye en el altavoz de un móvil
  let ph = 0;
  hit(0, 1.6, (t) => { ph += (TAU * (41 + 82 * Math.exp(-t / 0.05))) / SFX_RATE; return (Math.sin(ph) * 0.9 + Math.sin(ph * 2) * 0.36 * Math.exp(-t / 0.12) + Math.sin(ph * 3.02) * 0.16 * Math.exp(-t / 0.07)) * Math.exp(-t / 0.2) * Math.min(1, t / 0.002); });
  // carne mojada: ruido corto y sordo
  let lp = 0;
  hit(0, 0.3, (t) => { lp += 0.09 * (rnd() * 2 - 1 - lp); return lp * 2.6 * Math.exp(-t / 0.055); });
  // tablas
  for (const [at, f, a] of [[0, 148, 0.5], [0.045, 176, 0.38], [0.09, 163, 0.34], [0.14, 205, 0.3], [0.2, 236, 0.2]]) {
    let w = 0;
    hit(at, 0.4, (t) => {
      w += 0.3 * (rnd() * 2 - 1 - w);
      return a * (Math.sin(TAU * f * t) * Math.exp(-t / 0.07) + 0.6 * Math.sin(TAU * f * 2.71 * t) * Math.exp(-t / 0.04) + 0.35 * Math.sin(TAU * f * 5.1 * t) * Math.exp(-t / 0.018) + w * 0.8 * Math.exp(-t / 0.012)) * Math.min(1, t / 0.001);
    });
  }
  // astillas
  for (let k = 0; k < 14; k++) {
    const at = 0.05 + rnd() * 0.4, f = 900 + rnd() * 1900, a = 0.05 + rnd() * 0.07;
    hit(at, 0.06, (t) => a * Math.sin(TAU * f * t) * Math.exp(-t / 0.009));
  }
  // agua: ruido que se abre y cae, con gotas
  let lo = 0, hi = 0;
  hit(0.06, 1.55, (t) => {
    const x = rnd() * 2 - 1, c = 0.12 + 0.3 * Math.exp(-t / 0.35);
    lo += c * (x - lo);
    hi += 0.03 * (lo - hi);
    return (lo - hi) * 0.95 * Math.min(1, t / 0.09) * Math.exp(-t / 0.42) * (0.8 + 0.2 * Math.sin(t * 61 + Math.sin(t * 23) * 3)) * Math.min(1, (1.55 - t) / 0.1);
  });
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) d[i] *= 0.92 / peak;
  return d;
}

export const BARCO_SFX = { tentaculo };
