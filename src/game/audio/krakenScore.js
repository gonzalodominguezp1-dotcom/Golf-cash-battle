// Partitura de El Barco del Kraken: obra propia, escrita para este hoyo. Aventura de mar en 12/8 (vaivén de siciliana),
// mi menor, 32 compases en cuatro frases de ocho: mar en calma, tema de la trompa, respuesta de las cuerdas y regreso.
// El tema avanza por saltos del acorde (quinta, tercera, octava) y no cita ninguna melodía conocida.
//
// Dos capas con los mismos compases: `calma` suena siempre y `tormenta` (tambores grandes, metales graves, coro y cuerda
// picada) entra al acercarse a la brecha del kraken. Unidad de tiempo: la corchea (STEP), doce por compás.

export const STEPS_PER_BAR = 12;
export const BARS = 32;
export const BPM = 96; // negras con puntillo por minuto
export const STEP_SECONDS = 60 / BPM / 3;
export const LOOP_STEPS = BARS * STEPS_PER_BAR;
export const LOOP_SECONDS = LOOP_STEPS * STEP_SECONDS; // 80 s
export const loopFrames = (rate) => Math.round(LOOP_SECONDS * rate);

/** Acorde: fundamental (grave, midi) e intervalos. Fa mayor es la napolitana: la sombra del kraken. */
const CHORDS = {
  Em: [40, [0, 3, 7]], G: [43, [0, 4, 7]], Am: [45, [0, 3, 7]], B: [47, [0, 4, 7]], C: [48, [0, 4, 7]], D: [38, [0, 4, 7]], F: [41, [0, 4, 7]],
};
export const HARMONY = [
  'Em', 'Em', 'C', 'G', 'Am', 'Em', 'B', 'B',
  'Em', 'G', 'D', 'Am', 'C', 'G', 'Am', 'B',
  'C', 'D', 'Em', 'G', 'Am', 'Em', 'F', 'B',
  'Em', 'C', 'Am', 'D', 'G', 'F', 'B', 'B',
];
/** Melodía por compás: [corchea, duración, nota midi]. */
const MELODY = [
  // mar en calma: violín solo
  [[0, 9, 71], [9, 3, 76]], [[0, 12, 79]], [[0, 6, 76], [6, 6, 72]], [[0, 12, 74]],
  [[0, 6, 72], [6, 3, 69], [9, 3, 72]], [[0, 12, 71]], [[0, 6, 66], [6, 6, 71]], [[0, 9, 75], [9, 3, 78]],
  // tema: la trompa
  [[0, 5, 71], [5, 1, 69], [6, 3, 67], [9, 3, 64]], [[0, 6, 74], [6, 3, 71], [9, 3, 67]], [[0, 3, 69], [3, 3, 74], [6, 5, 78], [11, 1, 76]], [[0, 9, 76], [9, 3, 72]],
  [[0, 5, 79], [5, 1, 76], [6, 3, 72], [9, 3, 76]], [[0, 6, 74], [6, 3, 71], [9, 3, 74]], [[0, 3, 72], [3, 3, 76], [6, 3, 81], [9, 3, 79]], [[0, 6, 78], [6, 3, 75], [9, 3, 71]],
  // respuesta: las cuerdas, arriba
  [[0, 3, 76], [3, 3, 79], [6, 6, 84]], [[0, 3, 81], [3, 3, 78], [6, 6, 74]], [[0, 3, 79], [3, 3, 83], [6, 5, 88], [11, 1, 86]], [[0, 6, 83], [6, 3, 79], [9, 3, 74]],
  [[0, 3, 76], [3, 3, 81], [6, 6, 84]], [[0, 5, 83], [5, 1, 81], [6, 6, 79]], [[0, 3, 77], [3, 3, 81], [6, 6, 84]], [[0, 6, 83], [6, 3, 78], [9, 3, 75]],
  // regreso: trompa y cuerdas juntas
  [[0, 5, 71], [5, 1, 69], [6, 3, 67], [9, 3, 64]], [[0, 6, 79], [6, 3, 76], [9, 3, 72]], [[0, 3, 72], [3, 3, 76], [6, 6, 81]], [[0, 6, 78], [6, 3, 74], [9, 3, 69]],
  [[0, 3, 71], [3, 3, 74], [6, 6, 79]], [[0, 3, 81], [3, 3, 77], [6, 6, 72]], [[0, 6, 75], [6, 6, 78]], [[0, 9, 71], [9, 3, 75]],
];
/** Notas de la escala menor de mi, con re# (sensible) y fa natural (napolitana). */
export const SCALE = new Set([4, 6, 7, 9, 11, 0, 2, 3, 5]);

