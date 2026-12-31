// La Galaxia Arcoíris: obra propia. Funk espacial en fa mixolidio, 112 bpm, 40 compases de 4/4:
// despegue (4) · gancho (8) · vuelo (8) · ingravidez, sin batería (8) · regreso con el punto más alto (8) · coda (4).
// Motivo: tercera abajo y salto de tritono (do-la-mi bemol) en 3+3+4 semicorcheas. Sobre la bemol cambia de color
// (do-la bemol-mi bemol) y en la ingravidez flota a la mitad de velocidad. Paso: la semicorchea.
import { drum, noise, pipe, saw, strike } from '../pieceSynth.js';

const BAR = 16;
const LATE = 0.13; // las semicorcheas impares llegan un poco tarde: el balanceo del funk
/** Bajo, colchón (cada voz se mueve lo mínimo), y tercera y séptima del acorde para la línea de bajo. */
export const CHORDS = {
  F9: [41, [57, 60, 63, 67], 4, 10], Abmaj7: [44, [56, 60, 63, 67], 4, 11], Bb9: [34, [56, 60, 62, 65], 4, 10],
  Dbmaj7: [37, [56, 60, 65], 4, 11], Eb9: [39, [55, 58, 61, 65], 4, 10], C7sus: [36, [55, 58, 60, 65], 5, 10], C7: [36, [55, 58, 60, 64], 4, 10],
  Dm7: [38, [57, 60, 62, 65], 3, 10], G9: [43, [57, 59, 62, 65], 4, 10], Cm9: [36, [55, 58, 62, 63], 3, 10], Bbmaj7: [34, [57, 60, 62, 65], 4, 11],
  Am7: [33, [55, 57, 60, 64], 3, 10], Gm9: [43, [57, 58, 62, 65], 3, 10], Bbm9: [34, [56, 60, 61, 65], 3, 10], Gbmaj9: [42, [56, 58, 61, 65], 4, 11],
};
/** Un acorde por compás, o dos separados por una barra. */
export const HARMONY = [
  'F9 F9 F9 C7sus',
  'F9 F9 Abmaj7 Bb9 F9 F9 Dbmaj7/Eb9 C7sus',
  'Dm7 G9 Cm9 F9 Bbmaj7 Eb9 Am7/Abmaj7 Gm9/C7sus',
  'Dbmaj7 Dbmaj7 Bbm9 Bbm9 Gbmaj9 Gbmaj9 C7sus C7',
  'F9 F9 Abmaj7 Bb9 F9 F9 Dbmaj7/Eb9 F9',
  'F9 Abmaj7 Bb9 C7sus/C7',
].join(' ').split(' ').map((c) => c.split('/'));
const PARTS = [['despegue', 4], ['gancho', 8], ['vuelo', 8], ['ingravidez', 8], ['regreso', 8], ['coda', 4]];
/** Melodía por compás: [semicorchea, duración, nota midi]. */
export const MELODY = [
  // despegue: solo la base
  [], [], [], [],
  // gancho
  [[0, 3, 72], [3, 3, 69], [6, 4, 75], [10, 2, 74], [12, 3, 72]], [[6, 2, 67], [8, 6, 69]],
  [[0, 3, 72], [3, 3, 68], [6, 4, 75], [10, 2, 77], [12, 3, 79]], [[0, 3, 77], [3, 3, 74], [6, 6, 70]],
  [[0, 3, 72], [3, 3, 69], [6, 4, 75], [10, 2, 77], [12, 3, 79]], [[0, 3, 81], [3, 3, 79], [6, 6, 75]],
  [[0, 3, 77], [3, 3, 72], [6, 2, 68], [8, 3, 70], [11, 3, 73], [14, 2, 70]], [[0, 3, 72], [3, 3, 70], [6, 5, 67]],
  // vuelo: arcos largos que bajan de peldaño y, a la tercera, suben
  [[0, 6, 69], [6, 2, 74], [8, 7, 77]], [[0, 3, 76], [3, 5, 74], [10, 4, 71]],
  [[0, 6, 67], [6, 2, 72], [8, 7, 75]], [[0, 3, 74], [3, 5, 72], [10, 4, 69]],
  [[0, 6, 74], [6, 2, 77], [8, 7, 81]], [[0, 3, 79], [3, 5, 77], [10, 4, 73]],
  [[0, 5, 72], [5, 3, 76], [8, 5, 75], [13, 3, 72]], [[0, 5, 74], [5, 3, 70], [8, 7, 72]],
  // ingravidez: el motivo a la mitad de velocidad
  [[0, 6, 72], [6, 6, 68], [12, 12, 75]], [[8, 4, 73], [12, 4, 72]],
  [[0, 12, 77], [12, 4, 75]], [[0, 10, 72]],
  [[0, 6, 70], [6, 6, 65], [12, 12, 73]], [[8, 4, 80], [12, 4, 77]],
  [[0, 10, 79], [10, 6, 77]], [[0, 8, 76]],
  // regreso
  [[0, 3, 72], [3, 3, 69], [6, 4, 75], [10, 2, 74], [12, 3, 72]], [[4, 2, 65], [6, 2, 67], [8, 6, 69]],
  [[0, 3, 72], [3, 3, 68], [6, 4, 75], [10, 2, 77], [12, 3, 79]], [[0, 3, 77], [3, 3, 74], [6, 2, 70], [8, 6, 74]],
  [[0, 3, 72], [3, 3, 69], [6, 4, 75], [10, 2, 77], [12, 3, 79]], [[0, 3, 81], [3, 5, 84], [10, 2, 81], [12, 3, 79]],
  [[0, 3, 80], [3, 3, 77], [6, 2, 72], [8, 3, 79], [11, 3, 77], [14, 2, 73]], [[0, 3, 77], [3, 3, 75], [6, 7, 72]],
  // coda: solo la cabeza del motivo, y el clavinete contesta
  [[0, 3, 72], [3, 3, 69], [6, 5, 75]], [[0, 3, 72], [3, 3, 68], [6, 5, 75]], [[0, 3, 70], [3, 3, 65], [6, 5, 74]], [],
];
/** Respuestas del clavinete donde la melodía respira: compás → [semicorchea, nota]. */
export const ANSWERS = {
  3: [[8, 60], [10, 63], [11, 65], [13, 67], [14, 70]],
  5: [[0, 63], [2, 65], [3, 60]], 11: [[11, 65], [12, 67], [14, 70], [15, 67]],
  13: [[14, 65], [15, 67]], 17: [[14, 67], [15, 70]], 29: [[0, 63], [2, 60]], 35: [[13, 63], [14, 65], [15, 60]],
  36: [[11, 67], [12, 69], [14, 65]], 37: [[11, 67], [12, 68], [14, 63]], 38: [[11, 65], [12, 68], [14, 62]],
  39: [[0, 70], [2, 67], [3, 65], [6, 67], [8, 64], [10, 67], [11, 70], [13, 67], [14, 64]],
};
const LEVEL = { despegue: 0.78, gancho: 0.88, vuelo: 0.84, ingravidez: 0.6, regreso: 1, coda: 0.86 };

