// Partitura de La Plaza de Las Ventas: pasodoble propio, escrito para este hoyo. 2/4 a 115 pulsos, 64 compases: llamada (4),
// primera en mi andaluz con metales (16), segunda con clarinetes (16), trío en la mayor (16) y vuelta con todos (12), que
// cae otra vez en mi para enlazar con el principio. No cita ninguna melodía conocida.
// Unidad de tiempo: la semicorchea, ocho por compás.
export const MUSIC_RATE = 22050;
export const STEPS_PER_BAR = 8;
/** Muestras por semicorchea: un número entero, para que el bucle cierre sin costura. */
export const STEP_FRAMES = 2875;
export const BPM = (60 * MUSIC_RATE) / (STEP_FRAMES * 4); // 115,04

const CHORDS = { Am: [45, [0, 3, 7]], G: [43, [0, 4, 7]], F: [41, [0, 4, 7]], E: [40, [0, 4, 7]], Dm: [38, [0, 3, 7]], C: [48, [0, 4, 7]], A: [45, [0, 4, 7]], D: [38, [0, 4, 7]], E7: [40, [0, 4, 10]] };

// cada compás: [acorde, [[semicorchea, duración, nota midi], …]]
const LLAMADA = [
  ['F', [[0, 2, 64], [2, 1, 65], [3, 1, 67], [4, 4, 69]]],
  ['G', [[0, 2, 71], [2, 2, 69], [4, 4, 67]]],
  ['F', [[0, 1, 69], [1, 1, 67], [2, 2, 65], [4, 2, 67], [6, 2, 65]]],
  ['E', [[0, 5, 64]]],
];
const PRIMERA = [
  ['E', [[0, 3, 64], [3, 1, 65], [4, 2, 68], [6, 2, 71]]],
  ['E', [[0, 4, 72], [4, 2, 71], [6, 2, 69]]],
  ['F', [[0, 3, 69], [3, 1, 67], [4, 2, 65], [6, 2, 69]]],
  ['E', [[0, 6, 68]]],
  ['Am', [[0, 2, 69], [2, 2, 72], [4, 3, 76], [7, 1, 74]]],
  ['G', [[0, 3, 74], [3, 1, 72], [4, 2, 71], [6, 2, 67]]],
  ['F', [[0, 1, 69], [1, 1, 71], [2, 2, 72], [4, 2, 69], [6, 2, 65]]],
  ['E', [[0, 6, 64]]],
  ['E', [[0, 3, 64], [3, 1, 65], [4, 2, 68], [6, 2, 71]]],
  ['E', [[0, 3, 74], [3, 1, 72], [4, 2, 71], [6, 2, 68]]],
  ['Am', [[0, 4, 72], [4, 1, 71], [5, 1, 72], [6, 2, 76]]],
  ['Am', [[0, 5, 76], [6, 2, 77]]],
  ['Dm', [[0, 3, 77], [3, 1, 76], [4, 2, 74], [6, 2, 69]]],
  ['F', [[0, 3, 72], [3, 1, 71], [4, 2, 69], [6, 2, 65]]],
  ['F', [[0, 1, 64], [1, 1, 65], [2, 2, 67], [4, 1, 65], [5, 1, 67], [6, 2, 65]]],
  ['E', [[0, 5, 64]]],
];
const SEGUNDA = [
  ['C', [[0, 1, 72], [1, 1, 71], [2, 1, 72], [3, 1, 74], [4, 2, 76], [6, 2, 79]]],
  ['G', [[0, 2, 77], [2, 2, 74], [4, 2, 71], [6, 2, 67]]],
  ['G', [[0, 1, 71], [1, 1, 69], [2, 1, 71], [3, 1, 72], [4, 2, 74], [6, 2, 77]]],
  ['C', [[0, 2, 76], [2, 2, 72], [4, 3, 67]]],
  ['F', [[0, 1, 69], [1, 1, 68], [2, 1, 69], [3, 1, 71], [4, 2, 72], [6, 2, 77]]],
  ['C', [[0, 2, 76], [2, 1, 74], [3, 1, 76], [4, 4, 72]]],
  ['F', [[0, 1, 72], [1, 1, 71], [2, 1, 69], [3, 1, 67], [4, 2, 65], [6, 2, 69]]],
  ['E', [[0, 6, 68]]],
  ['C', [[0, 1, 72], [1, 1, 71], [2, 1, 72], [3, 1, 74], [4, 2, 76], [6, 2, 79]]],
  ['G', [[0, 2, 77], [2, 2, 74], [4, 4, 71]]],
  ['Am', [[0, 1, 69], [1, 1, 68], [2, 1, 69], [3, 1, 71], [4, 2, 72], [6, 2, 76]]],
  ['Am', [[0, 2, 74], [2, 2, 72], [4, 3, 69]]],
  ['Dm', [[0, 2, 74], [2, 1, 76], [3, 1, 77], [4, 2, 81], [6, 2, 77]]],
  ['Am', [[0, 2, 76], [2, 1, 74], [3, 1, 72], [4, 4, 69]]],
  ['F', [[0, 1, 65], [1, 1, 67], [2, 1, 69], [3, 1, 71], [4, 2, 72], [6, 1, 71], [7, 1, 69]]],
  ['E', [[0, 6, 68]]],
];
const TRIO = [
  ['A', [[0, 6, 61], [6, 2, 64]]], ['A', [[0, 4, 69], [4, 4, 68]]], ['E7', [[0, 6, 66], [6, 2, 64]]], ['E7', [[0, 8, 62]]],
  ['E7', [[0, 6, 59], [6, 2, 64]]], ['E7', [[0, 4, 68], [4, 4, 66]]], ['A', [[0, 6, 64], [6, 2, 61]]], ['A', [[0, 6, 57]]],
  ['A', [[0, 6, 61], [6, 2, 64]]], ['A', [[0, 4, 69], [4, 4, 73]]], ['D', [[0, 6, 71], [6, 2, 69]]], ['D', [[0, 6, 66]]],
  ['Dm', [[0, 4, 65], [4, 4, 69]]], ['A', [[0, 6, 64], [6, 2, 61]]], ['E7', [[0, 3, 59], [3, 1, 61], [4, 2, 62], [6, 2, 68]]], ['A', [[0, 6, 69]]],
];
const VUELTA = [
  ['Am', [[0, 2, 76], [2, 1, 74], [3, 1, 72], [4, 2, 76], [6, 2, 81]]],
  ['G', [[0, 3, 79], [3, 1, 77], [4, 2, 74], [6, 2, 71]]],
  ['F', [[0, 2, 72], [2, 1, 71], [3, 1, 69], [4, 2, 72], [6, 2, 77]]],
  ['E', [[0, 3, 76], [3, 1, 74], [4, 2, 71], [6, 2, 68]]],
  ['Am', [[0, 2, 69], [2, 1, 71], [3, 1, 72], [4, 2, 74], [6, 2, 76]]],
  ['G', [[0, 3, 74], [3, 1, 72], [4, 2, 71], [6, 2, 74]]],
  ['F', [[0, 1, 72], [1, 1, 71], [2, 2, 69], [4, 1, 69], [5, 1, 67], [6, 2, 65]]],
  ['E', [[0, 6, 68]]],
  ['F', [[0, 2, 64], [2, 2, 65], [4, 2, 67], [6, 2, 65]]],
  ['E', [[0, 2, 64], [2, 2, 65], [4, 2, 68], [6, 2, 71]]],
  ['F', [[0, 2, 72], [2, 2, 69], [4, 2, 65], [6, 2, 69]]],
  ['E', [[0, 2, 68], [2, 2, 64], [4, 2, 76]]],
];
/** Los compases, con la parte a la que pertenece cada uno. */
export const COMPASES = [['llamada', LLAMADA], ['primera', PRIMERA], ['segunda', SEGUNDA], ['trio', TRIO], ['vuelta', VUELTA]]
  .flatMap(([parte, l]) => l.map(([acorde, canto], i) => ({ parte, acorde, canto, fin: i === l.length - 1 })));
