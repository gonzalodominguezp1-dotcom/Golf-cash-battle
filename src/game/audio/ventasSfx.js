// Efectos propios de La Plaza de Las Ventas (conjunto 'ventas'): tabla, barro, paño, toro y plaza. Síntesis propia.
// `wall`, `bumper`, `sand` y `cup` sustituyen a los globales; los demás los piden ventasObstaculos.js y audio.js (sfx.cape).
import { SFX_RATE } from './arcadeSfx.js';
import { TAU, canvas, swell } from './fortalezaKit.js';
import { lento, palma, voz } from './ventasSonidos.js';

const lienzo = (sec, seed) => canvas(sec, SFX_RATE, seed);
/** Los sonidos largos se calculan a media frecuencia y se doblan al final: la mitad de trabajo en el hilo del juego. */
const MEDIA = SFX_RATE / 2;
function lienzoLargo(sec, seed) {
  const c = canvas(sec, MEDIA, seed);
  return {
    ...c,
    end(peak) {
      const d = c.end(peak), out = new Float32Array(d.length * 2);
      for (let i = 0; i < d.length; i++) { out[2 * i] = d[i]; out[2 * i + 1] = (d[i] + (d[i + 1] ?? 0)) / 2; }
      return out;
    },
  };
}

/** Paño que se sacude: el aire que arrastra y, en `at`, el latigazo del vuelo al estirarse. */
function pano(c, at, fuerza) {
  c.hiss(Math.max(0, at - 0.16), 0.34, (t) => 380 + 1500 * Math.exp(-(((t - 0.16) / 0.07) ** 2)), (t) => 0.9 * fuerza * Math.exp(-(((t - 0.16) / 0.075) ** 2)), { q: 0.9 });
  c.hiss(at, 0.1, (t) => 1200 + 2600 * Math.exp(-t / 0.012), (t) => 2.2 * fuerza * Math.min(1, t / 0.0015) * Math.exp(-t / 0.014), { q: 0.7 });
  c.glide(at, 0.16, (t) => 120 + 160 * Math.exp(-t / 0.015), (t) => 0.5 * fuerza * Math.min(1, t / 0.002) * Math.exp(-t / 0.03));
  for (let k = 0; k < 4; k++) c.hiss(at + 0.05 + k * 0.045, 0.05, () => 1000 - 130 * k, (t) => (0.5 * fuerza * Math.exp(-t / 0.012)) / (k + 1), { q: 0.9 }); // el paño que queda flameando
}
/** Timbal: parche afinado, con su golpe de baqueta. */
const timbal = (c, at, f, g, cola = 1) => {
  c.ring(at, [[f, 0.3 * cola, g], [f * 1.5, 0.2 * cola, g * 0.5], [f * 1.99, 0.14 * cola, g * 0.32], [f * 2.44, 0.1 * cola, g * 0.2]]);
  c.hiss(at, 0.05, () => 1100, (t) => 0.7 * g * Math.exp(-t / 0.006));
};

