// Partitura de Islas en las Nubes: obra propia. Vals ligero en re mayor, 64 compases de 3/4: amanecer sobre el mar de
// nubes (8), tema (16), vuelo del piano desde si bemol (16), regreso a tres voces (16) y despedida (8).
// El motivo es un guiño (fa#-mi-fa#) que se deja caer al la y se posa en el si; luego trepa por grados, siempre igual.
// Solo instrumentos de golpe, púa y lengüeta (piano, arpa, vibráfono, celesta, pizzicato, acordeón): son los que por
// síntesis suenan naturales. Sin arcos: una cuerda frotada expuesta delata al ordenador.
// Unidad de tiempo: la corchea, seis por compás.
import { pipe, strike } from '../pieceSynth.js';

const BAR = 6, BARS = 64, BPM = 144;

/** Acordes: bajo, nota de cambio para el tercer tiempo y clases de altura del acompañamiento. */
export const CHORDS = {
  D: [38, 45, [2, 6, 9]], 'G/D': [38, 45, [7, 11, 2]], 'D/A': [45, 38, [2, 6, 9]], D7: [38, 42, [6, 0, 2]],
  Bm: [47, 42, [11, 2, 6]], B7: [47, 42, [3, 9, 11]], Em: [40, 47, [4, 7, 11]], Em7: [40, 47, [7, 11, 2]],
  A7: [45, 40, [1, 4, 7]], A9: [40, 45, [7, 11, 1]], 'F#m': [42, 49, [6, 9, 1]], G: [43, 38, [7, 11, 2]], 'Gmaj7': [43, 38, [11, 2, 6]],
  Gm: [43, 38, [7, 10, 2]], Gm6: [43, 38, [10, 2, 4]], Bb: [46, 41, [10, 2, 5]], 'Bbmaj7': [46, 41, [2, 5, 9]], C7: [48, 43, [4, 10, 0]],
  F: [41, 48, [5, 9, 0]], Dm: [38, 45, [2, 5, 9]],
};
export const HARMONY = [
  'D', 'G/D', 'D', 'G/D', 'D', 'G/D', 'A9', 'A7',
  'D', 'Bm', 'Em', 'A7', 'F#m', 'B7', 'Em', 'A7', 'D', 'D7', 'G', 'Gm', 'D/A', 'B7', 'A9', 'D',
  'Bb', 'Bbmaj7', 'Gm', 'C7', 'F', 'Dm', 'Gm', 'A7', 'G', 'Gmaj7', 'Em', 'A7', 'F#m', 'Bm', 'Em7', 'A7',
  'D', 'Bm', 'Em', 'A7', 'F#m', 'B7', 'Em', 'A7', 'D', 'D7', 'G', 'Gm', 'D/A', 'B7', 'A9', 'Bb',
  'Gm', 'Gm6', 'D/A', 'B7', 'Em', 'A9', 'D', 'A7',
];
/** Melodía por compás: [corchea, duración, midi]. */
export const MELODY = [
  // amanecer: la celesta ensaya el motivo
  [], [], [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 5, 71]],
  [[0, 2, 81], [2, 1, 79], [3, 1, 81], [4, 2, 74]], [[0, 5, 74]], [[0, 4, 76], [4, 2, 73]], [[0, 3, 69]],
  // tema: el guiño sube un peldaño cada vez
  [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 4, 71], [4, 2, 74]], [[0, 2, 79], [2, 1, 78], [3, 1, 79], [4, 2, 71]], [[0, 4, 73], [4, 2, 76]],
  [[0, 2, 81], [2, 1, 79], [3, 1, 81], [4, 2, 73]], [[0, 4, 75], [4, 2, 78]], [[0, 3, 79], [3, 1, 78], [4, 2, 76]], [[0, 4, 73]],
  [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 4, 72], [4, 2, 74]], [[0, 2, 83], [2, 1, 81], [3, 1, 83], [4, 2, 79]], [[0, 4, 82], [4, 2, 79]],
  [[0, 3, 81], [3, 1, 78], [4, 2, 74]], [[0, 3, 78], [3, 1, 76], [4, 2, 75]], [[0, 2, 76], [2, 2, 71], [4, 2, 73]], [[0, 4, 74]],
  // vuelo: notas largas, el cielo se abre
  [[0, 4, 74], [4, 2, 77]], [[0, 5.6, 81]], [[0, 4, 79], [4, 2, 77]], [[0, 5, 76]],
  [[0, 4, 72], [4, 2, 77]], [[0, 4, 81], [4, 2, 77]], [[0, 4, 82], [4, 1, 81], [5, 1, 79]], [[0, 5, 76]],
  [[0, 4, 71], [4, 2, 74]], [[0, 5.6, 78]], [[0, 4, 79], [4, 2, 83]], [[0, 4, 81], [4, 2, 79]],
  [[0, 2, 81], [2, 4, 85]], [[0, 4, 86], [4, 2, 83]], [[0, 3, 79], [3, 1, 81], [4, 2, 83]], [[0, 3, 81], [4, 1, 79], [5, 1, 76]],
  // regreso: mismo canto con adornos y otro final
  [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 3, 71], [3, 1, 73], [4, 2, 74]], [[0, 2, 79], [2, 1, 78], [3, 1, 79], [4, 2, 71]], [[0, 3, 73], [3, 1, 74], [4, 2, 76]],
  [[0, 2, 81], [2, 1, 79], [3, 1, 81], [4, 2, 73]], [[0, 3, 75], [3, 1, 76], [4, 2, 78]], [[0, 2, 79], [2, 1, 83], [3, 1, 79], [4, 2, 76]], [[0, 4, 73]],
  [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 4, 72], [4, 2, 74]], [[0, 2, 83], [2, 1, 81], [3, 1, 83], [4, 2, 86]], [[0, 4, 82], [4, 2, 79]],
  [[0, 3, 81], [3, 1, 78], [4, 2, 74]], [[0, 3, 78], [3, 1, 76], [4, 2, 75]], [[0, 2, 76], [2, 2, 71], [4, 2, 73]], [[0, 5, 74]],
  // despedida: el motivo se aleja, cada vez más bajo
  [[0, 2, 82], [2, 1, 81], [3, 1, 82], [4, 2, 74]], [[0, 4, 76], [4, 2, 79]], [[0, 2, 78], [2, 1, 76], [3, 1, 78], [4, 2, 69]], [[0, 4, 75], [4, 2, 78]],
  [[0, 3, 76], [3, 1, 74], [4, 2, 71]], [[0, 4, 73], [4, 2, 76]], [[0, 5.6, 74]], [],
];
/** Contracanto del regreso (vibráfono): una línea que desciende por semitonos bajo el tema. Una o dos notas por compás. */
export const COUNTER = [
  [66], [66], [64, 67], [67], [66, 69], [69], [67, 64], [64, 61], [62], [60], [59, 62], [58], [57, 62], [63], [61], [58, 65],
];

