// El Glaciar: obra propia. Mi mayor con la cuarta aumentada (la#) como brillo de hielo, 4/4 lento, 28 compases: preludio de
// arpa y campanillas sobre un mi quieto, tema A en la celesta, tema B de las cuerdas en do y sol mayor (la sombra de la
// montaña), regreso con coro y punto alto en el compás 23, y deshielo hasta el mi del principio.
// Motivo: sol# - si - re# (tercera que sube, sexta que cae), que vuelve un grado más abajo: fa# - la# - do#.
// Paso: la corchea, ocho por compás.
import { noise, saw, strike } from '../pieceSynth.js';

const BAR = 8;

/** Clases de nota de las tres voces de dentro. El bajo va aparte. */
const CHORDS = {
  E: [4, 8, 11], Eg: [4, 11, 4], Fs: [6, 10, 1], Csm: [1, 4, 8], A: [9, 1, 4], Am: [9, 0, 4], Am7: [7, 0, 4], Bs: [9, 4, 6], B7: [9, 3, 6],
  C: [0, 4, 7], G: [7, 11, 2], D: [2, 6, 9],
};
/** Por compás: [acorde, bajo] o [acorde, bajo, acorde desde el tercer tiempo]. `A` sobre fa# es fa# menor con séptima. */
export const HARMONY = [
  // preludio
  ['E', 40], ['Fs', 40], ['Am', 40], ['E', 40],
  // A: celesta
  ['E', 40], ['Fs', 40], ['Csm', 49], ['A', 45], ['A', 42], ['Eg', 44], ['A', 45, 'Am'], ['Bs', 47, 'B7'],
  // B: cuerdas; el bajo baja desde do y luego sube paso a paso hasta si
  ['C', 48], ['G', 47], ['Am7', 45], ['D', 42], ['G', 43], ['Eg', 44], ['A', 45], ['Bs', 47, 'B7'],
  // A': todos, y el deshielo
  ['E', 40], ['Fs', 46], ['Csm', 49], ['A', 45], ['A', 42], ['Eg', 44], ['Am', 45], ['Bs', 47, 'B7'],
];
/** Melodía por compás: [corchea, duración, nota midi]. */
export const MELODY = [
  [], [], [], [],
  [[0, 3, 80], [3, 1, 83], [4, 4, 75]], [[0, 3, 78], [3, 1, 82], [4, 4, 73]], [[0, 3, 76], [3, 1, 80], [4, 4, 85]], [[0, 2, 83], [2, 2, 81], [4, 3, 76]],
  [[0, 3, 81], [3, 1, 85], [4, 4, 76]], [[0, 3, 80], [3, 1, 76], [4, 3, 71]], [[0, 2, 73], [2, 2, 76], [4, 3, 81], [7, 1, 80]], [[0, 5, 78]],
  [[0, 4, 76], [4, 1, 74], [5, 1, 76], [6, 2, 79]], [[0, 6, 74], [6, 2, 71]], [[0, 4, 72], [4, 1, 71], [5, 1, 72], [6, 2, 76]], [[0, 5, 69], [6, 2, 74]],
  [[0, 4, 79], [4, 1, 78], [5, 1, 79], [6, 2, 83]], [[0, 4, 83], [4, 2, 80], [6, 2, 76]], [[0, 4, 85], [4, 1, 83], [5, 1, 81], [6, 2, 85]], [[0, 4, 83], [4, 2, 78], [6, 2, 81]],
  [[0, 3, 80], [3, 1, 83], [4, 4, 75]], [[0, 3, 78], [3, 1, 82], [4, 4, 85]], [[0, 3, 80], [3, 1, 85], [4, 4, 88]], [[0, 2, 87], [2, 2, 85], [4, 4, 81]],
  [[0, 3, 81], [3, 1, 85], [4, 4, 76]], [[0, 3, 80], [3, 1, 76], [4, 3, 71]], [[0, 3, 72], [3, 1, 76], [4, 4, 69]], [[0, 5, 71]],
];
/** Contracanto del violonchelo: se mueve mientras la celesta deja morir la nota larga. */
export const COUNTER = {
  8: [[0, 4, 57], [4, 2, 61], [6, 2, 64]], 9: [[0, 6, 59], [6, 2, 56]], 10: [[0, 4, 57], [4, 4, 60]], 11: [[0, 4, 59], [4, 4, 63]],
  20: [[0, 4, 59], [4, 2, 64], [6, 2, 63]], 21: [[0, 4, 61], [4, 4, 58]], 22: [[0, 4, 61], [4, 2, 64], [6, 2, 68]], 23: [[0, 4, 64], [4, 4, 61]],
  24: [[0, 4, 57], [4, 2, 61], [6, 2, 64]], 25: [[0, 6, 59], [6, 2, 56]], 26: [[0, 8, 57]], 27: [[0, 4, 54], [4, 4, 59]],
};
/** Campanillas: en los respiros, con ecos del motivo; nunca encima de una nota que empieza. */
const BELLS = [
  // el motivo entero, de lejos, antes de que lo cante la celesta
  [0, 1, 80, 1], [0, 4, 83, 0.75], [0, 5, 75, 0.95], [1, 1, 78, 1], [1, 4, 82, 0.75], [1, 5, 73, 0.95], [2, 1, 76, 1], [2, 4, 81, 0.75], [2, 5, 72, 0.95], [3, 1, 71, 0.8], [3, 4, 76, 0.6],
  [5, 6, 85, 0.4], [7, 7, 88, 0.35], [9, 7, 83, 0.4], [11, 5, 83, 0.4], [11, 6.5, 87, 0.35],
  [13, 3, 86, 0.4], [13, 4.5, 83, 0.35], [15, 3, 81, 0.4], [15, 4.5, 86, 0.35], [17, 2, 88, 0.35], [19, 5, 87, 0.35],
  [20, 6, 87, 0.45], [21, 6, 90, 0.4], [22, 6, 92, 0.4], [23, 6, 88, 0.4], [25, 7, 83, 0.35], [27, 5, 78, 0.4], [27, 6.5, 75, 0.35],
];
/** Intensidad de cada compás. */
const SWELL = [
  0.56, 0.6, 0.6, 0.56, 0.56, 0.58, 0.63, 0.6, 0.64, 0.64, 0.66, 0.6,
  0.66, 0.68, 0.68, 0.66, 0.72, 0.75, 0.79, 0.77, 0.8, 0.83, 0.88, 0.82, 0.74, 0.66, 0.6, 0.54,
];