/** Lista de notas de cada capa: { ins, step, len, midi, vel }. Los golpes de percusión no llevan `midi`. */
export function buildScore() {
  const calma = [], tormenta = [];
  HARMONY.forEach((name, bar) => {
    const [root, shape] = CHORDS[name], at = bar * STEPS_PER_BAR, part = Math.floor(bar / 8), last = bar % 8 === 7;
    const next = CHORDS[HARMONY[(bar + 1) % BARS]][0];
    const soft = (ins, step, len, midi, vel) => calma.push({ ins, step: at + step, len, midi, vel });
    const hard = (ins, step, len, midi, vel) => tormenta.push({ ins, step: at + step, len, midi, vel });

    // --- calma ---
    const swell = [0.62, 0.78, 0.9, 1][part];
    for (const i of shape) soft('cuerdas', 0, 12, root + 12 + i, 0.34 * swell);
    if (part) for (const [s, l, i] of [[0, 5, 0], [5, 1, 0], [6, 5, 7], [11, 1, 0]]) soft('bajo', s, l, root - (root > 45 ? 12 : 0) + (i && root > 45 ? i : i ? i - 12 : 0), 0.6 * swell);
    else soft('bajo', 0, 12, root - (root > 45 ? 12 : 0), 0.45);
    // arpa: sube y baja por el acorde, como el agua contra el casco
    const [a, b, c] = shape;
    [0, c, 12, 12 + b, 12, c, 0, c, 12 + a, 12 + c, 12 + b, 12].forEach((i, s) => soft('arpa', s, 3, root + 12 + i, (s % 6 === 0 ? 0.4 : 0.24) * (part ? 0.8 : 1.1)));
    for (const [s, l, m] of MELODY[bar]) {
      if (part === 0) soft('violin', s, l, m, 0.6);
      if (part === 1 || part === 3) soft('trompa', s, l, m - 12, 0.85);
      if (part === 2) { soft('violin', s, l, m, 0.62); soft('cuerdas', s, l, m - 12, 0.42); }
      if (part === 3) soft('violin', s, l, m, 0.5);
    }
    if (part) {
      for (const [s, v] of [[0, 0.8], [5, 0.3], [6, 0.55], [9, 0.25], [11, 0.4]]) soft('pandero', s, 1, null, v * swell);
    } else if (bar % 2 === 0) soft('pandero', 0, 1, null, 0.35);

    // --- tormenta ---
    const low = root > 45 ? root - 12 : root;
    for (const [s, v] of last ? [[0, 1], [3, 0.7], [5, 0.5], [6, 1], [7, 0.55], [8, 0.65], [9, 0.8], [10, 0.9], [11, 1]] : [[0, 1], [3, 0.5], [5, 0.7], [6, 0.9], [9, 0.55], [11, 0.75]]) hard('taiko', s, 1, null, v);
    // metales graves: golpes en la fundamental y un paso cromático hacia el acorde siguiente
    for (const [s, l, i, v] of [[0, 4, 0, 1], [5, 1, 0, 0.7], [6, 3, 0, 0.9], [9, 2, 7, 0.75]]) for (const o of [0, 12]) hard('metal', s, l, low + i + o, v * (o ? 0.6 : 1));
    const goal = next > 45 ? next - 12 : next;
    hard('metal', 11, 1, [goal + 1, goal - 1, goal - 2].find((m) => SCALE.has(m % 12)), 0.7);
    // cuerda picada en semicorcheas
    const sixth = shape[1] === 3 ? 8 : 9;
    for (let s = 0; s < 24; s++) {
      const i = [0, 0, 7, 0, 0, sixth, 7, 0, 12, 0, 7, 0][s % 12], m = root + 12 + i;
      hard('picado', s / 2, 0.45, SCALE.has(m % 12) ? m : root + 19, s % 6 === 0 ? 0.62 : 0.36);
    }
    // coro: tercera y quinta arriba, en dos mitades
    hard('coro', 0, 12, root + 24 + shape[1] - (root > 45 ? 12 : 0), 0.6);
    hard('coro', 0, 6, root + 24 + 7 - (root > 45 ? 12 : 0), 0.5);
    hard('coro', 6, 6, root + 24 + (root > 45 ? 0 : 0), 0.5);
    // metal con la melodía, una octava por debajo de la trompa
    if (part) for (const [s, l, m] of MELODY[bar]) hard('metal', s, l, m - (m > 80 ? 24 : 12), 0.5);
    if (last) hard('plato', 6, 6, null, 0.7);
    if (bar % 8 === 0) hard('gong', 0, 12, null, 0.8);
  });
  return { calma, tormenta };
}
