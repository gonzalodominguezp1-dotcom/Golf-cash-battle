// Muros del tema rainbow (familia 'rainbow', La Galaxia Arcoíris): barandilla redonda de luz de arcoíris. Solo visual:
// la física (WALL_HALF y los segmentos de wallSegmentsOf) no cambia; el muro mide lo mismo que los demás (2·WALL_HALF
// de ancho y WALL_BODY_H_NEW de alto), pero su perfil es redondo: lados rectos abajo y media caña arriba.
//
// Aspecto: un tubo de cristal de colores que brilla. El color recorre el arcoíris a lo largo de la pista (sale de la
// posición en el mundo, así los tramos seguidos casan) y avanza despacio; por encima pasa de vez en cuando un pulso
// blanco. Al golpear la bola, un destello blanco sale del punto de golpe a lo largo del muro.
//
// Técnica (como spaceWalls.js):
// - Una sola malla por tramo: el perfil extruido a lo largo del tramo, con sus dos tapas. Sin tramos a lo largo: los
//   triángulos no dependen del largo. Sin cara de abajo (va sobre la pista).
// - El color va en el sombreador (onBeforeCompile de MeshStandardMaterial): atributo aRbX (x a lo largo del tramo) para
//   el golpe y la posición en el mundo para el arcoíris. customProgramCacheKey por calidad.
// - update(t) solo escribe un número (uRbTime): nada se crea por fotograma. Un material por muro (golpe y transparencia
//   por tramo). Determinista: sin Math.random.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const W = WALL_HALF;
const H = WALL_BODY_H_NEW;

/** Media caña de arriba: radio = media anchura del muro; los lados rectos llegan hasta H - W. */
export const RAINBOW_ROUND = W;
/** Arcoíris: vueltas de color por metro a lo largo de la pista y velocidad (vueltas por segundo). */
export const RAINBOW_HUE = Object.freeze({ perMeter: 0.045, speed: 0.06 });
/** Destello del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const RAINBOW_HIT = Object.freeze({ slots: 2, life: 0.9, speed: 5, k: 6, maxStrength: 1.5 });
/** Brillo de base (emissiveIntensity). */
export const RAINBOW_GLOW = 1;

/** Colores por defecto (los de la ficha walls del tema rainbow). */
const DEFAULT_STYLE = { kind: 'rainbow', sat: 0.85, light: 0.58, pulse: 0xffffff, glow: RAINBOW_GLOW };

/** Ficha del muro del tema (theme.decor.walls) o la de por defecto. */
export const rainbowWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'rainbow' ? theme.decor.walls : DEFAULT_STYLE);

/** Tono (0..1) del arcoíris en el punto (x, z) del mundo al tiempo t: la misma cuenta que el sombreador. */
export function rainbowHueAt(x, z, t) {
  const h = (x * 0.6 - z * 0.8) * RAINBOW_HUE.perMeter * 10 - t * RAINBOW_HUE.speed;
  return h - Math.floor(h);
}

/** Brillo del golpe en x al tiempo t (misma cuenta que el sombreador). hits: [{ x, t0, s }]. */
export function rainbowFlashAt(hits, x, t) {
  let f = 0;
  for (const h of hits) {
    const age = t - h.t0;
    if (age < 0 || age > RAINBOW_HIT.life) continue;
    const front = Math.abs(x - h.x) - age * RAINBOW_HIT.speed;
    f += h.s * Math.exp(-RAINBOW_HIT.k * front * front) * (1 - age / RAINBOW_HIT.life);
  }
  return f;
}

/** Perfil del muro (z, y), de abajo a la izquierda a abajo a la derecha pasando por arriba: lados y media caña. */
export function rainbowProfile(seg = 8) {
  const pts = [[-W, 0], [-W, H - RAINBOW_ROUND]];
  for (let i = 1; i < seg; i++) {
    const a = Math.PI - (Math.PI * i) / seg;
    pts.push([Math.cos(a) * RAINBOW_ROUND, H - RAINBOW_ROUND + Math.sin(a) * RAINBOW_ROUND]);
  }
  pts.push([W, H - RAINBOW_ROUND], [W, 0]);
  return pts;
}