/** Acompañamiento de tres voces en 54-67: de todas las posiciones, la que menos se mueve desde la anterior. */
export function voicings() {
  let prev = [57, 62, 66];
  return HARMONY.map((name) => {
    let best = null, cost = Infinity;
    const [a, b, c] = CHORDS[name][2].map((pc) => [48, 60].map((o) => o + pc).filter((m) => m >= 54 && m <= 67));
    for (const x of a) for (const y of b) for (const z of c) {
      const v = [x, y, z].sort((p, q) => p - q), d = v.reduce((s, m, i) => s + Math.abs(m - prev[i]), 0) + Math.abs(v[1] - 61) * 0.2;
      if (d < cost) { cost = d; best = v; }
    }
    return (prev = best);
  });
}

/** Mano humana: un retraso de hasta 20 ms y un peso un poco distinto en cada nota, siempre los mismos. */
const human = (bar, step, midi) => { const x = Math.sin(bar * 12.9 + step * 78.2 + midi * 3.7) * 43758.5; return x - Math.floor(x); };

function notes() {
  const out = [], chords = voicings();
  HARMONY.forEach((name, bar) => {
    const [root, fifth] = CHORDS[name], chord = chords[bar], at = bar * BAR;
    const intro = bar < 8, theme = bar >= 8 && bar < 24, second = bar >= 16 && bar < 24, flight = bar >= 24 && bar < 40, back = bar >= 40 && bar < 56, bye = bar >= 56;
    const add = (ins, step, len, midi, vel) => {
      const h = human(bar, step, midi);
      out.push({ ins, step: at + step + h * 0.09, len, midi, vel: vel * (0.93 + h * 0.12) });
    };
    // cada frase de cuatro compases respira: crece hasta el tercero y cede
    const arc = [0.92, 0.96, 1.04, 0.95][bar % 4] * (bye ? 1 - (bar - 56) * 0.055 : 1);

    // contrabajo: el primer tiempo; uno de cada dos, un toque de cambio en el tercero
    add('bajo', 0, flight ? 4 : 2, root, (intro ? 0.55 : 0.82) * arc);
    if (name === 'A9') add('bajo', 4, 2, fifth, 0.6 * arc); // dominante: mi y luego la, contra el canto que baja
    else if (!intro && !bye && bar % 2) add('bajo', 4, 1, fifth, 0.42 * arc);
    if (bar === 7 || bar === 63) add('bajo', 4, 1, 40, 0.4);

    // chin-chin: el segundo tiempo llega un pelo antes y el tercero es más leve
    const comp = (intro ? 0.44 : flight ? 0.26 : back ? 0.42 : 0.38) * arc;
    if (flight) {
      // arpa en olas: sube en un compás y baja en el siguiente
      const wave = [chord[0], chord[1], chord[2], chord[0] + 12, chord[1] + 12, chord[2] + 12];
      (bar % 2 ? wave.reverse() : wave).forEach((m, s) => add('arpa', s, 3, m, (s ? 0.4 : 0.52) * arc));
    } else for (const [s, k] of [[1.92, 1], [4, 0.78]]) for (const m of chord) {
      if (!second) add('piano', s, 1, m, comp * k);
      if (second || back || (theme && s === 4)) add('pizz', s, 1, m, comp * k * (second ? 1.15 : 0.8));
    }

    // melodía
    MELODY[bar].forEach(([s, l, m]) => {
      const v = (s === 0 ? 0.92 : l === 1 ? 0.7 : 0.82) * arc;
      if (intro) add('celesta', s, l, m, v * 0.7);
      else if (flight) {
        // el piano canta en octavas y el vibráfono deja la nota flotando; en la segunda mitad se suma el acordeón, abajo
        add('canto', s, l, m, v * 0.8);
        add('canto', s, l, m - 12, v * 0.32);
        if (l > 1) add('vibrafono', s, l, m, v * 0.42);
        if (bar >= 32) add('acordeon', s, l, m - 12, v * 0.5);
      } else if (bye) {
        add('canto', s, l, m, v * 0.95);
        if (bar % 4 < 2 && bar < 62) add('celesta', s, l, m, v * 0.4);
      } else {
        if (theme && !second) add('canto', s, l, m, v);
        if (second || back) add('acordeon', s, l, m, v * 0.95);
        if (second) add('canto', s, l, m, v * 0.4);
        if (back) { add('canto', s, l, m, v * 0.9); if (bar >= 48) add('celesta', s, l, m + 12, v * 0.3); }
      }
    });

    // el acorde del vibráfono, apenas rozado, sostiene el aire; calla en la primera frase para que el piano cante solo
    if (!(theme && !second) && !(intro && bar < 4)) {
      const v = (flight ? 0.3 : back ? 0.24 : bye ? 0.34 : 0.26) * arc;
      chord.forEach((m, i) => add('vibrafono', i * 0.12, 5.6, m, v));
    }
    // contracanto en el regreso
    if (back) {
      const line = COUNTER[bar - 40], l = BAR / line.length;
      line.forEach((m, i) => add('vibrafono', i * l, l, m, 0.7 * arc));
    }

    // celesta y pizzicato: contestan solo cuando el canto descansa en una nota larga
    if (theme && !second && bar % 2) [chord[1], chord[2], chord[0] + 12].forEach((m, i) => add('pizz', 1 + i, 1, m + 12, 0.34 + i * 0.04));
    if (flight && (bar === 25 || bar === 27 || bar === 31 || bar === 33)) [0, 1, 2].forEach((i) => add('celesta', 2 + i, 2, chord[i] + 24, 0.32 - i * 0.04));
    if (back && (bar === 47 || bar === 55)) [0, 1, 2].forEach((i) => add('celesta', 2 + i, 2, chord[i] + 24, 0.36 - i * 0.04));
    if (bar === 23) [74, 78, 81].forEach((m, i) => add('celesta', 1 + i, 2, m + 12, 0.34));
    if (bar === 62) [78, 81, 86].forEach((m, i) => add('celesta', 2 + i, 2, m, 0.34 - i * 0.03));
  });
  return out;
}

