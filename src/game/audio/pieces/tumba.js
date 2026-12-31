// La Tumba del Faraón: obra propia. Re frigio dominante (re mib fa# sol la sib do, con do# de paso), 4/4 a 84, 28 compases:
// la entrada a oscuras (4), tema de laúd (8), canto de ney (8) y regreso de los dos (8). Acaba en mi bemol, a medio
// tono de casa: el re del principio lo resuelve y por ahí se cierra el bucle.
import { drum, noise, pipe, saw, strike } from '../pieceSynth.js';

const BAR = 16, BARS = 28; // semicorcheas
/** Acordes: bajo, quinta y notas del arpa de grave a agudo. */
const CHORDS = {
  D: [38, 45, [62, 66, 69, 74]], Eb: [39, 46, [63, 67, 70, 75]], Gm: [43, 38, [62, 67, 70, 74]], Cm: [36, 43, [60, 63, 67, 72]],
};
const HARMONY = [
  'D', 'D', 'Eb', 'D',
  'D', 'D', 'Eb', 'D', 'Gm', 'Eb', 'Cm', 'D',
  'Gm', 'Gm', 'Cm', 'D', 'Eb', 'Gm', 'Cm', 'D',
  'D', 'D', 'Eb', 'D', 'Gm', 'Cm', 'Eb', 'Eb',
];
/** Laúd: [paso, duración, midi, acento]. */
const OUD = {
  4: [[0, 6, 69, 0.9], [6, 2, 70, 0.7], [8, 3, 69, 0.8], [11, 1, 67, 0.55], [12, 4, 66, 0.75]],
  5: [[0, 3, 67, 0.8], [3, 1, 66, 0.55], [4, 2, 63, 0.7], [6, 2, 61, 0.65], [8, 6, 62, 0.8]],
  6: [[0, 6, 67, 0.85], [6, 2, 69, 0.7], [8, 3, 70, 0.85], [11, 1, 69, 0.55], [12, 4, 67, 0.75]],
  7: [[0, 4, 66, 0.8], [4, 2, 63, 0.65], [6, 2, 66, 0.65], [8, 6, 62, 0.75]],
  8: [[0, 6, 74, 0.95], [6, 2, 73, 0.7], [8, 3, 74, 0.8], [11, 1, 72, 0.55], [12, 4, 70, 0.75]],
  9: [[0, 3, 70, 0.8], [3, 1, 69, 0.55], [4, 4, 67, 0.7], [8, 6, 70, 0.8], [14, 2, 74, 0.7]],
  10: [[0, 6, 75, 0.95], [6, 2, 74, 0.7], [8, 4, 72, 0.8], [12, 4, 67, 0.65]],
  11: [[0, 3, 69, 0.8], [3, 1, 70, 0.55], [4, 2, 69, 0.7], [6, 2, 67, 0.6], [8, 7, 66, 0.75]],
  // apostillas graves bajo la flauta
  13: [[8, 2, 62, 0.5], [10, 2, 63, 0.45], [12, 4, 62, 0.5]], 15: [[10, 2, 63, 0.45], [12, 4, 62, 0.5]], 19: [[8, 2, 62, 0.5], [10, 2, 63, 0.5], [12, 2, 66, 0.55], [14, 2, 67, 0.6]],
  20: [[0, 6, 69, 0.9], [6, 1, 70, 0.7], [7, 1, 69, 0.55], [8, 3, 69, 0.8], [11, 1, 67, 0.55], [12, 4, 66, 0.75]],
  21: [[0, 3, 67, 0.8], [3, 1, 66, 0.55], [4, 2, 63, 0.7], [6, 2, 61, 0.65], [8, 6, 62, 0.8]],
  22: [[0, 6, 67, 0.85], [6, 1, 69, 0.7], [7, 1, 67, 0.55], [8, 3, 70, 0.85], [11, 1, 69, 0.55], [12, 4, 67, 0.75]],
  23: [[0, 4, 66, 0.8], [4, 2, 67, 0.65], [6, 2, 69, 0.7], [8, 6, 74, 0.85]],
  24: [[0, 6, 74, 0.9], [6, 2, 73, 0.7], [8, 3, 74, 0.8], [11, 1, 72, 0.55], [12, 4, 70, 0.7]],
  25: [[0, 6, 75, 0.9], [6, 2, 74, 0.65], [8, 4, 72, 0.75], [12, 4, 67, 0.6]],
  26: [[0, 4, 70, 0.75], [4, 2, 69, 0.55], [6, 2, 70, 0.6], [8, 6, 67, 0.7]],
  27: [[0, 4, 67, 0.6], [4, 4, 66, 0.5], [8, 7, 63, 0.55]],
};
const NEY = {
  2: [[8, 7, 70, 0.4]], 3: [[0, 10, 69, 0.45]],
  12: [[0, 10, 74, 0.85], [10, 2, 75, 0.7], [12, 4, 74, 0.75]],
  13: [[0, 3, 72, 0.75], [3, 1, 70, 0.6], [4, 9, 67, 0.7]],
  14: [[0, 8, 75, 0.85], [8, 4, 74, 0.75], [12, 4, 72, 0.7]],
  15: [[0, 4, 74, 0.75], [4, 2, 73, 0.65], [6, 8, 74, 0.75]],
  16: [[0, 8, 79, 0.95], [8, 4, 75, 0.8], [12, 4, 79, 0.85]],
  17: [[0, 8, 82, 1], [8, 2, 81, 0.8], [10, 2, 79, 0.75], [12, 4, 78, 0.8]],
  18: [[0, 6, 79, 0.85], [6, 2, 75, 0.7], [8, 7, 72, 0.7]],
  19: [[0, 3, 69, 0.7], [3, 1, 70, 0.6], [4, 9, 69, 0.65]],
  // en el regreso, notas tenidas por encima del laúd
  21: [[6, 9, 74, 0.45]], 23: [[8, 8, 78, 0.5]], 24: [[0, 14, 79, 0.55]], 25: [[0, 14, 79, 0.5]], 26: [[0, 7, 75, 0.5], [8, 7, 74, 0.42]], 27: [[0, 13, 70, 0.4]],
};

