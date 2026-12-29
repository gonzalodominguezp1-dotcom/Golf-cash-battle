// Efectos propios de La Fortaleza de los Espectros (conjunto 'fortaleza'): hierro, piedra, agua y frío. Síntesis propia.
// `wall`, `bumper` y `portal` sustituyen a los globales; los demás los piden fortalezaObstaculos.js y GolfGame.js.
import { SFX_RATE } from './arcadeSfx.js';
import { canvas, swell } from './fortalezaKit.js';

const lienzo = (sec, seed) => canvas(sec, SFX_RATE, seed);
/** Barra de hierro: parciales de barra libre (1 : 2,76 : 5,40 : 8,93), los agudos se apagan antes. */
const hierroDe = (f, decay, a = 1) => [[f, decay, a], [f * 2.76, decay * 0.6, a * 0.55], [f * 5.4, decay * 0.32, a * 0.3], [f * 8.93, decay * 0.16, a * 0.14]];

export const FORTALEZA_SFX = {
  // bola contra la piedra: seco, sin brillo, con un poco de arenilla
  wall() {
    const c = lienzo(0.3, 11);
    c.ring(0, [[265, 0.035, 0.8], [610, 0.022, 0.5], [1480, 0.01, 0.3], [2750, 0.005, 0.18]]);
    c.hiss(0, 0.05, () => 1900, (t) => Math.exp(-t / 0.008), { q: 0.8 });
    c.hiss(0.012, 0.2, () => 3400, (t) => 0.14 * Math.exp(-t / 0.05));
    return c.end(0.75);
  },
  // pilar de la sala: piedra maciza que retumba
  bumper() {
    const c = lienzo(0.75, 12);
    c.glide(0, 0.7, (t) => 88 + 70 * Math.exp(-t / 0.03), (t) => Math.exp(-t / 0.13), [1, 0.5, 0.2]);
    c.ring(0, [[322, 0.06, 0.5], [774, 0.03, 0.32], [1620, 0.012, 0.2]]);
    c.hiss(0, 0.06, () => 1500, (t) => 0.8 * Math.exp(-t / 0.01));
    return c.end(0.7);
  },
  // bola contra reja, cadena, péndulo o rastrillo
  hierro() {
    const c = lienzo(0.95, 13);
    c.ring(0, hierroDe(412, 0.13, 0.7));
    c.ring(0.001, hierroDe(437, 0.1, 0.4));
    c.ring(0, [[172, 0.04, 0.6]]);
    c.hiss(0, 0.03, () => 3000, (t) => 0.6 * Math.exp(-t / 0.004));
    return c.end(0.6);
  },
  // el rastrillo cae: puntas contra la losa, la reja entera que tiembla y los eslabones que se asientan
  rastrillo() {
    const c = lienzo(1.9, 14);
    c.glide(0, 1.2, (t) => 46 + 74 * Math.exp(-t / 0.045), (t) => Math.exp(-t / 0.2) * Math.min(1, t / 0.002), [0.9, 0.42, 0.18]);
    c.hiss(0, 0.25, () => 900, (t) => 1.1 * Math.exp(-t / 0.035), { q: 0.7 });
    for (const [at, f, a] of [[0, 131, 0.5], [0.006, 187, 0.42], [0.011, 239, 0.36], [0.05, 163, 0.24], [0.1, 208, 0.14]]) c.ring(at, hierroDe(f, 0.24, a));
    for (let k = 0; k < 11; k++) c.ring(0.14 + k * 0.055 + c.rnd() * 0.035, hierroDe(900 + c.rnd() * 900, 0.022, 0.13 * (1 - k / 14)));
    c.hiss(0.05, 1.2, () => 2200, (t) => 0.06 * Math.exp(-t / 0.3)); // polvo
    return c.end(0.92);
  },
  // reja corredera: el hierro se pega y se suelta en el carril
  reja() {
    const c = lienzo(1.25, 15);
    let at = 0;
    for (let k = 0; at < 0.95; k++) {
      const u = at / 0.95, a = Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.04));
      c.ring(at, [[338 + 70 * u, 0.02, 0.6 * a], [907 + 190 * u, 0.018, 0.5 * a], [1710 + 260 * u, 0.012, 0.28 * a]]);
      at += 0.019 + 0.012 * Math.sin(k * 0.7) ** 2 + c.rnd() * 0.006;
    }
    c.hiss(0, 1, () => 700, swell(0.2, 1), { q: 1.2 });
    c.ring(1.0, hierroDe(286, 0.06, 0.7));
    return c.end(0.5);
  },
  // la hoja corta el aire: sube, pasa y se va; debajo, el quejido del eje
  pendulo() {
    const c = lienzo(1.05, 16), paso = (t) => Math.exp(-(((t - 0.42) / 0.17) ** 2));
    c.hiss(0, 1, (t) => 240 + 1150 * paso(t), (t) => 1.5 * paso(t), { q: 1.8 });
    c.glide(0, 1, (t) => 74 + 26 * paso(t), (t) => 0.3 * paso(t), [1, 0.5]);
    c.glide(0.5, 0.45, (t) => 415 - 90 * t, swell(0.15, 0.45), [0.05, 0.03, 0.02]);
    return c.end(0.6);
  },
  // la bola de hierro se arrastra por la losa y tira de su cadena
  cadena() {
    const c = lienzo(1.3, 17);
    c.hiss(0, 1.2, (t) => 260 + 90 * Math.sin(t * 9), (t) => 1.3 * swell(0.35, 1.2)(t) * (0.75 + 0.25 * Math.sin(t * 47 + 2 * Math.sin(t * 13))), { q: 1.1 });
    for (let k = 0; k < 15; k++) c.ring(0.08 + k * 0.066 + c.rnd() * 0.04, hierroDe(760 + c.rnd() * 760, 0.028, 0.14 + c.rnd() * 0.16));
    return c.end(0.5);
  },
  // jaula montacargas: cierra el pestillo, el torno sube a golpes de trinquete y para
  portal() {
    const c = lienzo(1.7, 18);
    c.ring(0, hierroDe(318, 0.09, 0.9));
    c.ring(0.07, hierroDe(471, 0.05, 0.5));
    for (let k = 0; k < 13; k++) c.ring(0.2 + k * 0.078, hierroDe(610 + k * 16, 0.02, 0.3));
    c.glide(0.15, 1.15, (t) => 58 + 34 * t, swell(0.2, 1.15), [0.26, 0.2, 0.14, 0.08]);
    c.ring(1.28, hierroDe(236, 0.12, 0.9));
    c.ring(1.28, [[92, 0.08, 0.8]]);
    return c.end(0.62);
  },
  // caída al mar desde lo alto: el aire, un silencio corto, el golpe de agua lejos y la espuma que se cierra
  mar() {
    const c = lienzo(2.3, 19);
    c.hiss(0, 0.6, (t) => 1500 - 1700 * t, (t) => 0.42 * swell(0.25, 0.6)(t), { q: 1.4 });
    c.glide(0.62, 0.7, (t) => 52 + 85 * Math.exp(-t / 0.06), (t) => Math.exp(-t / 0.16) * Math.min(1, t / 0.004), [0.9, 0.4]);
    c.hiss(0.62, 1.6, (t) => 420 + 1500 * Math.exp(-t / 0.22), (t) => 1.5 * Math.min(1, t / 0.012) * Math.exp(-t / 0.4), { q: 0.7 });
    for (let k = 0; k < 8; k++) c.glide(0.9 + c.rnd() * 0.7, 0.09, (t) => 480 + 40 * k + 3800 * t, (t) => 0.07 * Math.exp(-t / 0.025));
    return c.end(0.75);
  },
  // agua quieta y cercana de la mazmorra: «glup» y gotas
  chapuzon() {
    const c = lienzo(1.2, 20);
    c.glide(0, 0.3, (t) => 170 + 900 * t, (t) => Math.exp(-t / 0.06) * Math.min(1, t / 0.004), [0.8, 0.2]);
    c.hiss(0, 0.9, (t) => 700 + 1300 * Math.exp(-t / 0.1), (t) => 1.1 * Math.exp(-t / 0.15), { q: 0.8 });
    for (let k = 0; k < 7; k++) c.glide(0.16 + c.rnd() * 0.65, 0.12, (t) => 620 + 70 * k + 4200 * t, (t) => 0.13 * Math.exp(-t / 0.028));
    return c.end(0.65);
  },
  // bola contra el espectro: tela mojada y aire frío, casi sin golpe
  nada() {
    const c = lienzo(0.6, 22);
    c.glide(0, 0.3, (t) => 95 + 60 * Math.exp(-t / 0.03), (t) => Math.exp(-t / 0.07) * Math.min(1, t / 0.004), [0.8, 0.4]);
    c.hiss(0, 0.55, (t) => 1900 - 1500 * t, swell(0.05, 0.55, 2.4), { q: 1.6 });
    return c.end(0.5);
  },
  // espectro cerca: aliento helado con sílabas que no dicen nada
  susurro() {
    const c = lienzo(1.8, 21), soplo = swell(0.55, 1.75, 1.3);
    const silabas = (t) => 0.35 + 0.65 * Math.max(0, Math.sin(t * 15 + 2.2 * Math.sin(t * 4.1))) ** 1.5;
    c.hiss(0, 1.75, (t) => 1250 + 420 * Math.sin(t * 7.3), (t) => soplo(t) * silabas(t), { q: 3.5 });
    c.hiss(0, 1.75, (t) => 2750 + 500 * Math.sin(t * 5.1 + 1), (t) => 0.6 * soplo(t) * silabas(t + 0.03), { q: 4 });
    c.glide(0, 1.7, (t) => 207 - 14 * t, (t) => 0.05 * soplo(t), [1, 0.6, 0.3]);
    return c.end(0.5);
  },
};