/**
 * Piano: ocho parciales algo desafinados hacia arriba, como en una cuerda rígida; los graves duran más que los agudos y cada
 * nota se apaga en dos tiempos (golpe rápido y cola larga). Los signos alternos reparten los picos del ataque.
 */
const piano = ({ ring, hold, bright }) => (n) => {
  const long = ring * (262 / n.f) ** 0.45, modes = [];
  for (let h = 1; h <= 8; h++) {
    const amp = (h % 4 < 2 ? 1 : -1) * h ** -1.15 * Math.exp((-(h - 1) * n.f) / bright), ratio = h * Math.sqrt(1 + 0.0004 * h * h);
    modes.push([ratio, amp * 0.75, (long * 0.42) / h ** 0.6], [ratio * 1.0006, amp * 0.38, (long * 1.5) / h ** 0.7]);
  }
  return strike({ modes, attack: 0.003, tail: 3.2, hold, noise: 0.07, noiseDecay: 0.007 })(n);
};

// `canto` es la mano derecha del piano, con pedal; `piano`, la izquierda, corta.
const instruments = {
  canto: { gain: 0.4, send: 0.3, voice: piano({ ring: 1.15, hold: 0.45, bright: 2600 }) },
  piano: { gain: 0.36, send: 0.26, voice: piano({ ring: 0.8, hold: 0.14, bright: 1900 }) },
  arpa: { gain: 0.34, send: 0.4, voice: strike({ modes: [[1, 1, 0.7], [2.001, 0.42, 0.42], [3.004, -0.24, 0.26], [4.01, -0.1, 0.16], [5.02, 0.05, 0.1]], attack: 0.002, tail: 2.2, noise: 0.03, noiseDecay: 0.004 }) },
  // lámina de metal: casi solo la fundamental y su cuarta octava; el motor de aspas la hace latir despacio
  vibrafono: { gain: 0.3, send: 0.45, voice: strike({ modes: [[1, 1, 1.5], [3.98, 0.16, 0.45], [9.9, 0.03, 0.08]], attack: 0.004, hold: 0.5, tremolo: 0.28, tremRate: 4.1 }) },
  acordeon: { gain: 0.8, send: 0.26, voice: pipe({ harmonics: [1, 0.62, 0.5, 0.3, 0.22, 0.12, 0.08], attack: 0.05, release: 0.12, detune: [-7, 0, 6], breath: 0.02, tremolo: 0.07, tremRate: 4.6 }) },
  pizz: { gain: 0.42, send: 0.3, voice: strike({ modes: [[1, 1, 0.17], [2, 0.5, 0.1], [3, 0.26, 0.07], [4, 0.12, 0.05]], attack: 0.003, noise: 0.07 }) },
  bajo: { gain: 0.36, send: 0.14, voice: strike({ modes: [[1, 0.8, 0.45], [2, 0.8, 0.34], [3, -0.5, 0.24], [4, -0.3, 0.16], [5, 0.16, 0.1]], attack: 0.006, hold: 0.16, noise: 0.08, noiseDecay: 0.012 }) },
  celesta: { gain: 0.4, send: 0.5, voice: strike({ modes: [[1, 1, 0.6], [2.76, 0.16, 0.22], [5.4, 0.05, 0.08]], attack: 0.003, tail: 2, noise: 0.02 }) },
};

export default { id: 'nubes', title: 'Islas en las Nubes', stepSeconds: 60 / BPM / 2, steps: BARS * BAR, instruments, notes };