export const VENTAS_SFX = {
  // bola contra la barrera: tablón grueso, hueco por detrás
  wall() {
    const c = lienzo(0.32, 101);
    c.ring(0, [[187, 0.045, 0.8], [402, 0.028, 0.55], [865, 0.014, 0.34], [1730, 0.006, 0.2]]);
    c.hiss(0, 0.03, () => 2100, (t) => 0.8 * Math.exp(-t / 0.004));
    return c.end(0.75);
  },
  // bolardo de fundición: macizo, con un poco de campana
  bumper() {
    const c = lienzo(0.8, 102);
    c.glide(0, 0.5, (t) => 96 + 80 * Math.exp(-t / 0.02), (t) => Math.min(1, t / 0.001) * Math.exp(-t / 0.08), [0.8, 0.4, 0.2]);
    c.ring(0, [[523, 0.12, 0.45], [1291, 0.07, 0.3], [2570, 0.03, 0.18]]);
    c.hiss(0, 0.03, () => 2600, (t) => 0.7 * Math.exp(-t / 0.004));
    return c.end(0.7);
  },
  // barro: la bola se hunde, chapotea y se despega
  sand() {
    const c = lienzo(0.75, 103);
    c.glide(0, 0.2, (t) => 210 - 420 * t, (t) => Math.min(1, t / 0.004) * Math.exp(-t / 0.05), [0.8, 0.35]);
    c.hiss(0, 0.45, (t) => 500 + 1300 * Math.exp(-t / 0.05), (t) => 1.6 * Math.min(1, t / 0.003) * Math.exp(-t / 0.07), { q: 1.1 });
    for (let k = 0; k < 6; k++) c.glide(0.09 + c.rnd() * 0.32, 0.08, (t) => 330 + 60 * k + 2600 * t, (t) => 0.22 * Math.min(1, t / 0.003) * Math.exp(-t / 0.017));
    c.glide(0.42, 0.12, (t) => 160 + 2400 * t, (t) => 0.3 * swell(0.05, 0.12)(t), [1, 0.4]); // ventosa
    return c.end(0.7);
  },
  // la bola cae en el hoyo y la plaza rompe a aplaudir
  cup() {
    const T = 4.6, c = lienzoLargo(T, 104);
    c.ring(0, [[640, 0.03, 2], [1180, 0.02, 1.2]]);
    c.ring(0.1, [[590, 0.035, 1.5], [1090, 0.02, 0.8]]);
    c.ring(0.19, [[610, 0.03, 0.9]]);
    const sube = (t) => Math.min(1, t / 0.7) ** 1.5 * Math.max(0, 1 - t / (T - 0.35)) ** 0.9;
    for (let k = 0; k < 420; k++) { const t = c.rnd() * 4.1; palma(c, 0.25 + t, 1.5 * sube(t) * (0.35 + c.rnd() * 0.65)); }
    for (const [f, q, g] of [[560, 2.2, 0.8], [1150, 2.6, 0.55], [2300, 2, 0.3]]) c.hiss(0.2, T - 0.3, () => f, lento((t) => g * sube(t) * (0.8 + 0.2 * Math.sin(t * 11 + f)), 0.004), { q });
    for (let k = 0; k < 7; k++) {
      const f = (k % 2 ? 250 : 150) * (0.9 + c.rnd() * 0.3), at = 0.3 + c.rnd() * 0.5, dur = 1.3 + c.rnd() * 0.7;
      voz(c, MEDIA, at, dur, { tono: (t) => f * (1 + 0.25 * Math.sin((Math.PI * t) / dur)), env: (t) => 0.16 * swell(0.2, dur - 0.02)(t), silabas: [[0, k % 3 ? 'e' : 'o'], [0.5, 'a']] });
    }
    return c.end(0.85);
  },
  // capote que lanza: el paño y el «¡olé!» de la plaza, cada uno a su aire
  capote() {
    const c = lienzoLargo(2.1, 105);
    pano(c, 0.16, 0.8);
    for (let k = 0; k < 14; k++) {
      const f = (k % 3 === 2 ? 235 : 128) * (0.88 + c.rnd() * 0.28), at = 0.2 + c.rnd() * 0.1, g = 0.16 + c.rnd() * 0.12, vib = c.rnd() * TAU, len = 1.35 + c.rnd() * 0.3;
      voz(c, MEDIA, at, len, {
        // la «o» llana; la «é» salta una tercera larga y se deja caer
        tono: (t) => f * (1 + 0.33 * Math.min(1, Math.max(0, (t - 0.33) / 0.1)) - 0.2 * Math.max(0, t - 0.65)) * (1 + 0.008 * Math.sin(t * 33 + vib)),
        env: (t) => g * Math.min(1, t / 0.06) * (1 - 0.55 * Math.exp(-(((t - 0.34) / 0.045) ** 2))) * (t < 0.34 ? 0.75 : 1) * Math.max(0, 1 - Math.max(0, t - 0.6) / (len - 0.62)) ** 1.4,
        silabas: [[0, 'o'], [0.29, 'l'], [0.37, 'e']],
      });
    }
    c.hiss(0.22, 0.38, () => 800, (t) => 0.5 * swell(0.1, 0.38)(t), { q: 2 });
    c.hiss(0.58, 1.3, (t) => 1900 - 350 * t, (t) => 0.55 * swell(0.08, 1.3)(t), { q: 1.8 });
    return c.end(0.85);
  },
  // la muleta cae y cierra el paso: el golpe llega a los 0,02 s
  muleta() {
    const c = lienzo(0.5, 106);
    pano(c, 0.02, 1);
    c.ring(0.03, [[720, 0.012, 0.35], [1460, 0.007, 0.2]]); // el estaquillador
    return c.end(0.75);
  },
  // toro cerca: dos resoplidos por la nariz, con el pecho detrás
  resoplido() {
    const c = lienzo(1.35, 107);
    for (const [at, dur, g] of [[0, 0.5, 1], [0.62, 0.66, 0.75]]) {
      const e = swell(0.05, dur, 2);
      c.hiss(at, dur, (t) => 950 - 700 * t, (t) => 1.3 * g * e(t) * (0.8 + 0.2 * Math.sin(TAU * 27 * t)), { q: 1.3 });
      c.hiss(at, dur, (t) => 2300 - 1200 * t, (t) => 0.5 * g * e(t), { q: 1.6 });
      c.glide(at, dur, (t) => 82 - 22 * t, (t) => 0.4 * g * e(t), [0.6, 0.6, 0.45, 0.35, 0.25, 0.15]);
    }
    return c.end(0.6);
  },
  // pezuñas sobre el albero: galope corto, pares de golpes sordos y arena
  pezunas() {
    const c = lienzo(1.15, 108);
    for (const [i, at] of [0, 0.1, 0.29, 0.39, 0.58, 0.68, 0.87].entries()) {
      const g = (i % 2 ? 0.7 : 1) * (1 - 0.06 * i);
      c.glide(at, 0.2, (t) => 68 + 90 * Math.exp(-t / 0.014), (t) => g * Math.min(1, t / 0.002) * Math.exp(-t / 0.035), [1, 0.5, 0.2]);
      c.hiss(at, 0.12, () => 820 + 60 * i, (t) => 1.1 * g * Math.min(1, t / 0.002) * Math.exp(-t / 0.018), { q: 0.8 });
    }
    return c.end(0.7);
  },
  // la bola da en un toro: cuerpo macizo, sin brillo
  toro() {
    const c = lienzo(0.5, 109);
    c.glide(0, 0.4, (t) => 92 + 85 * Math.exp(-t / 0.018), (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.06), [1, 0.5, 0.25]);
    c.hiss(0, 0.09, () => 620, (t) => 1.1 * Math.exp(-t / 0.014), { q: 0.8 });
    c.hiss(0.05, 0.4, (t) => 900 - 500 * t, (t) => 0.4 * swell(0.05, 0.4)(t), { q: 1.4 });
    return c.end(0.7);
  },
  // la bola da en una banderilla: palo ligero y papel rizado
  banderilla() {
    const c = lienzo(0.4, 110);
    c.ring(0, [[930, 0.02, 0.7], [1880, 0.012, 0.45], [3240, 0.006, 0.25]]);
    c.hiss(0, 0.35, (t) => 3600 - 1500 * t, (t) => 0.5 * Math.min(1, t / 0.004) * Math.exp(-t / 0.05) * (0.6 + 0.4 * Math.sin(TAU * 60 * t)), { q: 0.8 });
    return c.end(0.6);
  },
  // empieza la corrida: redoble de timbales y toque de clarín propio, sobre la tercera menor y el semitono de mi
  clarin() {
    const c = lienzoLargo(5.4, 111);
    for (let k = 0; k < 11; k++) timbal(c, k * 0.075, 98, 0.22 + 0.05 * k, 0.4); // el redoble, apagado
    timbal(c, 0.9, 98, 1);
    timbal(c, 1.2, 73.4, 0.9);
    // [segundo, duración, Hz]
    const toque = [[1.55, 0.14, 659.3], [1.71, 0.14, 659.3], [1.87, 0.5, 784], [2.42, 0.17, 698.5], [2.6, 0.72, 659.3], [3.42, 0.14, 659.3], [3.58, 0.14, 784], [3.74, 0.17, 880], [3.92, 0.17, 784], [4.1, 0.95, 659.3]];
    for (const [at, dur, f] of toque) for (const [cents, g] of [[-5, 0.6], [5, 0.6]]) {
      const hz = f * 2 ** (cents / 1200), cola = 0.12;
      c.glide(at, dur + cola, lento((t) => hz * (1 - 0.018 * Math.exp(-t / 0.014) + 0.004 * Math.min(1, t / 0.4) * Math.sin(TAU * 5.6 * t))),
        lento((t) => g * Math.min(1, t / 0.012) * (0.75 + 0.25 * Math.exp(-t / 0.07)) * (t > dur ? Math.max(0, 1 - (t - dur) / cola) ** 2 : 1)), [0.5, 0.62, 0.5, 0.34, 0.22, 0.14, 0.09, 0.05]);
    }
    timbal(c, 4.1, 98, 0.8);
    timbal(c, 4.4, 73.4, 0.6);
    return c.end(0.8);
  },
};
