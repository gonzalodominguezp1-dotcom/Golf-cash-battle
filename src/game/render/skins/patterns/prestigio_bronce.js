// Aro de Bronce — esfera armilar de bronce con pátina cálida, brasas y granates (2 aros). Ver aroShader.js.
import { makeAro } from '../aroShader.js';

export default makeAro({
  finish: { metal: 1, rough: 0.28 },
  sparks: 4,
  rings: [
    { R: 0.9, H: 0.13, n: [0.35, 1, 0.1], ax: [0, 1, 0.25], w: 0.32, spin: 0.15, gems: 4, motif: 0, tint: [1.0, 0.56, 0.3], phase: 0.4 },
    { R: 0.66, H: 0.115, n: [1, 0.2, 0.3], ax: [0.3, 1, 0], w: -0.45, spin: -0.2, gems: 3, motif: 2, tint: [0.9, 0.5, 0.28], phase: 2.2 },
  ],
  env: { sky: [0.1, 0.07, 0.05], ground: [0.02, 0.012, 0.01], key: [1.0, 0.8, 0.6], rim: [1.0, 0.45, 0.2] },
  gems: { a: [1.0, 0.18, 0.08], b: [1.0, 0.5, 0.12] },
  core: { r: 0.17, col: [1.0, 0.42, 0.1] },
  spark: { col: [1.0, 0.55, 0.18], speed: 1 },
  haze: [0.8, 0.28, 0.08],
  glow: [1.0, 0.5, 0.18],
  glass: [0.05, 0.03, 0.02],
  rune: [1.0, 0.4, 0.08],
  dust: 0.5,
  gain: 1,
  rimGain: 0.5,
});
