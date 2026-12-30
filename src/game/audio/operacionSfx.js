// Efectos propios de La Gran Operación (conjunto 'operacion'): el monitor del quirófano, goma y carne. Síntesis propia.
// `wall`, `fall`, `bumper` y `cup` sustituyen a los globales; `aterriza` y `esfinter` los pide GolfGame.js.
import { SFX_RATE } from './arcadeSfx.js';
import { TAU, canvas, stack, swell } from './fortalezaKit.js';

export const PITIDO_HZ = 990; // el del muro y el de la caída: el mismo aparato
export const PITIDO_S = 0.11;
export const LINEA_S = 2.2; // pitido largo, sin contar su fundido
const lienzo = (sec, seed) => canvas(sec, SFX_RATE, seed);
/** Pitido de monitor: tono fijo con un poco de octava, subida y bajada redondas. `rise` y `fade` van dentro de `dur`. */
const pitido = (c, at, dur, f, a = 1, rise = 0.007, fade = 0.03) => c.add(at, dur, (t) => {
  const k = Math.max(0, Math.min(1, t / rise, (dur - t) / fade));
  return a * stack(TAU * f * t, [1, 0.12]) * Math.sin((Math.PI / 2) * k) ** 2;
});
/** Latido: «pum-pum», con cuerpo por encima de 300 Hz para que se note en un móvil. */
const latido = (c, at, a) => [[0, 1], [0.17, 0.7]].forEach(([d, v]) => {
  c.glide(at + d, 0.2, (t) => 62 + 60 * Math.exp(-t / 0.025), (t) => a * v * Math.exp(-t / 0.05) * Math.min(1, t / 0.004), [1, 0.5, 0.3, 0.2]);
  c.ring(at + d, [[340, 0.025, 0.3 * a * v]]);
});

export const OPERACION_SFX = {
  // la bola toca el muro: «pi»
  wall() {
    const c = lienzo(PITIDO_S, 31);
    pitido(c, 0, PITIDO_S, PITIDO_HZ);
    return c.end(0.55);
  },
  // cae a un foso: «piiiiiii», plano, y se apaga
  fall() {
    const c = lienzo(LINEA_S + 0.2, 32);
    pitido(c, 0, LINEA_S + 0.2, PITIDO_HZ, 1, 0.01, 0.2);
    return c.end(0.42);
  },
  // glóbulo rojo: se aplasta (chof) y devuelve la bola (boing)
  bumper() {
    const c = lienzo(0.55, 33);
    c.hiss(0, 0.14, (t) => 420 + 5200 * t, swell(0.02, 0.14), { q: 1.6 });
    c.glide(0.02, 0.5, (t) => 165 + 190 * (1 - Math.exp(-t / 0.05)) + 38 * Math.sin(TAU * 11 * t) * Math.exp(-t / 0.13), (t) => Math.exp(-t / 0.12) * Math.min(1, t / 0.012), [0.9, 0.3, 0.12]);
    return c.end(0.62);
  },
  // en el corazón: dos latidos contentos y el monitor lo celebra
  cup() {
    const c = lienzo(1.9, 34);
    latido(c, 0, 1);
    latido(c, 0.5, 1);
    [[0.95, 990], [1.05, 1320], [1.15, 1568]].forEach(([at, f]) => pitido(c, at, 0.09, f, 0.4));
    pitido(c, 1.25, 0.5, 1980, 0.4, 0.007, 0.42);
    return c.end(0.7);
  },
  // el asterisco se cierra: goma mojada que se aprieta
  esfinter() {
    const c = lienzo(0.5, 35), aprieta = swell(0.07, 0.42, 1.3);
    c.glide(0, 0.42, (t) => 205 - 210 * t + 22 * Math.sin(TAU * 27 * t), (t) => aprieta(t) * (0.6 + 0.4 * Math.sin(TAU * (34 - 38 * t) * t)), [0.8, 0.5, 0.35, 0.2, 0.1]);
    c.hiss(0, 0.42, (t) => 1150 - 1500 * t, (t) => 0.8 * aprieta(t), { q: 2.2 });
    c.glide(0.37, 0.09, (t) => 330 + 2600 * t, (t) => 0.5 * Math.exp(-t / 0.02) * Math.min(1, t / 0.003)); // «plop»
    return c.end(0.5);
  },
  // aterriza tras un salto: blando, sobre tejido
  aterriza() {
    const c = lienzo(0.32, 36);
    c.glide(0, 0.3, (t) => 82 + 80 * Math.exp(-t / 0.03), (t) => Math.exp(-t / 0.06) * Math.min(1, t / 0.005), [1, 0.45, 0.25, 0.14]);
    c.hiss(0, 0.12, () => 520, (t) => 0.9 * Math.exp(-t / 0.025), { q: 0.8 });
    return c.end(0.55);
  },
};
