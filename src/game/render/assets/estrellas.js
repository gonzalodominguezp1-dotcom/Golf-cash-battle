import * as THREE from 'three';
import { decorLevel, disposeDecor, ownRng, POINT_SIZE_GLSL, trackViewport } from './decorKit.js';

// Estrellas del cielo de noche y de neón. Un THREE.Points (1 llamada, 0 triángulos).
//
// - Cada estrella tiene su tamaño, su tono (los de theme.decor.stars) y su parpadeo: pocas grandes y muchas
//   pequeñas. Antes eran 500 puntos iguales que parpadeaban a la vez.
// - Una parte (`band`) se agrupa en una franja inclinada (`tilt`) que cruza el cielo.
// - Siempre se generan las STARS_MAX y de más a menos brillante; cada calidad dibuja las primeras: las que se ven
//   están en el mismo sitio en las tres y en Bajo solo faltan las más tenues.
// - El parpadeo va en el sombreador. Sin niebla, como antes. La luna no es de este módulo.
// - rng: una tirada.

export const STARS_BUDGET = { low: 420, medium: 460, high: 500 };
export const STARS_MAX = STARS_BUDGET.high;
export const STARS_CALLS = 1;
export const STARS_RNG_DRAWS = 1;
/** Radio de la bóveda (m): dentro de la esfera del cielo (180). */
export const STARS_RADIUS = 170;
/** Altura mínima (seno de la elevación): por debajo están las colinas. */
export const STARS_MIN_Y = 0.12;

const MAX_PX = { low: 6, medium: 9, high: 14 };
const TIME_WRAP = 240;

const VERTEX = [
  POINT_SIZE_GLSL,
  'attribute vec3 color;',
  'attribute vec3 aStar;', // tamaño (0..1), fase, vueltas de parpadeo en TIME_WRAP
  'uniform float uSize;',
  'uniform float uTwinkle;',
  'uniform float uTime;',
  'varying vec3 vCol;',
  'varying float vA;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  float px = pointPx(uSize * (0.7 + 1.5 * aStar.x), mvPosition);',
  '  gl_PointSize = clamp(px, 1.5, uMaxPt);',
  `  float tw = 0.5 + 0.5 * sin(fract(uTime * aStar.z / ${TIME_WRAP.toFixed(1)}) * 6.28318531 + aStar.y);`,
  '  vA = (0.5 + 0.5 * aStar.x) * (1.0 - uTwinkle * tw) * min(1.0, px / 1.5);',
  '  vCol = color;',
  '}',
].join('\n');

const FRAGMENT = [
  '#include <common>',
  'varying vec3 vCol;',
  'varying float vA;',
  'void main() {',
  '  float d = length(gl_PointCoord * 2.0 - 1.0);',
  '  float a = (1.0 - smoothstep(0.25, 1.0, d)) * vA;',
  '  if (a < 0.01) discard;',
  '  gl_FragColor = vec4(mix(vCol, vec3(1.0), 0.5 * (1.0 - smoothstep(0.0, 0.5, d))), a);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

/**
 * Estrellas de un hoyo. opts: rng (del hoyo), level y style (theme.decor.stars).
 * Devuelve { group, count, update(t), dispose() }.
 */
export function makeStars({ rng, level, style }) {
  const L = decorLevel(level);
  const r = ownRng(rng);
  const tints = style.tints.map((c) => new THREE.Color(c));
  const tiltC = Math.cos(style.tilt), tiltS = Math.sin(style.tilt);
  const stars = [];
  for (let i = 0; i < STARS_MAX; i++) {
    // siempre las mismas tiradas por estrella, caiga o no en la franja
    const inBand = r() < style.band, a = r() * Math.PI * 2, h = r(), off = (r() + r() + r()) / 1.5 - 1;
    const mag = r() ** 3, tint = Math.floor(r() * tints.length), phase = r() * Math.PI * 2, laps = 20 + Math.floor(r() * 80);
    let y = STARS_MIN_Y + h * (1 - STARS_MIN_Y), ang = a;
    if (inBand) {
      // círculo que pasa cerca del cenit, inclinado `tilt`, con un grosor suave
      const x0 = Math.cos(a), y0 = Math.abs(Math.sin(a)), z0 = off * 0.28;
      const y1 = y0 * tiltC - z0 * tiltS, z1 = y0 * tiltS + z0 * tiltC;
      const len = Math.hypot(x0, y1, z1) || 1;
      if (y1 / len >= STARS_MIN_Y) {
        y = y1 / len;
        ang = Math.atan2(z1, x0);
      }
    }
    const flat = Math.sqrt(Math.max(0, 1 - y * y));
    stars.push({ p: [Math.cos(ang) * flat, y, Math.sin(ang) * flat], mag, tint, phase, laps });
  }
  stars.sort((p, q) => q.mag - p.mag);

  const n = STARS_BUDGET[L];
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = stars[i];
    pos.set(s.p.map((v) => v * STARS_RADIUS), i * 3);
    tints[s.tint].toArray(col, i * 3);
    data.set([s.mag, s.phase, s.laps], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aStar', new THREE.BufferAttribute(data, 3));
  const points = trackViewport(new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uHalfH: { value: 360 }, uMaxPt: { value: MAX_PX[L] },
      uSize: { value: style.size }, uTwinkle: { value: style.twinkle },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: false,
  })));
  points.name = 'stars';
  points.frustumCulled = false;
  const group = new THREE.Group();
  group.add(points);
  return {
    group,
    count: n,
    update: (t) => (points.material.uniforms.uTime.value = t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}
