// La Estación Orbital: obra propia. Mi mayor con luz lidia, 4/4 a 72, 24 compases: ingravidez (2), tema A (8),
// crescendo de órgano con el bajo subiendo paso a paso (8) y regreso (6). El último acorde se queda a un tono de resolver
// y el primero lo resuelve: por ahí se cierra el bucle.
import { noise, pipe, saw, strike } from '../pieceSynth.js';

const BAR = 16; // semicorcheas
/** Por compás (o medio compás): [compás, paso, duración, bajo, colchón de grave a agudo]. Cada voz se mueve lo mínimo. */
const HARMONY = [
  [0, 0, 16, 40, [56, 59, 64, 66]], [1, 0, 16, 40, [57, 61, 64, 66]],
  [2, 0, 16, 40, [56, 59, 64, 66]], [3, 0, 16, 37, [56, 59, 61, 64]], [4, 0, 16, 45, [57, 59, 61, 64]], [5, 0, 16, 44, [56, 59, 64, 64]],
  [6, 0, 16, 42, [57, 61, 64, 66]], [7, 0, 16, 45, [57, 61, 64, 68]], [8, 0, 16, 47, [59, 64, 66, 66]], [9, 0, 16, 35, [59, 63, 66, 66]],
  [10, 0, 16, 37, [56, 61, 64, 68]], [11, 0, 16, 39, [59, 63, 66, 66]], [12, 0, 16, 40, [59, 64, 68, 68]], [13, 0, 16, 42, [58, 61, 66, 70]],
  [14, 0, 16, 45, [57, 61, 64, 69]], [15, 0, 16, 48, [60, 64, 67, 72]], [16, 0, 16, 50, [62, 66, 69, 74]],
  [17, 0, 8, 47, [59, 64, 66, 71]], [17, 8, 8, 35, [59, 63, 66, 71]],
  [18, 0, 16, 40, [59, 64, 66, 68]], [19, 0, 16, 37, [59, 61, 64, 68]], [20, 0, 16, 45, [57, 61, 64, 69]], [21, 0, 16, 45, [57, 60, 64, 66]],
  [22, 0, 16, 47, [56, 59, 64, 66]], [23, 0, 16, 35, [57, 59, 64, 66]],
];
/** Melodía: [paso, duración, midi, acento]. Motivo: sol#–si y salto a fa#, que descansa en mi. */
const MELODY = {
  2: [[0, 6, 68, 0.8], [6, 2, 71, 0.65], [8, 6, 78, 0.95], [14, 2, 76, 0.7]],
  3: [[0, 9, 76, 0.8], [12, 4, 73, 0.6]],
  4: [[0, 6, 73, 0.8], [6, 2, 76, 0.65], [8, 6, 83, 0.95], [14, 2, 81, 0.75]],
  5: [[0, 10, 80, 0.85]],
  6: [[0, 4, 81, 0.9], [4, 4, 80, 0.75], [8, 6, 76, 0.8], [14, 2, 73, 0.6]],
  7: [[0, 6, 76, 0.85], [6, 2, 73, 0.6], [8, 4, 75, 0.75], [12, 4, 73, 0.65]],
  8: [[0, 6, 76, 0.8], [6, 2, 71, 0.6], [8, 8, 78, 0.85]],
  9: [[0, 11, 75, 0.75]],
  10: [[0, 4, 73, 0.7], [4, 4, 76, 0.7], [8, 8, 80, 0.8]],
  11: [[0, 6, 78, 0.8], [6, 2, 75, 0.65], [8, 6, 71, 0.75]],
  12: [[0, 4, 76, 0.8], [4, 4, 80, 0.8], [8, 8, 83, 0.9]],
  13: [[0, 6, 82, 0.9], [6, 2, 80, 0.75], [8, 6, 78, 0.85]],
  14: [[0, 6, 81, 0.95], [6, 2, 83, 0.85], [8, 8, 85, 1]],
  15: [[0, 10, 88, 1.1], [10, 2, 86, 0.95], [12, 4, 84, 0.95]],
  16: [[0, 6, 86, 1.05], [6, 2, 81, 0.85], [8, 8, 78, 0.9]],
  17: [[0, 8, 76, 0.8], [8, 6, 75, 0.7]],
  18: [[0, 6, 68, 0.75], [6, 2, 71, 0.6], [8, 6, 78, 0.85], [14, 2, 76, 0.65]],
  19: [[0, 6, 76, 0.75], [6, 2, 80, 0.65], [8, 6, 85, 0.85], [14, 2, 83, 0.7]],
  20: [[0, 4, 83, 0.8], [4, 8, 81, 0.75], [12, 4, 76, 0.6]],
  21: [[0, 4, 78, 0.75], [4, 4, 76, 0.65], [8, 8, 72, 0.7]],
  22: [[0, 6, 71, 0.65], [6, 2, 76, 0.55], [8, 8, 80, 0.7]],
  23: [[0, 11, 78, 0.6]],
};
/** Destellos de cristal: anuncian el motivo antes de que entre y contestan en los silencios. */
const GLASS = [
  [0, 0, 80, 0.5], [0, 6, 83, 0.4], [0, 8, 90, 0.6], [1, 0, 88, 0.5], [1, 10, 85, 0.35],
  [3, 10, 83, 0.35], [5, 12, 83, 0.4], [5, 14, 88, 0.35], [9, 12, 83, 0.35], [9, 14, 87, 0.35], [17, 14, 83, 0.4],
  [18, 0, 80, 0.4], [18, 6, 83, 0.35], [18, 8, 90, 0.45], [20, 14, 85, 0.35], [21, 14, 84, 0.35], [23, 12, 81, 0.35], [23, 14, 83, 0.35],
];
/** Cuánto suena el órgano: un velo en los extremos y el crescendo del centro. En el tema A calla. */
const SWELL = { 0: 0.2, 1: 0.18, 10: 0.3, 11: 0.38, 12: 0.48, 13: 0.6, 14: 0.75, 15: 1, 16: 0.95, 17: 0.6, 18: 0.36, 19: 0.28, 20: 0.22, 21: 0.2, 22: 0.18, 23: 0.18 };

