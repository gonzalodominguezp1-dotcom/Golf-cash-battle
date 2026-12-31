// Partitura de La Mansión Encantada: obra propia. Vals burlón en re menor, 64 compases de 3/4: pasos en el cementerio (8),
// tema (16), el salón del órgano (16), los huesos que bailan (8) y regreso adornado (16).
// El motivo se burla con una tercera menor (fa-re-fa), tropieza en un tritono (re-sol#) y cae de pie en el la.
// Unidad de tiempo: la corchea, seis por compás.
import { drum, pipe, saw, strike } from '../pieceSynth.js';

const BAR = 6, BARS = 64, BPM = 160;

/** Acordes: bajo, quinta (o nota de cambio) para los compases repetidos y clases de altura del acompañamiento. */
export const CHORDS = {
  Dm: [38, 45, [2, 5, 9]], Gm: [43, 38, [7, 10, 2]], A7: [45, 40, [1, 4, 7]], Bb7: [46, 41, [10, 2, 8]], Eb7: [39, 46, [7, 10, 1]],
  D7: [38, 45, [6, 9, 0]], Eo: [40, 46, [7, 10, 2]], F: [41, 48, [5, 9, 0]], Db: [37, 44, [1, 5, 8]], C7: [48, 43, [4, 7, 10]],
  Am: [45, 40, [9, 0, 4]], Eb: [39, 46, [3, 7, 10]], Go: [44, 38, [11, 2, 5]],
};
export const HARMONY = [
  'Dm', 'Bb7', 'A7', 'A7', 'Gm', 'Eb7', 'A7', 'A7',
  'Dm', 'Bb7', 'A7', 'A7', 'Gm', 'Eb7', 'Dm', 'A7', 'Dm', 'Bb7', 'A7', 'D7', 'Gm', 'Eo', 'A7', 'Dm',
  'F', 'Db', 'F', 'C7', 'F', 'Db', 'Gm', 'C7', 'Am', 'F', 'Gm', 'Eb', 'Eo', 'A7', 'A7', 'A7',
  'Dm', 'Go', 'A7', 'A7', 'Gm', 'D7', 'A7', 'A7',
  'Dm', 'Bb7', 'A7', 'A7', 'Gm', 'Eb7', 'Dm', 'A7', 'Dm', 'Bb7', 'A7', 'D7', 'Gm', 'Eo', 'A7', 'Dm',
];
/** Melodía por compás: [corchea, duración, midi]. */
export const MELODY = [
  // el cementerio: el motivo asoma y se esconde
  [[0, 3, 77], [3, 1, 74], [4, 1, 77]], [[0, 1, 74], [2, 4, 68]], [[0, 5, 69]], [],
  [[0, 3, 79], [3, 1, 74], [4, 1, 79]], [[0, 1, 79], [2, 4, 73]], [[0, 5, 76]], [[3, 1, 69], [4, 1, 73], [5, 1, 76]],
  // tema
  [[0, 3, 77], [3, 1, 74], [4, 2, 77]], [[0, 1, 74], [2, 4, 68]], [[0, 3, 69]], [[2, 1, 73], [3, 1, 76], [4, 2, 79]],
  [[0, 3, 79], [3, 1, 74], [4, 2, 79]], [[0, 1, 79], [2, 4, 73]], [[0, 2, 74], [2, 2, 77], [4, 2, 81]], [[0, 2, 76], [5, 1, 76]],
  [[0, 3, 77], [3, 1, 74], [4, 2, 77]], [[0, 1, 74], [2, 4, 68]], [[0, 3, 69]], [[2, 2, 69], [4, 2, 72]],
  [[0, 3, 70], [3, 1, 74], [4, 2, 79]], [[0, 3, 82], [3, 1, 81], [4, 2, 79]], [[0, 2, 77], [2, 2, 76], [4, 2, 73]], [[0, 1, 74]],
  // el salón: canto largo que cambia de luz (la bemol, la natural)
  [[0, 4, 72], [4, 2, 77]], [[0, 6, 80]], [[0, 4, 81], [4, 2, 79]], [[0, 5, 76]],
  [[0, 4, 72], [4, 2, 77]], [[0, 4, 80], [4, 2, 77]], [[0, 3, 79], [3, 1, 77], [4, 2, 74]], [[0, 5, 76]],
  [[0, 4, 76], [4, 2, 81]], [[0, 6, 84]], [[0, 3, 82], [3, 1, 81], [4, 2, 79]], [[0, 4, 79], [4, 2, 75]],
  [[0, 4, 74], [4, 2, 79]], [[0, 2, 77], [2, 2, 76], [4, 2, 73]], [[0, 6, 69]], [[0, 1, 69]],
  // los huesos: pregunta y silencio
  [[0, 1, 74], [1, 1, 77], [2, 1, 81], [4, 1, 80]], [[0, 1, 77], [2, 1, 74]], [[0, 1, 73], [1, 1, 76], [2, 1, 79], [4, 1, 78]], [[0, 1, 76], [2, 1, 73]],
  [[0, 1, 74], [1, 1, 79], [2, 1, 82], [4, 1, 81]], [[0, 1, 78], [2, 1, 81], [4, 1, 84]], [[0, 1, 82], [1, 1, 79], [2, 1, 76], [3, 1, 79], [4, 1, 76], [5, 1, 73]], [[0, 1, 69], [3, 1, 69], [4, 1, 73], [5, 1, 76]],
  // regreso adornado
  [[0, 3, 77], [3, 1, 74], [4, 2, 77]], [[0, 1, 74], [2, 4, 68]], [[0, 2, 69], [3, 1, 69], [4, 1, 70], [5, 1, 71]], [[0, 1, 73], [2, 1, 73], [3, 1, 76], [4, 2, 79]],
  [[0, 3, 79], [3, 1, 74], [4, 2, 79]], [[0, 1, 79], [2, 4, 73]], [[0, 1, 74], [1, 1, 76], [2, 2, 77], [4, 2, 81]], [[0, 2, 76], [5, 1, 76]],
  [[0, 3, 77], [3, 1, 74], [4, 2, 77]], [[0, 1, 74], [2, 4, 68]], [[0, 3, 69]], [[2, 1, 69], [3, 1, 72], [4, 1, 74], [5, 1, 78]],
  [[0, 3, 79], [3, 1, 82], [4, 2, 86]], [[0, 3, 86], [3, 1, 84], [4, 2, 82]], [[0, 2, 77], [2, 2, 76], [4, 2, 73]], [[0, 1, 74]],
];
/** Voz grave de cuerda que contesta en el regreso: una nota por compás (0: calla). */
const COUNTER = [62, 62, 61, 0, 58, 61, 62, 61, 65, 65, 64, 60, 62, 58, 57, 0];
/** Compases donde la banda se para de golpe y solo contestan los huesos. */
const STOPS = new Set([18, 23, 58, 63]);