/** Geometría del muro: perfil redondo extruido a lo largo de x (de -len/2 a len/2) y dos tapas. Indexada, suave. */
export function rainbowWallGeometry(len, seg = 8) {
  const half = len / 2;
  const prof = rainbowProfile(seg);
  const n = prof.length;
  const pos = [], nrm = [], ax = [], idx = [];
  // normales del perfil: lados hacia fuera, la caña hacia su centro
  const normalOf = (i) => {
    const [z, y] = prof[i];
    if (y <= H - RAINBOW_ROUND + 1e-9) return [0, 0, Math.sign(z)];
    const dz = z, dy = y - (H - RAINBOW_ROUND), l = Math.hypot(dz, dy) || 1;
    return [0, dy / l, dz / l];
  };
  for (const x of [-half, half]) {
    for (let i = 0; i < n; i++) {
      pos.push(x, prof[i][1], prof[i][0]);
      nrm.push(...normalOf(i));
      ax.push(x);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i, b = i + 1, c = n + i, d = n + i + 1;
    idx.push(a, b, c, b, d, c);
  }
  // tapas: abanico desde el centro de cada extremo
  for (const [x, s] of [[-half, -1], [half, 1]]) {
    const base = pos.length / 3;
    pos.push(x, H * 0.45, 0);
    nrm.push(s, 0, 0);
    ax.push(x);
    for (let i = 0; i < n; i++) {
      pos.push(x, prof[i][1], prof[i][0]);
      nrm.push(s, 0, 0);
      ax.push(x);
    }
    for (let i = 0; i < n - 1; i++) {
      if (s > 0) idx.push(base, base + 1 + i, base + 2 + i);
      else idx.push(base, base + 2 + i, base + 1 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aRbX', new THREE.Float32BufferAttribute(ax, 1));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};

const VERT_HEAD = 'attribute float aRbX;\nvarying float vRbX;\nvarying vec3 vRbWorld;';
const VERT_BODY = 'vRbX = aRbX;\nvRbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';

function fragmentPatch(level) {
  const q = { low: 0, medium: 1, high: 2 }[level];
  const head = `varying float vRbX; varying vec3 vRbWorld;
uniform float uRbTime; uniform float uRbGlow; uniform float uRbSat; uniform float uRbLight; uniform vec3 uRbPulse;
uniform vec4 uRbHits[${RAINBOW_HIT.slots}];
vec3 rbHsl(float h, float s, float l) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (k - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}
float rbFlash(float x) {
  float fl = 0.0;
  for (int i = 0; i < ${RAINBOW_HIT.slots}; i++) {
    vec4 h = uRbHits[i];
    float age = uRbTime - h.y;
    if (age < 0.0 || age > ${f(RAINBOW_HIT.life)}) continue;
    float fr = abs(x - h.x) - age * ${f(RAINBOW_HIT.speed)};
    fl += h.z * exp(-${f(RAINBOW_HIT.k)} * fr * fr) * (1.0 - age / ${f(RAINBOW_HIT.life)});
  }
  return fl;
}`;
  const body = `{
  float rbS = (vRbWorld.x * 0.6 - vRbWorld.z * 0.8) * ${f(RAINBOW_HUE.perMeter * 10)};
  float rbH = fract(rbS - uRbTime * ${f(RAINBOW_HUE.speed)});
  vec3 rbCol = rbHsl(rbH, uRbSat, uRbLight);
  float rbFl = rbFlash(vRbX);
  // brillo hacia arriba: la caña es más clara (cristal con luz dentro)
  float rbUp = smoothstep(0.1, ${f(H)}, vRbWorld.y);
  ${q >= 1 ? `// pulso blanco que corre por la barandilla
  float rbRun = fract(rbS * 0.35 - uRbTime * 0.22);
  float rbPulse = exp(-pow((rbRun - 0.5) * 18.0, 2.0)) * 0.7;` : 'float rbPulse = 0.0;'}
  ${q >= 2 ? `// franjas finas de cristal
  rbCol *= 0.9 + 0.1 * step(0.5, fract(rbS * 12.0));` : ''}
  vec3 rbEmit = rbCol * (0.45 + 0.4 * rbUp) + uRbPulse * (rbPulse + 1.4 * rbFl);
  diffuseColor.rgb = mix(rbCol, vec3(1.0), 0.15 * rbUp);
}`;
  return { head, body };
}

function patch(mat, uniforms, frag, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit/update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    const bodyOpen = frag.body.replace(/^\{\n/, '').replace(/\n\}$/, '');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${bodyOpen}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = rbEmit * totalEmissiveRadiance * uRbGlow;');
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Barandilla redonda de arcoíris. Mismo sitio y pivote que los demás muros: el cuerpo va de y = 0 a
 * y = WALL_BODY_H_NEW, centrado en x y z. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con
 * userData.wall = { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makeRainbowWall(len, theme, { level = 'medium' } = {}) {
  level = treeLevel(level);
  const s = rainbowWallStyleOf(theme);
  const half = len / 2;
  const uniforms = {
    uRbTime: { value: 0 },
    uRbGlow: { value: 1 },
    uRbSat: { value: s.sat },
    uRbLight: { value: s.light },
    uRbPulse: { value: new THREE.Color(s.pulse) },
    uRbHits: { value: Array.from({ length: RAINBOW_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: s.glow, transparent: true });
  mat.name = 'rainbow-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-rainbowwall|${level}`);

  const body = new THREE.Mesh(rainbowWallGeometry(len, level === 'low' ? 5 : 8), mat);
  body.name = 'rainbow-wall-body';
  body.castShadow = body.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'rainbow-wall';
  group.add(body);

  const hits = uniforms.uRbHits.value;
  let next = 0;
  group.userData.wall = {
    len,
    mats: [mat],
    baseEmissive: s.glow,
    uniforms,
    /** Golpe en x (m desde el centro del tramo, se limita al muro) con fuerza 0..1,5. */
    hit(x = 0, strength = 1) {
      const h = hits[next];
      next = (next + 1) % hits.length;
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uRbTime.value, Math.max(0, Math.min(RAINBOW_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uRbTime.value = t;
    },
  };
  return group;
}