export default {
  id: 'orbital',
  title: 'La Estación Orbital',
  stepSeconds: 60 / 72 / 4,
  steps: 24 * BAR, // 80 s
  echo: { steps: 3, feedback: 0.42 },
  instruments: {
    melodia: { voice: saw({ detune: [-8, 0, 7], attack: 0.09, release: 0.35, cut: 1900, bright: 900, bite: 0.5, vibrato: 0.005, vibRate: 4.8 }), gain: 0.5, send: 0.35, echo: 0.16 },
    colchon: { voice: saw({ detune: [-11, 9], attack: 0.7, release: 0.9, cut: 750 }), gain: 0.075, send: 0.5 },
    organo: { voice: pipe({ harmonics: [1, 0.7, 0.35, 0.5, 0.08, 0.2, 0, 0.22], attack: 0.3, release: 0.5, detune: [-3, 3] }), gain: 0.21, send: 0.6 },
    arpegio: { voice: strike({ modes: [[1, 1, 0.3], [2, 0.35, 0.16], [3, 0.14, 0.08]], attack: 0.006, tail: 0.9 }), gain: 0.16, send: 0.3, echo: 0.6 },
    cristal: { voice: strike({ modes: [[1, 1, 0.9], [2.01, 0.25, 0.5], [3.9, 0.08, 0.2]], attack: 0.008, tail: 2.6 }), gain: 0.2, send: 0.6, echo: 0.5 },
    bajo: { voice: saw({ detune: [-5, 5], attack: 0.06, release: 0.3, cut: 760, bright: 300, bite: 0.3 }), gain: 0.23, send: 0.12 },
    reloj: { voice: noise({ low: 1300, high: 4200, decay: 0.014 }), gain: 0.6, send: 0.3 },
  },
  notes() {
    const out = [];
    const add = (ins, bar, step, len, midi, vel) => out.push({ ins, step: bar * BAR + step, len, midi, vel });
    for (const [bar, at, len, bass, pad] of HARMONY) {
      const organ = SWELL[bar] ?? 0, tones = [...new Set(pad)];
      for (const m of tones) add('colchon', bar, at, len, m, 0.8);
      if (organ) {
        for (const m of tones) add('organo', bar, at, len, m, organ);
        if (bar >= 13 && bar <= 17) add('organo', bar, at, len, bass, organ); // pedal
        if (bar >= 14 && bar <= 16) for (const m of tones.slice(-2)) add('organo', bar, at, len, m + 12, organ * 0.4); // registro agudo
      }
      // bajo: apoyo largo y recuerdo en la última negra; en el crescendo late con cada blanca
      const push = 0.75 + organ * 0.3;
      if (len < BAR || organ >= 0.45) for (let s = at; s < at + len; s += 8) add('bajo', bar, s, 8, bass, push * (s % BAR ? 0.8 : 1));
      else { add('bajo', bar, at, 12, bass, bar < 2 ? 0.5 : push); if (bar >= 2) add('bajo', bar, 12, 4, bass, push * 0.6); }
      // arpegio en corcheas, abierto y quebrado; se aparta al empezar el regreso y dobla el paso en la cima
      const [a, b] = tones, c = tones[2], d = tones.at(-1), shape = [a, c, b + 12, d, c + 12, b + 12, d, c];
      const gap = bar >= 14 && bar <= 16 ? 1 : 2;
      for (let s = at, i = 0; s < at + len; s += gap, i++) {
        if (bar === 18 && s % 4) continue;
        add('arpegio', bar, s, 2, shape[i % 8] + (gap === 1 && i > 7 ? 12 : 0), (s % 8 === 0 ? 0.6 : s % 4 ? 0.36 : 0.45) + organ * 0.15);
      }
    }
    // la melodía se guarda algo en el tema y en el regreso para que el centro crezca
    for (const [bar, line] of Object.entries(MELODY)) for (const [s, l, m, v] of line) add('melodia', Number(bar), s, l, m, v * (bar < 10 ? 0.86 : bar > 17 ? 0.92 : 1));
    for (const [bar, s, m, v] of GLASS) add('cristal', bar, s, 4, m, v);
    // reloj: tic y tac por negras; calla en el compás 18, justo tras la cima
    for (let bar = 0; bar < 24; bar++) if (bar !== 17) for (let s = 0; s < BAR; s += 4) add('reloj', bar, s, 1, null, s % 8 ? 0.45 : 0.75);
    return out;
  },
};
