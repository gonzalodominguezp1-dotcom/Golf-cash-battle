// Aro de Plata — esfera armilar de plata pulida a la luz de la luna, zafiros y filigrana (3 aros). Ver aroShader.js.
import { makeAro } from '../aroShader.js';

export default makeAro({
  finish: { metal: 1, rough: 0.2 },
  sparks: 6,
  rings: [
    { R: 0.92, H: 0.115, n: [0.3, 1, 0.2], ax: [0.1, 1, 0], w: 0.3, spin: 0.15, gems: 6, motif: 1, tint: [0.86, 0.9, 0.98], phase: 0.2 },
    { R: 0.75, H: 0.105, n: [1, 0.3, 0.1], ax: [0, 0.8, 1], w: -0.42, spin: -0.2, gems: 4, motif: 0, tint: [0.8, 0.86, 0.97], phase: 1.9 },
    { R: 0.57, H: 0.1, n: [0.2, 0.4, 1], ax: [1, 0.2, 0], w: 0.55, spin: 0.25, gems: 3, motif: 2, tint: [0.88, 0.92, 1.0], phase: 4.0 },
  ],
  env: { sky: [0.06, 0.09, 0.16], ground: [0.015, 0.02, 0.035], key: [0.85, 0.92, 1.0], rim: [0.45, 0.65, 1.0] },
  gems: { a: [0.12, 0.38, 1.0], b: [0.45, 0.78, 1.0] },
  core: { r: 0.15, col: [0.3, 0.5, 0.85] },
  spark: { col: [0.6, 0.82, 1.0], speed: 1.1 },
  haze: [0.15, 0.28, 0.7],
  glow: [0.5, 0.75, 1.0],
  glass: [0.02, 0.03, 0.06],
  rune: [0.4, 0.7, 1.0],
  dust: 0.7,
  gain: 1.05,
  rimGain: 0.35,
});