function notes() {
  const out = [];
  let bar = 0;
  for (const [part, size] of PARTS) for (let b = 0; b < size; b++, bar++) {
    const at = bar * BAR, last = b === size - 1, k = LEVEL[part], float = part === 'ingravidez', chords = HARMONY[bar];
    const add = (ins, step, len, midi, vel) => out.push({ ins, step: at + step + (step % 2 === 1 ? LATE : 0), len, midi, vel });
    const chordAt = (s) => CHORDS[chords[chords.length > 1 && s >= 8 ? 1 : 0]];
    const next = CHORDS[HARMONY[(bar + 1) % HARMONY.length][0]][0];

    // --- melodía ---
    for (const [s, l, m] of MELODY[bar]) {
      const v = (s === 0 || s === 6 ? 1 : 0.86) * (l <= 2 ? 0.9 : 1);
      if (float) { add('flotante', s, l, m, 0.68 * v); continue; }
      add('solista', s, l * 0.94, m, (part === 'vuelo' ? 0.86 : 0.95) * v);
      if (part === 'vuelo') add('cuerdas', s, l, m, 0.75 * v);
      if (part === 'regreso') add('cuerdas', s, l, m - 12, 0.6 * v);
    }
    for (const [s, m] of ANSWERS[bar] ?? []) add('clavinete', s, 1.2, m, 1.05 * (s % 4 ? 0.85 : 1));

    // --- colchón ---
    if (part !== 'despegue' || b >= 2) chords.forEach((name, i) => {
      const len = BAR / chords.length;
      for (const m of CHORDS[name][1]) add('colchon', i * len, len, m, (float ? 0.75 : 0.62) * (part === 'despegue' ? 0.8 : 1));
    });

    if (float) {
      // destellos que suben y bajan por el acorde, y bajo largo
      const v = chordAt(0)[1], n = v.length;
      [0, 1, 2, n - 1, 2, 1].forEach((i, j) => add('destello', 2 + j * 2, 2, v[i] + 12, 0.7 - 0.06 * j));
      add('bajo', 0, 10, chordAt(0)[0], 0.42);
      if (b % 2) add('bajo', 12, 3, chordAt(0)[0] + 7, 0.32);
      if (b >= 4) for (const s of [4, 12]) add('palmas', s, 1, null, 0.28 + 0.06 * (b - 4));
      if (last) {
        for (const [s, v2, m] of [[8, 0.6, 0], [10, 0.7, 0], [11, 0.65, 0], [12, 0.85, 1], [14, 0.95, 1], [15, 0.8, 1]]) add(m ? 'tambor' : 'caja', s, 1, null, v2);
        add('estela', 0, 16, null, 0.7);
      }
      continue;
    }

    // --- bajo: fundamental, silencio, octava y séptima a contratiempo, y paso hacia el acorde siguiente ---
    const line = chords.length > 1
      ? [[0, 2, 0, 1], [3, 0.7, 0, 0.6], [6, 1.5, 12, 0.85], [8, 2, 0, 1], [11, 0.7, 0, 0.6]]
      : b % 2 === 0
        ? [[0, 2.5, 0, 1], [3, 0.7, 0, 0.55], [6, 1.2, 12, 0.9], [7, 0.7, 'sept', 0.7], [10, 2, 7, 0.75]]
        : [[0, 1.5, 0, 1], [2, 0.7, 0, 0.5], [5, 1.2, 7, 0.8], [6, 1.5, 'sept', 0.85], [9, 0.7, 12, 0.7], [11, 1.5, 'terc', 0.8]];
    const stop = bar === 39; // el último compás se vacía para que el principio entre limpio
    for (const [s, l, i, v] of line) {
      if (stop && s > 8) continue;
      const [root, , third, seventh] = chordAt(s);
      add('bajo', s, l, root + (i === 'sept' ? seventh : i === 'terc' ? third : i), v * (0.4 + 0.6 * k));
    }
    const here = chordAt(15)[0];
    if (here === next) add('bajo', 14, 1.2, here - 2 < 33 ? here + 10 : here - 2, 0.75 * k);
    else { add('bajo', 13, 0.7, next + (next > here ? -2 : 2), 0.65 * k); add('bajo', 14, 1.5, next + (next > here ? -1 : 1), 0.8 * k); }

    // --- guitarra apagada y clavinete: se reparten los contratiempos ---
    if (part !== 'despegue' || b >= 1) for (const [s, v] of b % 2 ? [[2, 0.8], [3, 0.45], [7, 0.7], [10, 0.65], [15, 0.5]] : [[2, 0.8], [5, 0.5], [7, 0.75], [10, 0.65], [11, 0.45]]) {
      for (const m of chordAt(s)[1].slice(-2)) add('guitarra', s, 0.6, m, v * k);
    }
    if (part !== 'vuelo' && !ANSWERS[bar]) for (const [s, i, v] of [[0, 0, 0.75], [3, 1, 0.6], [6, 2, 0.8], [9, 1, 0.5], [12, 0, 0.6], [13, 2, 0.7]]) {
      add('clavinete', s, 0.8, chordAt(s)[1][i], v * k * (part === 'despegue' ? 1.1 : 0.8));
    }

    // --- batería ---
    if (stop) { add('bombo', 0, 1, null, 0.8); add('palmas', 4, 1, null, 0.8); add('caja', 4, 1, null, 0.7); add('charles', 6, 1, null, 0.6); }
    else {
      for (const [s, v] of b % 2 ? [[0, 1], [7, 0.6], [10, 0.7]] : [[0, 1], [3, 0.5], [10, 0.7]]) add('bombo', s, 1, null, v * k);
      for (const s of [4, 12]) { add('palmas', s, 1, null, 0.85 * k); if (part !== 'despegue') add('caja', s, 1, null, 0.8 * k); }
      if (part !== 'despegue') for (const s of b % 2 ? [9, 15] : [7]) add('caja', s, 1, null, 0.2 * k);
      for (let s = 0; s < 16; s += part === 'despegue' ? 2 : 1) add('charles', s, 1, null, (s % 4 === 2 ? 0.75 : s % 2 ? 0.3 : 0.48) * k);
    }
    if (part === 'vuelo' || part === 'regreso') add('abierto', 14, 1, null, 0.7 * k);
    if (last && !stop) for (const [s, v] of [[13, 0.6], [14, 0.8], [15, 0.7]]) add('tambor', s, 1, null, v * k);
    if (b === 0 && part !== 'despegue') add('plato', 0, 1, null, 0.6 * k);
  }
  return out;
}