/** Acompañamiento de tres voces en 53-66: de todas las posiciones, la que menos se mueve desde la anterior. */
export function voicings() {
  let prev = [57, 62, 65];
  return HARMONY.map((name) => {
    let best = null, cost = Infinity;
    const [a, b, c] = CHORDS[name][2].map((pc) => [48, 60].map((o) => o + pc).filter((m) => m >= 53 && m <= 66));
    for (const x of a) for (const y of b) for (const z of c) {
      const v = [x, y, z].sort((p, q) => p - q), d = v.reduce((s, m, i) => s + Math.abs(m - prev[i]), 0) + Math.abs(v[1] - 61) * 0.2;
      if (d < cost) { cost = d; best = v; }
    }
    return (prev = best);
  });
}

function notes() {
  const out = [], chords = voicings();
  HARMONY.forEach((name, bar) => {
    const [root, fifth] = CHORDS[name], at = bar * BAR, chord = chords[bar];
    const intro = bar < 8, hall = bar >= 24 && bar < 40, bones = bar >= 40 && bar < 48, back = bar >= 48, stop = STOPS.has(bar);
    const add = (ins, step, len, midi, vel) => out.push({ ins, step: at + step, len, midi, vel });
    const knock = (step, vel, low = false) => add(low ? 'maderaGrave' : 'madera', step, 1, null, vel);

    // bajo: primer tiempo, y un paso cromático hacia el acorde siguiente al cerrar cada par de compases
    const next = CHORDS[HARMONY[(bar + 1) % BARS]][0];
    if (bar === 39 || bar === 47) add('bajo', 0, 1, 45, 0.75);
    else if (bar === 46) [40, 41, 42, 43, 44, 45].forEach((m, s) => add('bajo', s, 1, m, 0.36 + s * 0.05));
    else {
      add('bajo', 0, 2, bar && HARMONY[bar - 1] === name ? fifth : root, intro ? 0.7 : 0.85);
      if (intro && !(bar % 2)) add('bajo', 4, 1, fifth, 0.45);
      if (!intro && !stop && !bones && bar % 2) add('bajo', 4, 1, next + (next > root ? -1 : 1), 0.5);
    }

    // pum-chin-chin: el segundo tiempo, un pelo antes, como en los valses de salón
    if (!stop && bar !== 39 && bar < 46 || back && !stop) {
      const v = intro ? 0.3 : hall ? 0.34 : bones ? 0.4 : 0.46;
      for (const m of chord) {
        if (!bones) add('pizz', 1.9, 1, m, v);
        if (!bones || bar % 2) add('pizz', 4, 1, m, v * (bones ? 1 : 0.8));
      }
    }

    // melodía
    MELODY[bar].forEach(([s, l, m], i) => {
      const v = s === 0 ? 0.92 : s === 2 && l === 4 ? 1 : l === 1 ? 0.7 : 0.82; // el tropiezo se acentúa
      if (intro) add('celesta', s, l, m, v * 0.62);
      else if (hall) {
        add('organo', s, l, m, v * (bar < 32 ? 0.8 : 0.95));
        add('cuerdas', s, l, m - 12, v * (bar < 32 ? 0.4 : 0.6));
      } else if (bones) {
        add('xilofono', s, l, m, v);
        if (bar >= 44) add('clavecin', s, l, m, v * 0.7);
      } else {
        // mordente de clavecín en el regreso
        if (back && s === 0 && l === 3) { add('clavecin', 0, 0.35, m, v * 0.75); add('clavecin', 0.35, 0.35, m + (m === 77 ? 2 : m === 79 ? 3 : 1), v * 0.6); add('clavecin', 0.7, 2.3, m, v); }
        else add('clavecin', s, l, m, v);
        if (back) add('xilofono', s, l, m, v * 0.55);
        else if (l > 1) add('pizz', s, 1, m - 12, v * 0.4);
      }
    });

    // órgano de fondo: acorde tenido en el salón, y un soplo en el cementerio
    if (hall && bar < 39) for (const m of chord) add('fondo', 0, bar === 38 ? 5.5 : 5.8, m, bar === 38 ? 0.6 : 0.42);
    if (intro && bar < 7) for (const m of chord.slice(0, 2)) add('fondo', 0, 6, m, 0.26);
    if (bar === 39 || bar === 47) for (const m of chord) { add('fondo', 0, 0.8, m, 0.6); add('pizz', 0, 1, m, 0.45); }
    // cuerda que contesta
    if (back && COUNTER[bar - 48]) add('cuerdas', 0, 5.6, COUNTER[bar - 48], 0.42);

    // celesta: polvo de luna sobre las notas largas del salón, y respuestas en los huecos
    if (hall && bar % 2 && bar < 38) [chord[0], chord[1], chord[2]].forEach((m, i) => add('celesta', 2 + i, 2, m + 24, 0.34 - i * 0.04));
    if (bar === 39) [[2, 81], [3, 80], [4, 81]].forEach(([s, m]) => add('celesta', s, 1, m, 0.6));
    if (bar === 3) [[2, 81], [4, 85]].forEach(([s, m]) => add('celesta', s, 1, m, 0.45));
    if (bar === 10 || bar === 50) add('celesta', 4, 1, 85, 0.4);

    // golpes de madera y huesos
    if (intro && bar % 2) knock(4, 0.4, true);
    if (stop) { knock(2, 0.8); knock(3, 0.6); knock(4, 0.95, true); }
    if (bones && !(bar % 2) && bar < 46) knock(5, 0.55, true);
    if (bones && bar % 2 && bar < 45) { knock(3, 0.7); knock(4, 0.5); knock(5, 0.8, true); }
    if (back && !stop) { knock(0, 0.2, true); knock(4, 0.3); }
  });
  return out;
}

