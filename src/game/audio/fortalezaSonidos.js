// Sonidos sueltos del ambiente de La Fortaleza de los Espectros: mar, viento, cadenas, agua y voces. Síntesis propia; se
// calculan en el Worker (fortalezaWorker.js) y los hace sonar fortalezaAmbiente.js.
import { canvas, swell } from './fortalezaKit.js';

export const AMBIENT_RATE = 22050;
const lienzo = (sec, seed) => canvas(sec, AMBIENT_RATE, seed);

/** Una ola: se levanta, rompe contra la roca (golpe grave) y la espuma resbala. */
function ola(seed, sec, rompe) {
  const c = lienzo(sec, seed), q = sec - rompe;
  c.hiss(0, rompe + 0.5, (t) => 130 + 260 * (t / rompe) ** 2, (t) => 1.1 * swell(rompe, rompe + 0.5)(t) ** 1.4, { q: 0.8, mode: 'low' });
  c.glide(rompe - 0.02, 0.9, (t) => 38 + 40 * Math.exp(-t / 0.09), (t) => 0.75 * Math.exp(-t / 0.22) * Math.min(1, t / 0.02), [1, 0.5, 0.25]);
  c.hiss(rompe - 0.1, q, (t) => 380 + 1300 * Math.exp(-t / 0.6), (t) => 1.25 * Math.min(1, t / 0.12) * Math.exp(-t / (q * 0.24)) * (0.85 + 0.15 * Math.sin(t * 17 + 3 * Math.sin(t * 5))), { q: 0.6 });
  c.hiss(rompe + 0.25, q - 0.3, () => 2100, (t) => 0.2 * swell(0.5, q - 0.35)(t) * (0.6 + 0.4 * Math.sin(t * 31 + 4 * Math.sin(t * 9))));
  return c.end(0.85);
}

export const AMBIENTE = {
  ola1: () => ola(31, 5.6, 1.7),
  ola2: () => ola(32, 6.4, 2.3),
  ola3: () => ola(33, 4.8, 1.2),
  // ráfaga: el viento sube, aúlla en las almenas y cae
  rafaga() {
    const c = lienzo(5.5, 34), e = swell(2.1, 5.4);
    c.hiss(0, 5.4, (t) => 260 + 330 * e(t) + 60 * Math.sin(t * 3.7), (t) => 1.4 * e(t), { q: 1.6 });
    c.hiss(0, 5.4, (t) => 620 + 420 * e(t) + 45 * Math.sin(t * 5.3), (t) => 0.55 * e(t) ** 2, { q: 9 });
    return c.end(0.7);
  },
  // rendija: el mismo viento hecho silbido por un hueco estrecho
  rendija() {
    const c = lienzo(3.8, 35), e = swell(1.5, 3.7);
    c.hiss(0, 3.7, (t) => 880 + 190 * e(t) + 24 * Math.sin(t * 6.1), (t) => e(t) * (0.8 + 0.2 * Math.sin(t * 11)), { q: 22 });
    c.hiss(0, 3.7, (t) => 1330 + 260 * e(t), (t) => 0.35 * e(t) ** 2, { q: 18 });
    return c.end(0.5);
  },
  // cadenas lejanas: un tirón y los eslabones que se asientan
  cadenas() {
    const c = lienzo(2.4, 36);
    for (let k = 0, at = 0; k < 17; k++, at += 0.05 + c.rnd() * 0.12 + k * 0.004) {
      const f = 640 + c.rnd() * 700, a = 0.5 * (1 - k / 21) * (0.5 + c.rnd() * 0.5);
      c.ring(at, [[f, 0.05, a], [f * 2.76, 0.03, a * 0.5], [f * 5.4, 0.014, a * 0.2]]);
    }
    c.ring(0, [[118, 0.16, 0.6], [203, 0.1, 0.4]]);
    return c.end(0.6);
  },
  gota() {
    const c = lienzo(0.4, 37);
    c.glide(0, 0.3, (t) => 940 + 2600 * t, (t) => Math.exp(-t / 0.035) * Math.min(1, t / 0.002), [1, 0.15]);
    c.glide(0.1, 0.2, (t) => 1400 + 3000 * t, (t) => 0.3 * Math.exp(-t / 0.022) * Math.min(1, t / 0.002));
    return c.end(0.6);
  },
  // el agua de la mazmorra lame la pasarela
  chapoteo() {
    const c = lienzo(1.9, 38);
    c.hiss(0, 1.8, (t) => 340 + 260 * Math.sin(1.4 * t) ** 2, swell(0.6, 1.8), { q: 1.3 });
    for (let k = 0; k < 6; k++) c.glide(0.3 + c.rnd() * 1.1, 0.12, (t) => 310 + 45 * k + 1500 * t, (t) => 0.3 * Math.exp(-t / 0.035) * Math.min(1, t / 0.004));
    return c.end(0.6);
  },
  // las voces de los presos: tres notas graves sin palabra (do, sol y un re bemol que no encaja) por formantes de «u»
  coro() {
    const c = lienzo(6.5, 39), e = swell(2.6, 6.4, 1.8);
    for (const [f, a, w] of [[130.8, 1, 0.31], [131.9, 0.8, 0.23], [196, 0.55, 0.37], [138.6, 0.4, 0.17]]) {
      const harm = Array.from({ length: 8 }, (_, h) => { const hz = f * (h + 1); return (Math.exp(-(((hz - 340) / 130) ** 2)) + 0.4 * Math.exp(-(((hz - 760) / 160) ** 2)) + 0.05) / (1 + h * 0.15); });
      c.glide(0, 6.4, (t) => f * (1 - 0.02 * (t / 6.4) ** 2 + 0.005 * Math.sin(t * 27 * w + a)), (t) => a * e(t) * (0.85 + 0.15 * Math.sin(t * 2.3 + w * 20)), harm);
    }
    return c.end(0.6);
  },
};