export default {
  id: 'galaxia',
  title: 'La Galaxia Arcoíris',
  stepSeconds: 60 / 112 / 4,
  steps: HARMONY.length * BAR, // 85,7 s
  echo: { steps: 3, feedback: 0.36 },
  instruments: {
    solista: { voice: pipe({ harmonics: [1, 0.62, 0.45, 0.3, 0.2, 0.13, 0.08], attack: 0.012, release: 0.09, scoop: 1.6, slide: 0.045, vibrato: 0.006, vibRate: 5.6, late: 0.2, detune: [-6, 5] }), gain: 0.46, send: 0.16, echo: 0.3 },
    flotante: { voice: pipe({ harmonics: [1, 0.28, 0.14, 0.05], attack: 0.07, release: 0.35, scoop: 2, slide: 0.12, vibrato: 0.008, vibRate: 5, detune: [-4, 4] }), gain: 0.4, send: 0.45, echo: 0.35 },
    cuerdas: { voice: saw({ detune: [-11, 0, 10], attack: 0.07, release: 0.25, cut: 2300, vibrato: 0.004 }), gain: 0.24, send: 0.35 },
    colchon: { voice: saw({ detune: [-12, -3, 9], attack: 0.18, release: 0.35, cut: 1250 }), gain: 0.085, send: 0.4 },
    bajo: { voice: saw({ detune: [0, 5], attack: 0.006, release: 0.05, cut: 620, bright: 1700, bite: 0.09 }), gain: 0.33, send: 0.03 },
    // púa y tecla: los armónicos de signo contrario rebajan el pico del ataque sin cambiar el timbre
    guitarra: { voice: strike({ modes: [[1, 0.7, 0.07], [2, -0.6, 0.055], [3, 0.45, 0.04], [4, -0.25, 0.03], [5, 0.15, 0.02]], hold: 0.05, noise: 0.5, noiseDecay: 0.012 }), gain: 0.21, send: 0.12 },
    clavinete: { voice: strike({ modes: [[1, 0.6, 0.28], [2, -0.5, 0.2], [3, -0.6, 0.16], [4, 0.32, 0.11], [5, 0.38, 0.08], [7, -0.2, 0.05]], hold: 0.04, noise: 0.25, noiseDecay: 0.005 }), gain: 0.19, send: 0.12, echo: 0.1 },
    destello: { voice: strike({ modes: [[1, 0.8, 0.5], [2, 0.25, 0.3], [4, 0.12, 0.12]], attack: 0.004 }), gain: 0.16, send: 0.5, echo: 0.4 },
    bombo: { voice: drum({ high: 170, low: 56, glide: 0.028, decay: 0.12, click: 0.7, clickDecay: 0.012 }), gain: 0.42, send: 0.03 },
    caja: { voice: noise({ low: 500, high: 6500, decay: 0.055 }), gain: 0.42, send: 0.14 },
    palmas: { voice: noise({ low: 900, high: 4200, decay: 0.06, claps: 3 }), gain: 0.7, send: 0.25 },
    tambor: { voice: drum({ high: 260, low: 130, glide: 0.05, decay: 0.13, click: 0.4 }), gain: 0.22, send: 0.2 },
    charles: { voice: noise({ low: 3800, high: 9500, decay: 0.022 }), gain: 0.42, send: 0.05 },
    abierto: { voice: noise({ low: 3800, high: 9500, decay: 0.09 }), gain: 0.32, send: 0.08 },
    plato: { voice: noise({ low: 3500, high: 8500, decay: 0.35 }), gain: 0.3, send: 0.3 },
    estela: { voice: noise({ low: 500, high: 4000, swell: true, decay: 0.08 }), gain: 0.16, send: 0.35 },
  },
  notes,
};