// Los signos alternos en `modes` reparten los picos del ataque: misma fuerza, menos golpe.
const instruments = {
  clavecin: { gain: 0.31, send: 0.2, voice: strike({ modes: [[1, 0.6, 0.5], [2, 0.75, 0.42], [3, -0.55, 0.34], [4, -0.42, 0.26], [5, 0.3, 0.2], [6, -0.2, 0.14], [8, 0.1, 0.09]], attack: 0.001, hold: 0.07, noise: 0.18, noiseDecay: 0.004 }) },
  xilofono: { gain: 0.46, send: 0.22, voice: strike({ modes: [[1, 1, 0.13], [3, 0.4, 0.05], [6.1, 0.14, 0.02]], noise: 0.2, noiseDecay: 0.004 }) },
  celesta: { gain: 0.38, send: 0.45, voice: strike({ modes: [[1, 1, 0.55], [2, 0.18, 0.3], [4, 0.2, 0.12]], noise: 0.03 }) },
  organo: { gain: 0.6, send: 0.4, voice: pipe({ harmonics: [1, 0.7, 0.4, 0.4, 0.1, 0.22, 0, 0.14], attack: 0.03, release: 0.12, detune: [-4, 4], vibrato: 0.004, vibRate: 5.8, late: 0.1, breath: 0.02, tremolo: 0.16, tremRate: 5.8 }) },
  fondo: { gain: 0.24, send: 0.5, voice: pipe({ harmonics: [1, 0.45, 0.2, 0.18, 0, 0.08], attack: 0.05, release: 0.18, detune: [-5, 5], breath: 0.03 }) },
  cuerdas: { gain: 0.36, send: 0.4, voice: saw({ detune: [-9, 0, 8], attack: 0.09, release: 0.22, cut: 1300, vibrato: 0.005 }) },
  pizz: { gain: 0.42, send: 0.25, voice: strike({ modes: [[1, 1, 0.16], [2, 0.5, 0.1], [3, 0.28, 0.07], [4, 0.14, 0.05]], attack: 0.003, noise: 0.08 }) },
  bajo: { gain: 0.34, send: 0.12, voice: strike({ modes: [[1, 0.8, 0.42], [2, 0.8, 0.32], [3, -0.55, 0.22], [4, -0.34, 0.15], [5, 0.2, 0.1]], attack: 0.004, hold: 0.14, noise: 0.1, noiseDecay: 0.012 }) },
  madera: { gain: 0.6, send: 0.3, voice: drum({ high: 1250, low: 1120, glide: 0.01, decay: 0.022, click: 0.5, clickDecay: 0.006 }) },
  maderaGrave: { gain: 0.6, send: 0.3, voice: drum({ high: 800, low: 700, glide: 0.01, decay: 0.03, click: 0.4, clickDecay: 0.007 }) },
};

export default { id: 'mansion', title: 'La Mansión Encantada', stepSeconds: 60 / BPM / 2, steps: BARS * BAR, instruments, notes };