export default {
  id: 'tumba',
  title: 'La Tumba del Faraón',
  stepSeconds: 60 / 84 / 4,
  steps: BARS * BAR, // 80 s
  echo: { steps: 6, feedback: 0.36 },
  instruments: {
    laud: { voice: strike({ modes: [[1, 0.8, 0.5], [2, 0.7, 0.36], [3, -0.45, 0.24], [4, 0.26, 0.16], [5, -0.16, 0.1], [6, 0.08, 0.07]], attack: 0.003, bend: 0.25, bendTime: 0.02, noise: 0.14, noiseDecay: 0.006 }), gain: 0.5, send: 0.3, echo: 0.16 },
    arpa: { voice: strike({ modes: [[1, 1, 0.75], [2, 0.32, 0.42], [3, 0.12, 0.2]], attack: 0.004, tail: 2, noise: 0.03 }), gain: 0.2, send: 0.5, echo: 0.35 },
    ney: { voice: pipe({ harmonics: [1, 0.42, 0.3, 0.1, 0.06], attack: 0.09, release: 0.22, vibrato: 0.007, vibRate: 4.9, late: 0.3, breath: 0.11, scoop: 0.7, slide: 0.09 }), gain: 0.42, send: 0.55, echo: 0.2 },
    sala: { voice: saw({ detune: [-9, 0, 8], attack: 0.9, release: 1.1, cut: 520 }), gain: 0.16, send: 0.5 },
    bajo: { voice: strike({ modes: [[1, 0.8, 0.7], [2, 0.8, 0.45], [3, -0.45, 0.28], [4, 0.2, 0.15]], attack: 0.006, noise: 0.05 }), gain: 0.3, send: 0.15 },
    dum: { voice: drum({ high: 150, low: 68, glide: 0.035, decay: 0.2, click: 0.18, clickDecay: 0.015 }), gain: 0.4, send: 0.35 },
    tak: { voice: drum({ high: 430, low: 330, glide: 0.012, decay: 0.045, click: 0.35, clickDecay: 0.012 }), gain: 0.42, send: 0.4 },
    sonaja: { voice: noise({ low: 3800, high: 8500, attack: 0.012, decay: 0.035 }), gain: 0.8, send: 0.35 },
  },
  notes() {
    const out = [];
    const add = (ins, bar, step, len, midi, vel) => out.push({ ins, step: bar * BAR + step, len, midi, vel });
    HARMONY.forEach((name, bar) => {
      const [root, fifth, [a, b, c, d]] = CHORDS[name];
      const intro = bar < 4, canto = bar >= 12 && bar < 20, fin = bar >= 26;
      // la sala: quinta grave que respira por debajo
      for (const m of [root + 12, fifth + (fifth < root ? 24 : 12)]) add('sala', bar, 0, 16, m, canto ? 0.9 : 0.75);
      add('bajo', bar, 0, 8, root, intro || fin ? 0.65 : 0.85);
      if (!intro && !fin) { add('bajo', bar, 8, 4, fifth, 0.6); if (bar % 2) add('bajo', bar, 14, 2, root, 0.45); }
      // arpa: gotas en la entrada, dibujo de corcheas bajo la flauta, y un arpegio suelto con el laúd
      const dibujo = intro || fin ? [[0, a], [3, b], [6, d], [10, c], [12, b + 12]]
        : canto ? [[0, a], [2, c], [4, d], [6, b], [8, c], [10, d], [12, b + 12], [14, d]]
          : [[2, a], [4, c], [10, b], [14, c]];
      for (const [s, m] of dibujo) add('arpa', bar, s, 3, m, (s % 8 ? 0.55 : 0.75) + (canto || intro ? 0.15 : 0));
      // dum-tak: maqsum muy lento; en la entrada y al final, solo el pulso
      add('dum', bar, 0, 1, null, intro || fin ? 0.55 : 0.8);
      if (!intro && !fin) {
        add('dum', bar, 8, 1, null, 0.6);
        for (const [s, v] of [[2, 0.5], [6, 0.7], [12, 0.75]]) add('tak', bar, s, 1, null, v);
        if (bar % 4 === 3) for (const [s, v] of [[13, 0.4], [14, 0.55], [15, 0.4]]) add('tak', bar, s, 1, null, v);
        if (canto || bar >= 20) for (const s of [4, 12]) add('sonaja', bar, s, 1, null, 0.6);
      }
    });
    for (const [ins, part] of [['laud', OUD], ['ney', NEY]]) {
      for (const [bar, line] of Object.entries(part)) for (const [s, l, m, v] of line) add(ins, Number(bar), s, l, m, v);
    }
    return out;
  },
};
