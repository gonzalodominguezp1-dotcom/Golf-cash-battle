// Partitura de La Fortaleza de los Espectros: obra propia, escrita para este hoyo. Lamento lento en do menor, 4/4 a 60,
// veinte compases en tres frases (8 + 4 + 8). El canto va en el grave, con más silencio que notas, y no cita ninguna
// melodía conocida.
//
// Dos capas con los mismos compases: `vigilia` (órgano, contrabajo, chelo y campana lejana) suena siempre; `cima` (coro,
// cuerda que late, bombo y órgano agudo) crece al subir la torre. Unidad de tiempo: la corchea (medio segundo), ocho por compás.

export const STEPS_PER_BAR = 8;
export const BARS = 20;
export const BPM = 60;
export const STEP_SECONDS = 60 / BPM / 2;
export const LOOP_STEPS = BARS * STEPS_PER_BAR;
export const LOOP_SECONDS = LOOP_STEPS * STEP_SECONDS; // 80 s
export const loopFrames = (rate) => Math.round(LOOP_SECONDS * rate);

/** Acorde: fundamental (grave, midi) e intervalos. Re bemol es la sombra: el acorde ajeno que enfría la frase. */
const CHORDS = { Cm: [36, [0, 3, 7]], Db: [37, [0, 4, 7]], Eb: [39, [0, 4, 7]], Fm: [41, [0, 3, 7]], Gm: [43, [0, 3, 7]], G: [43, [0, 4, 7]], Ab: [44, [0, 4, 7]] };
export const HARMONY = [
  'Cm', 'Cm', 'Ab', 'Fm', 'Cm', 'Eb', 'Fm', 'G',
  'Db', 'Ab', 'Fm', 'G',
  'Cm', 'Gm', 'Ab', 'Eb', 'Fm', 'Db', 'G', 'G',
];
/** Canto por compás: [corchea, duración, nota midi]. Lo que falta es silencio. */
export const MELODY = [
  [], [[2, 6, 55]], [[0, 5, 56], [6, 2, 55]], [[0, 7, 53]],
  [[2, 3, 51], [5, 1, 50], [6, 2, 48]], [[2, 6, 58]], [[0, 4, 60], [4, 3, 56]], [[0, 7, 55]],
  [[0, 5, 61], [6, 2, 60]], [[0, 7, 56]], [[0, 3, 53], [3, 1, 55], [4, 4, 56]], [[0, 4, 59], [4, 3, 55]],
  [[0, 7, 60]], [[2, 3, 58], [5, 3, 55]], [[0, 5, 56], [6, 2, 60]], [[0, 7, 63]],
  [[0, 4, 60], [4, 3, 56]], [[0, 5, 53], [6, 2, 56]], [[0, 7, 55]], [[0, 4, 50], [4, 3, 47]],
];
/** Do menor con si natural (sensible) y re bemol. */
export const SCALE = new Set([0, 1, 2, 3, 5, 7, 8, 10, 11]);
const CAMPANAS = [0, 7, 8, 12, 17]; // compases con campana

/** Lista de notas de cada capa: { ins, step, len, midi, vel }. El bombo no lleva `midi`. */
export function buildScore() {
  const vigilia = [], cima = [];
  HARMONY.forEach((name, bar) => {
    const [root, shape] = CHORDS[name], at = bar * STEPS_PER_BAR, half = bar % 2 === 1;
    const low = (ins, step, len, midi, vel) => vigilia.push({ ins, step: at + step, len, midi, vel });
    const high = (ins, step, len, midi, vel) => cima.push({ ins, step: at + step, len, midi, vel });
    const near = (base, i) => base + ((root + i) % 12); // misma octava para todo acorde: las voces se mueven poco

    // --- vigilia ---
    const breath = bar < 8 ? 0.8 : bar < 12 ? 1 : 0.92;
    for (const i of shape) low('organo', 0, 8, near(48, i), 0.32 * breath);
    low('pedal', 0, 8, root, 0.62 * breath);
    low('contrabajo', 0, 8, root + 12 > 52 ? root : root + 12, 0.3 * breath);
    for (const [s, l, m] of MELODY[bar]) low('chelo', s, l, m, 0.72);
    if (CAMPANAS.includes(bar)) low('campana', 0, 8, near(60, 0), 0.5);

    // --- cima ---
    for (const i of shape) high('coro', 0, 8, near(60, i), i ? 0.5 : 0.62);
    // cuerda: late en corcheas sobre la fundamental y se asoma a la quinta
    for (let s = 0; s < 8; s++) high('latido', s, 0.8, root + 12 + (s === 3 || s === 6 ? 7 : 0), s % 4 === 0 ? 0.75 : 0.42);
    // bombo como un corazón: dos golpes juntos
    for (const [s, v] of half ? [[0, 0.9], [1, 0.5], [4, 0.6], [6, 0.45], [7, 0.7]] : [[0, 1], [1, 0.55], [4, 0.7], [5, 0.4]]) high('bombo', s, 1, null, v);
    // órgano agudo: el canto una octava arriba
    for (const [s, l, m] of MELODY[bar]) high('tubos', s, l, m + 12, 0.4);
    if (bar % 4 === 0) high('campana', 0, 8, near(48, 0), 0.55);
  });
  return { vigilia, cima };
}
