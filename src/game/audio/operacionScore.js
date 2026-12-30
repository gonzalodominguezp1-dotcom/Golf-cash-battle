// Partitura de La Gran Operación: obra propia, escrita para este hoyo. Comedia de puntillas en mi menor, 4/4 a 100 con
// corcheas atresilladas, veinticuatro compases (A 8 · B 8 en sol mayor · A' 8). No cita ninguna melodía conocida.
// Tonos elegidos por el monitor: su pitido (990 Hz) es un si, que encaja en casi todos los acordes.
// Unidad de tiempo: el tercio de negra, doce por compás.

export const STEPS_PER_BAR = 12;
export const BARS = 24;
export const BPM = 100;
export const STEP_SECONDS = 60 / BPM / 3;
export const LOOP_STEPS = BARS * STEPS_PER_BAR;
export const LOOP_SECONDS = (BARS * 4 * 60) / BPM; // 57,6 s
export const loopFrames = (rate) => Math.round(LOOP_SECONDS * rate);

/** Acorde: bajo del primer y del tercer tiempo, y notas del contratiempo (midi). */
const CHORDS = {
  Em: [40, 47, [55, 59, 64]], G: [43, 50, [55, 59, 62]], Am: [45, 40, [57, 60, 64]], C: [48, 43, [55, 60, 64]],
  D7: [50, 45, [54, 60, 62]], A7: [45, 49, [55, 61, 64]], B7: [47, 42, [57, 59, 63]],
};
export const HARMONY = [
  'Em', 'Em', 'Am', 'B7', 'Em', 'C', 'B7', 'Em',
  'G', 'G', 'D7', 'G', 'C', 'G', 'A7', 'B7',
  'Em', 'Em', 'Am', 'B7', 'C', 'B7', 'Em', 'Em',
];
/** Canto de marimba por compás: [tercio, nota]. */
export const MELODY = [
  [[0, 71], [2, 70], [3, 71], [6, 67], [9, 64]], [], [[0, 72], [2, 71], [3, 72], [6, 69], [9, 64]], [[0, 66], [2, 69], [3, 71], [5, 69], [6, 66], [9, 63]],
  [[0, 64], [3, 67], [5, 71], [6, 76], [9, 71]], [[0, 72], [2, 71], [3, 67], [6, 64], [8, 67], [9, 72]], [[0, 71], [2, 69], [3, 66], [6, 69], [8, 66], [9, 63]], [[0, 64], [6, 64]],
  [[0, 74], [3, 71], [5, 74], [6, 79], [9, 74]], [[2, 74], [3, 71], [6, 67]], [[0, 72], [3, 69], [5, 72], [6, 78], [9, 72]], [[2, 72], [3, 71], [6, 67]],
  [[0, 76], [2, 75], [3, 76], [6, 72], [9, 67]], [[0, 74], [2, 73], [3, 74], [6, 71], [9, 67]], [[0, 73], [3, 69], [5, 73], [6, 76], [9, 73]], [[0, 75], [3, 71], [6, 69], [9, 66]],
  [[0, 71], [2, 70], [3, 71], [6, 67], [9, 64]], [], [[0, 72], [2, 71], [3, 72], [6, 69], [9, 64]], [[0, 66], [2, 69], [3, 71], [5, 69], [6, 66], [9, 63]],
  [[0, 64], [3, 67], [5, 72], [6, 76], [9, 72]], [[0, 75], [2, 76], [3, 75], [6, 71], [9, 69]], [[0, 67], [3, 66], [6, 64]], [],
];
/** Respuestas del fagot, el cirujano patoso: compás -> [tercio, duración, nota]. */
export const FAGOT = {
  1: [[0, 1.5, 52], [3, 1.5, 55], [5, 0.8, 54], [6, 2.5, 52]], 7: [[8, 0.8, 47], [9, 2, 52]],
  9: [[8, 0.8, 50], [9, 2, 55]], 11: [[8, 0.8, 54], [9, 2, 55]], 15: [[3, 1.2, 47], [6, 1.2, 51], [9, 2, 54]],
  17: [[0, 1.5, 52], [3, 1.5, 55], [5, 0.8, 58], [6, 2.5, 59]], 23: [[3, 1.5, 47], [5, 0.8, 46], [6, 3, 52]],
};

/** Lista de notas: { ins, step, len, midi, vel }. La percusión no lleva `midi`. */
export function buildScore() {
  const out = [];
  HARMONY.forEach((name, bar) => {
    const [one, three, chord] = CHORDS[name], b = bar >= 8 && bar < 16, last = bar === BARS - 1;
    const put = (ins, step, len, midi, vel) => out.push({ ins, step: bar * STEPS_PER_BAR + step, len, midi, vel });
    put('bajo', 0, 2, one, 0.9);
    if (!last) put('bajo', 6, 2, three, 0.75);
    // contratiempos de cuerda pellizcada; en la B, uno más que tropieza
    for (const s of last ? [3] : b ? [3, 8, 9] : [3, 9]) for (const m of chord) put('pizz', s, 1, m, s === 8 ? 0.25 : 0.42);
    for (const [s, m] of MELODY[bar]) {
      put('marimba', s, 1, m, s % 3 ? 0.62 : 0.85);
      if (bar >= 16 && s % 3 === 0) put('pizz', s, 1, m - 12, 0.4); // en la vuelta, doblado por debajo
    }
    for (const [s, l, m] of FAGOT[bar] ?? []) put('fagot', s, l, m, 0.7);
    // de puntillas: cajita en los pasos y escobilla en el contratiempo
    for (const s of b ? [0, 3, 6, 9] : [3, 9]) put('caja', s, 1, null, s % 6 ? 0.5 : 0.3);
    if (!last) for (const s of [2, 5, 8, 11]) put('escobilla', s, 1, null, 0.35);
    if (bar % 8 === 7) { put('latido', 0, 1, null, 0.8); put('latido', 1, 1, null, 0.5); } // fin de frase: un corazón
  });
  return out;
}
