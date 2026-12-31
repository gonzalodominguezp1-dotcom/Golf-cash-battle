// Ambiente de La Tumba del Faraón: aire grave que cruza las salas, antorchas que crepitan lejos y arena que se escurre.
// Nada suena sin parar (ver synthAmbient en audio.js): son sonidos sueltos que suben, bajan y dejan hueco.
import { canvas, swell } from './fortalezaKit.js';

export const AMBIENT_RATE = 22050;
const lienzo = (sec, seed) => canvas(sec, AMBIENT_RATE, seed);
export const AMBIENTE = {
  aire() {
    const c = lienzo(8, 61), ola = swell(3.6, 8, 1.4);
    c.glide(0, 8, (t) => 73.4 + 0.8 * Math.sin(0.9 * t), (t) => 0.35 * ola(t), [1, 0.6, 0.3, 0.15]);
    c.hiss(0, 8, (t) => 210 + 60 * Math.sin(0.8 * t), (t) => 1.1 * ola(t), { q: 1.6 });
    return c.end(0.45);
  },
  antorcha() {
    const c = lienzo(3.2, 62);
    c.hiss(0, 3.2, (t) => 480 + 90 * Math.sin(5 * t), (t) => 0.35 * swell(1.1, 3.2)(t), { q: 0.8 });
    for (let i = 0; i < 26; i++) {
      const at = 0.2 + 2.7 * c.rnd(), f = 900 + 1900 * c.rnd(), v = 0.25 + 0.6 * c.rnd() ** 2;
      c.hiss(at, 0.03, () => f, (t) => v * Math.exp(-t / 0.004) * Math.min(1, t / 0.0008), { q: 1.5 });
    }
    return c.end(0.4);
  },
  arena() {
    const c = lienzo(2.6, 63);
    c.hiss(0, 2.6, () => 3000, (t) => 0.3 * swell(0.5, 2.6)(t), { q: 0.8 });
    for (let i = 0; i < 90; i++) {
      const u = c.rnd();
      c.ring(2.4 * u ** 1.3, [[2600 + 3800 * c.rnd(), 0.003, 0.35 * (1 - 0.7 * u) * (0.3 + 0.7 * c.rnd())]]);
    }
    return c.end(0.35);
  },
};

// [sonido, primera vez (s), espera mínima, espera extra, volumen]
const TURNOS = [['aire', 0.5, 10, 4, 0.9], ['antorcha', 3, 6, 6, 0.6], ['arena', 9, 13, 12, 0.5]];

/** Lo monta sobre `out`. `timers` es la lista que audio.js cancela al parar. Devuelve { stop }. */
export function createTumbaAmbient(ctx, out, timers) {
  const cache = {}, bus = ctx.createGain();
  bus.connect(out);
  const buffer = (name) => {
    if (!cache[name]) {
      const d = AMBIENTE[name]();
      cache[name] = ctx.createBuffer(1, d.length, AMBIENT_RATE);
      cache[name].copyToChannel(d, 0);
    }
    return cache[name];
  };
  for (const [name, first, min, extra, vol] of TURNOS) {
    const loop = () => {
      if (ctx.state === 'running') { // con el contexto parado se amontonarían todos al volver
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = buffer(name);
        g.gain.value = vol;
        s.connect(g).connect(bus);
        s.start();
      }
      timers.push(setTimeout(loop, (min + Math.random() * extra) * 1000));
    };
    timers.push(setTimeout(loop, first * 1000));
  }
  return { stop: () => bus.disconnect() };
}
