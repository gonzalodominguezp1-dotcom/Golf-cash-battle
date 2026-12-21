// Aro de Platino — esfera armilar de platino iridiscente con gemas prismáticas y un cristal-núcleo (5 aros). Ver aroShader.js.
import { makeAro } from '../aroShader.js';

export default makeAro({
  finish: { metal: 1, rough: 0.1 },
  sparks: 10,
  rings: [
    { R: 0.95, H: 0.1, n: [0.3, 1, 0.2], ax: [0.1, 1, 0], w: 0.26, spin: 0.12, gems: 9, motif: 1, tint: [0.9, 0.94, 1.0], iri: 0.9, phase: 0.1 },
    { R: 0.81, H: 0.095, n: [1, 0.25, 0.1], ax: [0, 0.7, 1], w: -0.38, spin: -0.18, gems: 7, motif: 0, tint: [0.86, 0.92, 0.98], iri: 0.9, phase: 1.3 },
    { R: 0.67, H: 0.09, n: [0.2, 0.3, 1], ax: [1, 0.3, 0], w: 0.5, spin: 0.22, gems: 5, motif: 2, tint: [0.92, 0.95, 1.0], iri: 0.9, phase: 2.7 },
    { R: 0.53, H: 0.085, n: [0.8, 0.9, 0.2], ax: [0.2, 1, 0.4], w: -0.66, spin: -0.3, gems: 4, motif: 1, tint: [0.88, 0.93, 0.99], iri: 0.9, phase: 4.0 },
    { R: 0.39, H: 0.08, n: [0.5, 0.2, 1], ax: [0.6, 0.2, 1], w: 0.85, spin: 0.35, gems: 3, motif: 0, tint: [0.9, 0.95, 1.0], iri: 0.9, phase: 5.2 },
  ],
  env: { sky: [0.13, 0.16, 0.2], ground: [0.02, 0.025, 0.035], key: [1.0, 1.0, 1.0], rim: [0.7, 0.9, 1.0] },
  gems: { a: [1, 1, 1], b: [1, 1, 1], prism: true },
  core: { r: 0.16, col: [0.45, 0.65, 0.9] },
  spark: { col: [1, 1, 1], prism: true, speed: 1.2 },
  haze: [0.5, 0.8, 0.95],
  hazePrism: true,
  rimPrism: true,
  glow: [0.7, 0.95, 1.0],
  glass: [0.03, 0.04, 0.05],
  rune: [0.7, 0.95, 1.0],
  dust: 1,
  gain: 1.15,
  rimGain: 1.0,
});