/** La cuarta suspendida y su resolución se fijan a mano: mi baja a re# en la misma voz. */
const FIXED = { Bs: [54, 57, 64], B7: [54, 57, 63] };
/** Voces de dentro entre mi3 y sol4: las que menos se mueven, sin octavas ni quintas paralelas con el bajo. */
export function pads() {
  const out = [];
  let prev = [56, 59, 64], was = 40;
  const near = (pcs, bass) => {
    let best = null, cost = Infinity;
    const at = (pc) => [48, 60].map((o) => o + pc).filter((m) => m >= 52 && m <= 67);
    for (const a of at(pcs[0])) for (const b of at(pcs[1])) for (const c of at(pcs[2])) {
      const v = [a, b, c].sort((x, y) => x - y);
      let k = v.reduce((s, m, i) => s + Math.abs(m - prev[i]), 0) + (v[2] - v[0] > 12 ? 6 : 0) + Math.abs(v[1] - 59.5) * 0.3;
      if (bass !== was) for (let i = 0; i < 3; i++) if (v[i] !== prev[i] && (v[i] - bass) % 12 === (prev[i] - was) % 12 && [0, 7].includes((v[i] - bass) % 12)) k += 7;
      if (k < cost) { cost = k; best = v; }
    }
    return best;
  };
  HARMONY.forEach(([name, bass, then], bar) => {
    for (const [s, l, c] of then ? [[0, 4, name], [4, 4, then]] : [[0, 8, name]]) {
      out.push([bar, s, l, prev = FIXED[c] ?? near(CHORDS[c], bass)]);
      was = bass;
    }
  });
  return out;
}

