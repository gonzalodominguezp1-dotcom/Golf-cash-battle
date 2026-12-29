// Partitura de la música del tema neón: synthwave original en la menor, 105 bpm y 48 compases (1 min 50 s).
// Solo datos y funciones puras; arcadeMusic.js la convierte en sonido.
// Forma: A (entrada) · A (tema 1) · B (tema 2) · C (respiro) · B' · A' — ocho compases cada parte.

export const BPM = 105;
export const BARS = 48;
export const STEPS_PER_BAR = 16; // semicorcheas
export const LOOP_STEPS = BARS * STEPS_PER_BAR;
export const STEP_SECONDS = 60 / BPM / 4;
export const LOOP_SECONDS = LOOP_STEPS * STEP_SECONDS;
export const SCALE = [9, 11, 0, 2, 4, 5, 7]; // la menor natural, en clases de altura
const SECTION = 8; // compases

/** Muestras del bucle: a 105 bpm salen enteras a 22.050 y a 44.100 Hz, así que la costura no se desplaza. */
export const loopFrames = (rate) => (BARS * 4 * 60 * rate) / BPM;

// acorde: nota del bajo y cuatro voces cercanas para que el colchón se mueva poco
const CHORDS = {
  Am: { bass: 33, voices: [55, 60, 64, 69] },
  C: { bass: 36, voices: [55, 60, 64, 67] },
  Dm: { bass: 38, voices: [57, 60, 65, 69] },
  Em: { bass: 40, voices: [55, 59, 64, 67] },
  F: { bass: 41, voices: [57, 60, 64, 65] },
  G: { bass: 31, voices: [55, 59, 62, 67] },
};
const PROG = {
  A: ['Am', 'F', 'Dm', 'Em', 'Am', 'F', 'C', 'G'],
  B: ['F', 'G', 'Am', 'Am', 'F', 'G', 'C', 'Em'],
  C: ['Dm', 'Dm', 'Am', 'Am', 'F', 'F', 'Em', 'G'],
};

// melodías: por compás, [paso, duración en pasos, nota]
const THEME_1 = [
  [[0, 6, 76], [6, 2, 74], [8, 8, 72]],
  [[4, 4, 69], [10, 6, 72]],
  [[0, 6, 74], [6, 2, 72], [8, 6, 69]],
  [[0, 12, 71]],
  [[0, 6, 76], [6, 2, 79], [8, 8, 76]],
  [[4, 4, 72], [10, 6, 69]],
  [[0, 6, 67], [6, 6, 72], [12, 4, 74]],
  [[0, 10, 74]],
];
const THEME_1B = [
  ...THEME_1.slice(0, 3),
  [[0, 6, 71], [8, 6, 67]],
  [[0, 6, 72], [6, 2, 74], [8, 8, 76]],
  [[2, 4, 72], [8, 8, 69]],
  [[0, 12, 67]],
  [], // último compás sin melodía: deja sitio a la vuelta
];
const THEME_2 = [
  [[0, 3, 72], [3, 3, 76], [6, 10, 77]],
  [[0, 3, 74], [3, 3, 79], [6, 10, 74]],
  [[0, 4, 76], [6, 10, 72]],
  [[8, 3, 69], [11, 5, 71]],
  [[0, 3, 72], [3, 3, 76], [6, 10, 81]],
  [[0, 6, 79], [6, 10, 74]],
  [[0, 4, 76], [4, 4, 74], [8, 8, 72]],
  [[0, 12, 71]],
];
const THEME_2B = [
  ...THEME_2.slice(0, 2),
  [[0, 4, 76], [6, 4, 79], [10, 6, 76]],
  [[4, 4, 72], [8, 8, 71]],
  [[0, 3, 69], [3, 3, 72], [6, 10, 76]],
  [[0, 6, 74], [6, 4, 71], [10, 6, 74]],
  [[0, 12, 72]],
  [[4, 10, 71]],
];
const BREAK = [[], [[8, 8, 69]], [[0, 14, 72]], [], [], [[8, 8, 72]], [[0, 14, 71]], []];

