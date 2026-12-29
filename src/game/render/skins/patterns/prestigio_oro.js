// Aro de Oro — esfera armilar de oro con filigrana, rubíes y diamantes, sol en el centro (4 aros). Ver aroShader.js.
import { makeAro } from '../aroShader.js';

export default makeAro({
  finish: { metal: 1, rough: 0.16 },
  sparks: 8,
  rings: [
    { R: 0.94, H: 0.11, n: [0.25, 1, 0.15], ax: [0.1, 1, 0], w: 0.28, spin: 0.12, gems: 8, motif: 1, tint: [1.0, 0.68, 0.2], phase: 0.1 },
    { R: 0.79, H: 0.1, n: [1, 0.25, 0.1], ax: [0, 0.7, 1], w: -0.4, spin: -0.18, gems: 6, motif: 0, tint: [1.0, 0.62, 0.16], phase: 1.5 },
    { R: 0.63, H: 0.095, n: [0.2, 0.3, 1], ax: [1, 0.3, 0], w: 0.52, spin: 0.22, gems: 4, motif: 1, tint: [1.0, 0.72, 0.24], phase: 3.1 },
    { R: 0.47, H: 0.09, n: [0.8, 0.9, 0.2], ax: [0.2, 1, 0.4], w: -0.7, spin: -0.3, gems: 3, motif: 2, tint: [1.0, 0.64, 0.2], phase: 4.6 },
  ],
  env: { sky: [0.14, 0.1, 0.05], ground: [0.025, 0.015, 0.008], key: [1.0, 0.9, 0.65], rim: [1.0, 0.6, 0.2] },
  gems: { a: [1.0, 0.1, 0.16], b: [0.95, 0.98, 1.0] },
  core: { r: 0.17, col: [1.0, 0.72, 0.2] },
  spark: { col: [1.0, 0.8, 0.3], speed: 1.15 },
  haze: [1.0, 0.6, 0.12],
  glow: [1.0, 0.75, 0.25],
  glass: [0.05, 0.035, 0.012],
  rune: [1.0, 0.7, 0.18],
  dust: 1,
  gain: 1.1,
  rimGain: 0.35,
});