export const LOOP_STEPS = COMPASES.length * STEPS_PER_BAR;
export const LOOP_FRAMES = LOOP_STEPS * STEP_FRAMES; // 66,8 s

/** La nota del acorde que queda una tercera o más por debajo del canto: la segunda voz. */
export function segunda(midi, acorde) {
  const [root, shape] = CHORDS[acorde], tones = shape.map((i) => (root + i) % 12);
  for (let m = midi - 3; ; m--) if (tones.includes(((m % 12) + 12) % 12)) return m;
}

/** Lista de notas: { ins, step, len, midi, vel }. La percusión lleva midi null. */
export function buildScore() {
  const out = [];
  COMPASES.forEach(({ parte, acorde, canto, fin }, bar) => {
    const at = bar * STEPS_PER_BAR, [root, shape] = CHORDS[acorde];
    const add = (ins, step, len, midi, vel) => out.push({ ins, step: at + step, len, midi, vel });
    const llamada = parte === 'llamada', trio = parte === 'trio', todos = parte === 'vuelta';

    // canto: quién lo lleva en cada parte. Corto y picado, salvo en el trío
    for (const [s, l, m] of canto) {
      const v = s % 4 === 0 ? 1 : 0.85, corto = l <= 2 && !trio ? l * 0.72 : l * 0.92;
      if (trio) {
        add('bombardino', s, l * 0.98, m, 0.95 * v);
        add('clarinete', s, l * 0.96, m + 12, 0.32 * v);
      } else if (parte === 'segunda') {
        add('clarinete', s, corto, m, 0.95 * v);
        add('clarinete', s, corto, segunda(m, acorde), 0.55 * v);
      } else {
        add('trompeta', s, corto, m, v);
        add('trompeta', s, corto, segunda(m, acorde), 0.55 * v);
        if (todos) add('clarinete', s, corto, m + 12 > 88 ? m : m + 12, 0.45 * v);
      }
    }
    // clarinetes: dibujo de semicorcheas donde el canto del trío se para
    if (trio && bar % 2 === 1) [0, 1, 2, 1].forEach((k, i) => add('clarinete', 4 + i, 0.7, 72 + ((root + shape[k]) % 12), 0.4));
    // metales: respuesta seca al final de las frases de la segunda
    if (parte === 'segunda' && bar % 4 === 3) for (const s of [4, 6]) for (const i of shape) add('trompeta', s, 0.8, 60 + ((root + i) % 12), 0.32);

    // bajo a tierra y trompas a contratiempo: el paso
    if (llamada && !fin) {
      add('tuba', 0, 3, root, 0.9);
      add('tuba', 4, 3, root, 0.8);
    } else {
      add('tuba', 0, 1.7, root, 1);
      add('tuba', 4, 1.7, root + 7 > 50 ? root - 5 : root + 7, 0.85);
      for (const s of [2, 6]) for (const i of shape) add('trompa', s, 1, 55 + ((root + i - 55 + 120) % 12), 0.6);
    }
    // caja, bombo y platillo
    add('bombo', 0, 1, null, llamada ? 0.8 : 1);
    if (!trio) add('platillo', 0, 1, null, bar % 8 === 4 || fin ? 1 : 0.42);
    add('bombo', 4, 1, null, 0.6);
    for (const [s, v] of fin ? [[0, 0.9], [2, 0.5], [3, 0.5], [4, 0.7], [5, 0.6], [6, 0.8], [7, 0.8]] : [[0, 0.8], [2, 0.4], [3, 0.35], [4, 0.7], [6, 0.5]]) add('caja', s, 1, null, trio ? v * 0.5 : v);
    if (parte === 'segunda' || trio) for (const [s, v] of [[2, 0.5], [3, 0.4], [4, 0.7], [6, 0.6]]) add('castanuela', s, 1, null, v);
  });
  return out;
}
