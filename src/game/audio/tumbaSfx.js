// Efectos propios de La Tumba del Faraón (conjunto 'tumba'): piedra, arena, aire y oro. Síntesis propia.
// `fall`, `portal` y `cup` sustituyen a los globales (foso, cobra y hoyo); `bloque` y `traga` los pide GolfGame.js a
// través de tumbaObstaculos.js.
import { SFX_RATE } from './arcadeSfx.js';
import { TAU, canvas, swell } from './fortalezaKit.js';

export const GOLPE_S = 0.85; // en `bloque`, segundos de arrastre antes del golpe
const lienzo = (sec, seed) => canvas(sec, SFX_RATE, seed);

export const TUMBA_SFX = {
  // el bloque roza la losa y da contra el tope; al final caen migas
  bloque() {
    const c = lienzo(1.6, 51), roce = (t) => Math.min(1, t / 0.2) * (t > GOLPE_S - 0.04 ? Math.max(0, (GOLPE_S - t) / 0.04) : 1);
    let grano = 1;
    c.hiss(0, GOLPE_S, (t) => 330 + 60 * Math.sin(TAU * 3 * t), (t) => { if (c.rnd() < 0.004) grano = 0.35 + 0.65 * c.rnd(); return 1.5 * grano * roce(t); }, { q: 1.1 });
    c.hiss(0, GOLPE_S, () => 1250, (t) => 0.5 * grano * roce(t), { q: 0.9 });
    c.glide(GOLPE_S, 0.6, (t) => 72 + 70 * Math.exp(-t / 0.03), (t) => 1.5 * Math.exp(-t / 0.11) * Math.min(1, t / 0.003), [1, 0.5, 0.3, 0.2]);
    c.ring(GOLPE_S, [[312, 0.045, 0.7], [547, 0.03, 0.45], [905, 0.016, 0.25]]);
    c.hiss(GOLPE_S, 0.2, () => 700, (t) => 1.2 * Math.exp(-t / 0.03), { q: 0.8 });
    for (let i = 0; i < 7; i++) c.ring(GOLPE_S + 0.12 + 0.5 * c.rnd(), [[1500 + 1400 * c.rnd(), 0.006, 0.1]]);
    return c.end(0.72);
  },
  // la arena movediza: se escurre hacia abajo y se traga la bola con dos «glup»
  traga() {
    const c = lienzo(1.5, 52);
    c.hiss(0, 1.1, (t) => 1100 * Math.exp(-t * 1.8) + 240, (t) => 0.9 * swell(0.18, 1.1, 1.2)(t), { q: 1.6 });
    [[0.5, 1], [0.86, 0.75]].forEach(([at, v]) => {
      c.glide(at, 0.3, (t) => 130 + 310 * Math.exp(-((t - 0.11) ** 2) / 0.003), (t) => 1.2 * v * swell(0.06, 0.3, 1.5)(t), [1, 0.35, 0.12]);
    });
    c.hiss(1.1, 0.38, () => 420, swell(0.1, 0.38), { q: 1.5 });
    return c.end(0.6);
  },
  // el foso: el aire grita mientras la bola se pierde y el eco vuelve de lejos. Sin golpe
  fall() {
    const c = lienzo(2.9, 53);
    const grito = (at, v, k) => {
      const env = swell(0.16 * k, 1.05 * k, 1.8);
      c.hiss(at, 1.05 * k, (t) => (1500 * Math.exp((-t * 1.7) / k) + 260) / k, (t) => v * env(t), { q: 5 });
      c.glide(at, 1.05 * k, (t) => (720 * Math.exp((-t * 1.5) / k) + 130) * (1 + 0.012 * Math.sin(TAU * 6 * t)) / k, (t) => 0.3 * v * env(t), [1, 0.3]);
    };
    grito(0, 1.6, 1);
    [[0.75, 0.42, 1.12], [1.3, 0.2, 1.25], [1.7, 0.1, 1.1]].forEach(([at, v, k]) => grito(at, 1.6 * v, k));
    return c.end(0.55);
  },
  // la cobra: siseo en dos soplos y la bola rodando por el cuello de piedra hueca
  portal() {
    const c = lienzo(1.5, 54);
    c.hiss(0, 0.2, () => 5600, (t) => 1.6 * swell(0.03, 0.2)(t), { q: 3.5 });
    c.hiss(0.24, 0.72, (t) => 6200 - 900 * t, (t) => 1.3 * swell(0.07, 0.72, 1.3)(t) * 1.5 * (0.8 + 0.2 * Math.sin(TAU * 31 * t)), { q: 3.5 });
    [[0.5, 0.8], [0.68, 0.65], [0.83, 0.55], [0.96, 0.42], [1.07, 0.3], [1.16, 0.2]].forEach(([at, v], i) => {
      c.ring(at, [[236 + 9 * i, 0.05, v], [604 + 20 * i, 0.035, 0.55 * v], [1130, 0.012, 0.2 * v]]);
    });
    return c.end(0.55);
  },
  // el hoyo: campanas de oro que suben y un velo de luz que se abre
  cup() {
    const c = lienzo(3, 55);
    c.ring(0, [[610, 0.05, 0.35], [1340, 0.03, 0.16]]); // la bola en la copa
    [[0.1, 587.33], [0.22, 739.99], [0.34, 880], [0.46, 1174.66], [0.62, 1479.98]].forEach(([at, f], i) => {
      c.ring(at, [[f, 0.42, 0.42], [f * 2.003, 0.28, 0.16], [f * 2.76, 0.16, 0.12], [f * 5.4, 0.05, 0.05]], 1 - 0.08 * i);
    });
    const luz = swell(0.9, 2.3, 1.7);
    for (const [f, a] of [[293.66, 0.1], [440, 0.09], [587.9, 0.08], [1761, 0.03], [2349, 0.022]]) c.glide(0.45, 2.3, () => f, (t) => a * luz(t));
    for (let i = 0; i < 10; i++) c.ring(0.7 + 0.12 * i, [[[2349.3, 2959.96, 3520][i % 3], 0.07, 0.07]]);
    return c.end(0.7);
  },
};