function notes() {
  const out = [], add = (ins, bar, step, len, midi, vel) => out.push({ ins, step: bar * BAR + step, len, midi, vel });
  const chords = pads();
  for (const [bar, s, l, v] of chords) {
    const g = SWELL[bar];
    for (const m of v) add('cuerdas', bar, s, l, m, g * (bar < 4 ? 1.1 : 0.85));
    // coro: asoma al final de B y se retira antes del deshielo
    if (bar >= 18 && bar < 25) for (const m of v) add('coro', bar, s, l, m + (bar >= 20 && bar < 24 && m < 60 ? 12 : 0), g * (bar < 20 ? 0.45 : bar < 24 ? 0.72 : 0.45));
  }
  HARMONY.forEach(([, bass], bar) => {
    const g = SWELL[bar], partB = bar >= 12 && bar < 20, strings = partB || (bar >= 20 && bar < 24);
    add('bajo', bar, 0, 8, bass, 0.45 + 0.5 * g);
    // arpa: bajo y vaivén por las voces de dentro; en B ondula al revés para que el suelo cambie
    const first = chords.find(([b]) => b === bar)[3], last = chords.findLast(([b]) => b === bar)[3];
    const wave = partB ? [2, 0, 1, 2, 0, 2, 1, 0] : [0, 1, 2, 1, 3, 2, 1, 2];
    add('arpa', bar, 0, 4, bass < 44 ? bass + 12 : bass, 0.5 + 0.3 * g);
    wave.forEach((i, s) => {
      if (!s || (bar % 4 === 3 && s === 7)) return; // el final de frase respira
      const v = s < 4 ? first : last, m = i === 3 ? v[0] + 12 : v[i];
      add('arpa', bar, s + [0, 0.05, 0.02, 0.06, 0.03, 0.05, 0.02, 0.08][s], 4, m, [0, 0.42, 0.56, 0.4, 0.66, 0.44, 0.52, 0.38][s] * (0.55 + 0.5 * g));
    });
    for (const [s, l, m] of MELODY[bar]) {
      const v = (0.6 + 0.4 * g) * (s === 0 ? 0.95 : s === 4 ? 1 : 0.78);
      if (!partB) add('celesta', bar, s + (s === 4 ? 0.04 : 0), 6, m, v * (bar >= 26 ? 0.85 : 1));
      if (strings) add('violines', bar, s, l, partB ? m : m - 12, v * (partB ? 1 : 0.7));
    }
    // en B la celesta contesta con dos copos sueltos cuando la cuerda se detiene
    if (partB) {
      const [a, b, c] = first.map((m) => m + 12), d = last[0] + 12;
      for (const [s, m, v] of bar % 2 ? [[2, c, 0.42], [3, b, 0.36], [4, d < 72 ? d + 12 : d, 0.4]] : [[2, b, 0.4], [3, c, 0.36]]) add('celesta', bar, s, 6, m, v);
    }
    for (const [s, l, m] of COUNTER[bar] ?? []) add('chelo', bar, s, l, m, 0.45 + 0.4 * g);
  });
  for (const [bar, s, m, v] of BELLS) add('campanillas', bar, s, 6, m, v);
  // soplo de nieve en polvo que abre cada parte
  for (const [bar, v] of [[3, 0.5], [11, 0.6], [19, 1], [27, 0.45]]) add('nieve', bar, 4, 4, null, v);
  return out;
}

const AH = [[520, 3, 0.7], [980, 5, 0.36], [2400, 8, 0.07]];

export default {
  id: 'glaciar',
  title: 'El Glaciar',
  stepSeconds: 60 / 76 / 2,
  steps: HARMONY.length * BAR, // 88,4 s
  instruments: {
    // macillo blando sobre lámina: fundamental larga y un parcial alto muy corto, para que brille sin pinchar
    celesta: { voice: strike({ modes: [[1, 1, 0.95], [2, 0.2, 0.5], [3.98, 0.12, 0.16]], attack: 0.004, tail: 3.2, noise: 0.02 }), gain: 0.5, send: 0.35 },
    campanillas: { voice: strike({ modes: [[1, 1, 1.2], [2.76, 0.12, 0.3]], attack: 0.006, tail: 3.6 }), gain: 0.26, send: 0.6 },
    violines: { voice: saw({ detune: [-10, -3, 4, 11], attack: 0.14, release: 0.35, cut: 2100, bright: 400, bite: 0.3, vibrato: 0.004, vibRate: 5.4 }), gain: 0.6, send: 0.35 },
    chelo: { voice: saw({ detune: [-3, 3], attack: 0.14, release: 0.35, cut: 1300, bright: 300, bite: 0.25, vibrato: 0.004, vibRate: 5 }), gain: 0.26, send: 0.3 },
    cuerdas: { voice: saw({ detune: [-8, 7], attack: 0.45, release: 0.6, cut: 1050 }), gain: 0.2, send: 0.35 },
    coro: { voice: saw({ detune: [-12, -5, 6, 13], attack: 0.4, release: 0.6, vibrato: 0.004, vibRate: 4.8, formants: AH }), gain: 0.34, send: 0.5 },
    bajo: { voice: saw({ detune: [-3, 4], attack: 0.18, release: 0.4, cut: 560, bright: 150 }), gain: 0.24, send: 0.12 },
    arpa: { voice: strike({ modes: [[1, 1, 0.8], [2, 0.4, 0.45], [3, 0.18, 0.28], [4, 0.07, 0.15]], tail: 2.4, noise: 0.04 }), gain: 0.24, send: 0.32 },
    nieve: { voice: noise({ low: 1500, high: 5000, decay: 0.35, swell: true }), gain: 0.035, send: 0.5 },
  },
  notes,
};