const FORM = [
  { prog: 'A', lead: [], arp: 'soft', bass: 'pulse', drums: ['light', 'light', 'light', 'light', 'groove', 'groove', 'groove', 'fill'] },
  { prog: 'A', lead: THEME_1, arp: 'up', bass: 'pulse', drums: ['groove', 'groove', 'groove', 'open', 'groove', 'groove', 'groove', 'fill'] },
  { prog: 'B', lead: THEME_2, arp: 'wave', bass: 'octave', drums: ['open', 'open', 'open', 'open', 'open', 'open', 'open', 'fill'] },
  { prog: 'C', lead: BREAK, arp: 'soft', bass: 'long', drums: ['none', 'none', 'hats', 'hats', 'light', 'light', 'light', 'fill'] },
  { prog: 'B', lead: THEME_2B, arp: 'up', bass: 'octave', drums: ['open', 'open', 'open', 'open', 'open', 'open', 'open', 'fill'] },
  { prog: 'A', lead: THEME_1B, arp: 'wave', bass: 'pulse', drums: ['groove', 'groove', 'groove', 'open', 'groove', 'groove', 'light', 'fill'] },
];

// arpegio: índice de voz del acorde (4 = la primera una octava arriba) en cada paso; null = silencio
const _ = null;
const ARPS = {
  soft: [0, _, 2, _, 3, _, 1, _, 2, _, 3, _, 4, _, 2, _],
  up: [0, 1, 2, 3, 1, 2, 3, 4, 0, 1, 2, 3, 4, 3, 2, 1],
  wave: [4, 2, 1, 2, 3, _, 2, 1, 4, 2, 1, 3, _, 2, 3, 2],
};
// bajo en corcheas: semitonos sobre la fundamental
const BASSES = {
  pulse: [0, 0, 0, 0, 0, 0, 7, 0],
  octave: [0, 12, 0, 12, 0, 0, 12, 7],
};
// batería: golpes [paso, intensidad] en un compás
const every = (from, by, v) => Array.from({ length: Math.ceil((16 - from) / by) }, (_x, i) => [from + i * by, v]);
export const DRUMS = {
  none: {},
  hats: { hat: every(2, 4, 0.5) },
  light: { kick: [[0, 0.9], [8, 0.9]], hat: every(2, 4, 0.6), snare: [[12, 0.5]] },
  groove: { kick: every(0, 4, 1), snare: [[4, 0.9], [12, 0.9]], hat: [...every(2, 4, 0.8), ...every(0, 4, 0.35), [15, 0.3]] },
  open: { kick: [...every(0, 4, 1), [14, 0.6]], snare: [[4, 1], [12, 1]], hat: [...every(0, 2, 0.4), ...every(3, 4, 0.25)], open: every(2, 4, 0.5) },
  fill: { kick: [[0, 1], [4, 1], [8, 0.9]], snare: [[4, 0.9], [14, 0.6], [15, 0.8]], hat: every(2, 4, 0.6), tom: [[8, 0.8], [10, 0.8], [11, 0.7], [12, 0.9], [13, 0.7]] },
};

/** La pieza entera: notas { step, len, midi, vel } por pista (pasos absolutos) y el patrón de batería de cada compás. */
export function buildScore() {
  const score = { bass: [], arp: [], lead: [], pad: [], drums: [] };
  FORM.forEach((part, p) => {
    for (let b = 0; b < SECTION; b++) {
      const at = (p * SECTION + b) * STEPS_PER_BAR;
      const { bass, voices } = CHORDS[PROG[part.prog][b]];
      score.drums.push(part.drums[b]);
      score.pad.push({ step: at, len: STEPS_PER_BAR, voices, vel: part.bass === 'long' ? 1 : 0.75 });
      if (part.bass === 'long') score.bass.push({ step: at, len: 15, midi: bass, vel: 0.8 });
      else BASSES[part.bass].forEach((up, i) => score.bass.push({ step: at + i * 2, len: 1.7, midi: bass + up, vel: i % 2 ? 0.8 : 1 }));
      ARPS[part.arp].forEach((v, i) => {
        if (v === null) return;
        const midi = 12 + (v === 4 ? voices[0] + 12 : voices[v]);
        score.arp.push({ step: at + i, len: 0.9, midi, vel: (i % 4 ? 0.65 : 1) * (part.arp === 'soft' ? 0.7 : 1) });
      });
      for (const [s, len, midi] of part.lead[b] ?? []) score.lead.push({ step: at + s, len, midi, vel: 1 });
    }
  });
  return score;
}
