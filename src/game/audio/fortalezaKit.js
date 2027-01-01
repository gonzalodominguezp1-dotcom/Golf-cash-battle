// Piezas de síntesis de La Fortaleza de los Espectros, para sus efectos y su ambiente: JavaScript puro, sin WebAudio ni
// archivos. Todo lleva semilla fija: el mismo sonido sale igual cada vez.
export const TAU = Math.PI * 2;

/** Suma de armónicos sin(ph), sin(2ph)… por recurrencia: un seno y un coseno por muestra, sean los que sean. */
export function stack(ph, amps) {
  const s1 = Math.sin(ph), k = 2 * Math.cos(ph);
  let a = 0, b = s1, y = 0;
  for (let h = 0; h < amps.length; h++) {
    y += amps[h] * b;
    const next = k * b - a;
    a = b;
    b = next;
  }
  return y;
}

/** Lienzo de `sec` segundos con las herramientas para escribir encima; `end(peak)` lo nivela y cierra sin clic. */
export function canvas(sec, rate, seed = 1) {
  const n = Math.round(sec * rate), d = new Float32Array(n);
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  /** Suma fn(t) desde `at` durante `dur` s. */
  const add = (at, dur, fn) => {
    const from = Math.round(at * rate), m = Math.min(Math.round(dur * rate), n - from);
    for (let i = 0; i < m; i++) d[from + i] += fn(i / rate);
  };
  return {
    d, rnd, add,
    /** Cuerpo que resuena: parciales [Hz, caída s, amplitud]. */
    ring(at, partials, gain = 1) {
      for (const [f, decay, a] of partials) {
        if (f > rate * 0.45) continue;
        const w = TAU * f;
        add(at, decay * 7, (t) => a * gain * Math.sin(w * t) * Math.exp(-t / decay) * Math.min(1, t / 0.0015));
      }
    },
    /** Tono que se desliza: freq(t) en Hz, env(t); `harm` son las amplitudes de los armónicos. */
    glide(at, dur, freq, env, harm = [1]) {
      let ph = 0;
      add(at, dur, (t) => {
        ph += (TAU * freq(t)) / rate;
        return stack(ph, harm) * env(t);
      });
    },
    /** Ruido por un filtro de dos polos cuyo centro se mueve: freq(t), env(t). mode 'band' o 'low'. */
    hiss(at, dur, freq, env, { q = 1, mode = 'band' } = {}) {
      let lo = 0, band = 0, f0 = NaN, k = 0;
      const damp = 1 / q;
      add(at, dur, (t) => {
        const f = freq(t);
        if (f !== f0) (f0 = f), (k = 2 * Math.sin((Math.PI * Math.min(f, rate / 7)) / rate));
        lo += k * band;
        band += k * (rnd() * 2 - 1 - lo - damp * band);
        return (mode === 'low' ? lo : band * damp) * env(t);
      });
    },
    end(peak) {
      let max = 1e-9, mean = 0;
      for (const v of d) mean += v / n;
      const a = Math.round(0.003 * rate), z = Math.round(0.03 * rate);
      for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(d[i] = (d[i] - mean) * Math.min(1, i / a, (n - 1 - i) / z)));
      for (let i = 0; i < n; i++) d[i] *= peak / max;
      return d;
    },
  };
}

/** Campana de subida y bajada: sube en `rise` s y llega a cero en `dur`. */
export const swell = (rise, dur, curve = 1.6) => (t) => (t < rise ? Math.sin((Math.PI / 2) * (t / rise)) ** 2 : Math.max(0, 1 - (t - rise) / (dur - rise)) ** curve);
