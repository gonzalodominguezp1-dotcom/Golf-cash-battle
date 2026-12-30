// Ambiente de La Gran Operación: quirófano en calma. El latido del monitor (grave y muy bajo, para no confundirlo con el
// «pi» del muro), el respirador y la ventilación. Nada suena sin parar (ver synthAmbient en audio.js): el aire son
// oleadas largas que suben, bajan y dejan hueco.
import { canvas, swell } from './fortalezaKit.js';

export const AMBIENT_RATE = 11025; // todo es grave: con la mitad de muestras, la mitad de cálculo
export const LATIDO_HZ = 330; // octava y media por debajo del pitido del muro
const lienzo = (sec, seed) => canvas(sec, AMBIENT_RATE, seed);
export const AMBIENTE = {
  latido() {
    const c = lienzo(0.16, 41);
    c.glide(0, 0.15, () => LATIDO_HZ, swell(0.02, 0.15), [1, 0.06]);
    return c.end(0.45);
  },
  aire() {
    const c = lienzo(7, 42), ola = swell(3, 7, 1.4);
    c.glide(0, 7, () => 98, (t) => 0.5 * ola(t), [1, 0.6, 0.35, 0.2]);
    c.hiss(0, 7, (t) => 330 + 40 * Math.sin(t), (t) => 0.9 * ola(t), { q: 0.9 });
    return c.end(0.45);
  },
  // toma aire, válvula y lo suelta
  respirador() {
    const c = lienzo(3.4, 43);
    c.hiss(0, 1.3, (t) => 620 + 420 * t, swell(0.8, 1.3), { q: 1.3 });
    c.ring(1.42, [[410, 0.012, 0.35], [930, 0.007, 0.16]]);
    c.hiss(1.5, 1.8, (t) => 820 - 260 * t, (t) => 0.8 * swell(0.2, 1.8, 2)(t), { q: 1.1 });
    return c.end(0.45);
  },
};

// [sonido, primera vez (s), espera mínima, espera extra, volumen]
const TURNOS = [['latido', 1.5, 1.2, 0, 0.4], ['aire', 0.5, 9, 3, 0.8], ['respirador', 7, 15, 12, 0.8]];

/** Lo monta sobre `out`. `timers` es la lista que audio.js cancela al parar. Devuelve { stop }. */
export function createOperacionAmbient(ctx, out, timers) {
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
