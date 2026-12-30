// Voces y sonidos del ambiente de La Plaza de Las Ventas: gente, palmas, vencejos y palomas. Síntesis propia, con semilla fija.
import { TAU, canvas, stack, swell } from './fortalezaKit.js';

export const AMBIENT_RATE = 22050;

/** Vocales: [Hz, ancho, fuerza] de sus formantes. */
export const VOCAL = {
  o: [[470, 130, 1], [860, 170, 0.5], [2500, 300, 0.06]],
  l: [[360, 120, 0.7], [1300, 220, 0.12], [2500, 300, 0.03]],
  e: [[500, 140, 1], [1850, 260, 0.5], [2550, 320, 0.3]],
  a: [[760, 170, 1], [1300, 220, 0.6], [2550, 320, 0.2]],
};
/** La misma curva calculada cada 0,7 ms y unida con rectas: para envolventes y tonos caros, que se piden por muestra. */
export function lento(fn, paso = 0.0007) {
  let t0 = 1, t1 = 0, a = 0, b = 0;
  return (t) => {
    if (t >= t1 || t < t0) { t0 = t; t1 = t + paso; a = fn(t0); b = fn(t1); }
    return a + ((b - a) * (t - t0)) / paso;
  };
}
const mezcla = (a, b, k) => a.map((f, i) => f.map((v, j) => v + (b[i][j] - v) * k));

/**
 * Una persona que canta o grita sobre el lienzo `c`: tono(t) en Hz, env(t) y sílabas [[segundo, vocal], …] entre las que la
 * boca se mueve poco a poco. Los armónicos se recalculan cada 256 muestras.
 */
export function voz(c, rate, at, dur, { tono, env, silabas, paso = 0.07 }) {
  const hz0 = lento(tono), vol = lento(env);
  let ph = c.rnd() * TAU, i = 0, amps = [0];
  c.add(at, dur, (t) => {
    const f = hz0(t);
    if (i++ % 256 === 0) {
      let boca = VOCAL[silabas[0][1]];
      for (const [s, v] of silabas.slice(1)) if (t > s) boca = mezcla(boca, VOCAL[v], Math.min(1, (t - s) / paso));
      amps = Array.from({ length: Math.min(16, Math.floor(3300 / f)) }, (_, k) => {
        const hz = f * (k + 1);
        return (0.03 + boca.reduce((s, [fc, bw, g]) => s + g * Math.exp(-(((hz - fc) / bw) ** 2)), 0)) / (k + 1) ** 0.35;
      });
    }
    ph += (TAU * f) / rate;
    return stack(ph, amps) * vol(t);
  });
}
/** Palmada: chasquido de banda ancha con el hueco de la mano. */
export function palma(c, at, gain) {
  const f = 900 + c.rnd() * 900;
  c.hiss(at, 0.035, () => f, (t) => gain * Math.min(1, t / 0.0008) * Math.exp(-t / 0.007), { q: 1.1 });
}

/** Conversación de muchos: cada corrillo es un formante que se mueve y va a golpes de sílaba, sobre un fondo de voces graves. */
function murmullo(seed) {
  const T = 8, c = canvas(T, AMBIENT_RATE, seed), sobre = swell(3, T - 0.05, 1.2);
  for (let k = 0; k < 9; k++) {
    const fc = 420 + c.rnd() * 900, r = 3.2 + c.rnd() * 2.2, a = c.rnd() * TAU, b = c.rnd() * TAU, g = 0.5 + c.rnd() * 0.5;
    c.hiss(0, T, lento((t) => fc * (1 + 0.28 * Math.sin(t * r * 1.7 + b)), 0.004), lento((t) => sobre(t) * g * (0.3 + 0.7 * Math.max(0, Math.sin(t * r * 2 + 2 * Math.sin(t * 0.9 + a)))), 0.004), { q: 3 });
  }
  for (let k = 0; k < 6; k++) {
    const f = 105 + c.rnd() * 130, r = 3.4 + c.rnd() * 2, a = c.rnd() * TAU, at = c.rnd() * 3, vocales = ['a', 'e', 'o', 'e'];
    voz(c, AMBIENT_RATE, at, 4.8, {
      tono: (t) => f * (1 + 0.09 * Math.sin(t * 2.3 + a) + 0.04 * Math.sin(t * 7 + a)),
      env: (t) => 0.1 * swell(1.4, 4.75)(t) * Math.max(0, Math.sin(t * r * 2 + a)) ** 1.3,
      silabas: Array.from({ length: 12 }, (_, i) => [i * 0.4, vocales[(i + k) % 4]]),
    });
  }
  return c.end(0.7);
}

export const AMBIENTE = {
  murmullo1: () => murmullo(31),
  murmullo2: () => murmullo(47),
  murmullo3: () => murmullo(59),
  /** Alguien da una voz desde el tendido: «¡eeeh!». */
  voz() {
    const c = canvas(1.3, AMBIENT_RATE, 71);
    voz(c, AMBIENT_RATE, 0, 1.2, { tono: (t) => 205 + 60 * Math.sin(Math.PI * Math.min(1, t / 0.9)), env: swell(0.09, 1.15, 1.3), silabas: [[0, 'e'], [0.5, 'a']] });
    c.hiss(0, 1.2, () => 1700, (t) => 0.12 * swell(0.1, 1.15)(t), { q: 2 });
    return c.end(0.55);
  },
  /** Unas palmas sueltas que se contagian y se apagan. */
  palmas() {
    const c = canvas(3.4, AMBIENT_RATE, 73);
    for (let m = 0; m < 7; m++) {
      const cada = 0.21 + c.rnd() * 0.08, desde = c.rnd() * 0.9, hasta = 2 + c.rnd() * 1.1;
      for (let t = desde; t < hasta; t += cada * (0.93 + c.rnd() * 0.14)) palma(c, t, (0.4 + c.rnd() * 0.6) * (1 - 0.6 * (t / 3.2)));
    }
    return c.end(0.6);
  },
  /** Vencejos: chillidos agudos y ásperos que pasan. */
  vencejos() {
    const c = canvas(1.9, AMBIENT_RATE, 79);
    for (const [at, dur, f, g] of [[0, 0.75, 5300, 0.6], [0.35, 0.8, 4700, 1], [0.95, 0.8, 5000, 0.5]]) {
      c.glide(at, dur, (t) => f * (1 - 0.13 * t) + 260 * Math.sin(TAU * 31 * t), (t) => g * swell(0.2, dur)(t) * (0.6 + 0.4 * Math.sin(TAU * 31 * t)), [1, 0.12]);
    }
    return c.end(0.5);
  },
  /** Una paloma levanta el vuelo: aletazos cada vez más seguidos. */
  aleteo() {
    const c = canvas(1.5, AMBIENT_RATE, 83);
    for (let k = 0, at = 0; at < 1.3; k++) {
      c.hiss(at, 0.09, (t) => 900 + 700 * Math.exp(-t / 0.02), (t) => (1 - at / 1.45) * Math.min(1, t / 0.006) * Math.exp(-t / 0.02), { q: 0.9 });
      at += 0.115 - 0.003 * Math.min(k, 8);
    }
    return c.end(0.5);
  },
};
