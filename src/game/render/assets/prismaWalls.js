// Muros del tema prisma (familia 'prisma', La Galaxia Arcoíris): un muro fino de luz. Solo visual: la física
// (WALL_HALF y los segmentos de wallSegmentsOf) no cambia; el muro ocupa lo mismo que los demás (2·WALL_HALF de ancho
// en el zócalo y WALL_BODY_H_NEW de alto).
//
// Aspecto: un zócalo de luz, una lámina de cristal índigo y un cordón encendido arriba que pasa de turquesa a violeta a
// lo largo de la pista (sale de la posición en el mundo: los tramos seguidos casan). Al golpear la bola, un destello.
// Una malla por tramo, un material por muro (golpe y transparencia). En La Galaxia Arcoíris los muros los dibuja el
// modelo de Blender (una sola malla); estos se ven si el modelo no carga.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const W = WALL_HALF;
const H = WALL_BODY_H_NEW;

/** Radio del cordón de luz de arriba: el muro es una lámina fina con un zócalo de luz y este cordón. */
export const PRISMA_BEAD = 0.065;
/** Media anchura de la lámina de cristal y alto del zócalo. */
export const PRISMA_FIN = 0.035;
const SKIRT = 0.05;
/** Color: ciclos turquesa-violeta por metro a lo largo de la pista y velocidad (ciclos por segundo). */
export const PRISMA_HUE = Object.freeze({ perMeter: 0.012, speed: 0.06 });
/** Destello del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const PRISMA_HIT = Object.freeze({ slots: 2, life: 0.9, speed: 5, k: 6, maxStrength: 1.5 });
/** Brillo de base (emissiveIntensity). */
export const PRISMA_GLOW = 1;

/** Colores por defecto (los de la ficha walls del tema prisma). */
const DEFAULT_STYLE = { kind: 'prisma', glass: 0x241a58, a: 0x6be8ff, b: 0xc79bff, pulse: 0xffffff, glow: PRISMA_GLOW };

/** Ficha del muro del tema (theme.decor.walls) o la de por defecto. */
export const prismaWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'prisma' ? theme.decor.walls : DEFAULT_STYLE);

/** Mezcla (0..1) entre los dos colores del cordón en (x, z) al tiempo t: 0 = a (turquesa), 1 = b (violeta). */
export function prismaMixAt(x, z, t) {
  const h = (x * 0.6 - z * 0.8) * PRISMA_HUE.perMeter * 10 - t * PRISMA_HUE.speed;
  const f = h - Math.floor(h);
  return f < 0.5 ? f * 2 : 2 - f * 2;
}

/** Brillo del golpe en x al tiempo t (misma cuenta que el sombreador). hits: [{ x, t0, s }]. */
export function prismaFlashAt(hits, x, t) {
  let f = 0;
  for (const h of hits) {
    const age = t - h.t0;
    if (age < 0 || age > PRISMA_HIT.life) continue;
    const front = Math.abs(x - h.x) - age * PRISMA_HIT.speed;
    f += h.s * Math.exp(-PRISMA_HIT.k * front * front) * (1 - age / PRISMA_HIT.life);
  }
  return f;
}

/** Perfil (z, y), de un pie al otro: zócalo a todo lo ancho, lámina fina y cordón redondo arriba. */
export function prismaProfile(seg = 8) {
  const c = H - PRISMA_BEAD;
  const pts = [[-W, 0], [-W, SKIRT], [-PRISMA_FIN, SKIRT + 0.02]];
  const a0 = Math.PI + Math.asin(PRISMA_FIN / PRISMA_BEAD) - Math.PI / 2;
  for (let i = 0; i <= seg; i++) {
    const a = a0 + ((Math.PI - 2 * a0) * i) / seg;
    pts.push([-Math.cos(a) * PRISMA_BEAD, c + Math.sin(a) * PRISMA_BEAD]);
  }
  pts.push([PRISMA_FIN, SKIRT + 0.02], [W, SKIRT], [W, 0]);
  return pts;
}

/** Geometría del muro: el perfil extruido a lo largo de x (de -len/2 a len/2) y dos tapas. */
export function prismaWallGeometry(len, seg = 8) {
  const half = len / 2;
  const prof = prismaProfile(seg);
  const n = prof.length;
  const pos = [], ax = [], ph = [], idx = [];
  const add = (x, y, z) => {
    pos.push(x, y, z);
    ax.push(x);
    ph.push(y);
    return pos.length / 3 - 1;
  };
  for (const x of [-half, half]) for (let i = 0; i < n; i++) add(x, prof[i][1], prof[i][0]);
  for (let i = 0; i < n - 1; i++) idx.push(i, i + 1, n + i, i + 1, n + i + 1, n + i);
  for (const [x, s] of [[-half, -1], [half, 1]]) {
    const base = add(x, SKIRT, 0);
    const first = base + 1;
    for (let i = 0; i < n; i++) add(x, prof[i][1], prof[i][0]);
    for (let i = 0; i < n - 1; i++) {
      if (s > 0) idx.push(base, first + i, first + i + 1);
      else idx.push(base, first + i + 1, first + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRbX', new THREE.Float32BufferAttribute(ax, 1));
  g.setAttribute('aRbH', new THREE.Float32BufferAttribute(ph, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};

const VERT_HEAD = 'attribute float aRbX;\nattribute float aRbH;\nvarying float vRbX;\nvarying float vRbH;\nvarying vec3 vRbWorld;';
const VERT_BODY = 'vRbX = aRbX;\nvRbH = aRbH;\nvRbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;';

function fragmentPatch(level) {
  const q = { low: 0, medium: 1, high: 2 }[level];
  const head = `varying float vRbX; varying float vRbH; varying vec3 vRbWorld;
uniform float uRbTime; uniform float uRbGlow; uniform vec3 uRbGlass; uniform vec3 uRbA; uniform vec3 uRbB; uniform vec3 uRbPulse;
uniform vec4 uRbHits[${PRISMA_HIT.slots}];
float rbFlash(float x) {
  float fl = 0.0;
  for (int i = 0; i < ${PRISMA_HIT.slots}; i++) {
    vec4 h = uRbHits[i];
    float age = uRbTime - h.y;
    if (age < 0.0 || age > ${f(PRISMA_HIT.life)}) continue;
    float fr = abs(x - h.x) - age * ${f(PRISMA_HIT.speed)};
    fl += h.z * exp(-${f(PRISMA_HIT.k)} * fr * fr) * (1.0 - age / ${f(PRISMA_HIT.life)});
  }
  return fl;
}`;
  const body = `{
  float rbS = (vRbWorld.x * 0.6 - vRbWorld.z * 0.8) * ${f(PRISMA_HUE.perMeter * 10)};
  float rbF = fract(rbS - uRbTime * ${f(PRISMA_HUE.speed)});
  vec3 rbCol = mix(uRbA, uRbB, 1.0 - abs(rbF * 2.0 - 1.0));
  float rbFl = rbFlash(vRbX);
  // cordón de arriba y zócalo encendidos; la lámina de en medio, cristal oscuro
  float rbBead = smoothstep(${f(H - 2 * PRISMA_BEAD - 0.01)}, ${f(H - 2 * PRISMA_BEAD + 0.015)}, vRbH);
  float rbSkirt = 1.0 - smoothstep(${f(SKIRT - 0.005)}, ${f(SKIRT + 0.03)}, vRbH);
  float rbLit = max(rbBead, rbSkirt * 0.7);
  ${q >= 1 ? `// pulso blanco que corre por el cordón
  float rbRun = fract(rbS * 0.35 - uRbTime * 0.22);
  float rbPulse = exp(-pow((rbRun - 0.5) * 18.0, 2.0)) * 0.6 * rbBead;` : 'float rbPulse = 0.0;'}
  ${q >= 2 ? `// vetas finas en el cristal
  rbCol *= 0.92 + 0.08 * step(0.5, fract(rbS * 12.0));` : ''}
  vec3 rbEmit = rbCol * (0.1 + 0.75 * rbLit) + uRbPulse * (rbPulse + 1.4 * rbFl);
  diffuseColor.rgb = mix(uRbGlass, rbCol, rbLit);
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
 * Muro fino de luz. Mismo sitio y pivote que los demás muros: el cuerpo va de y = 0 a
 * y = WALL_BODY_H_NEW, centrado en x y z. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con
 * userData.wall = { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makePrismaWall(len, theme, { level = 'medium' } = {}) {
  level = treeLevel(level);
  const s = prismaWallStyleOf(theme);
  const half = len / 2;
  const uniforms = {
    uRbTime: { value: 0 },
    uRbGlow: { value: 1 },
    uRbGlass: { value: new THREE.Color(s.glass) },
    uRbA: { value: new THREE.Color(s.a) },
    uRbB: { value: new THREE.Color(s.b) },
    uRbPulse: { value: new THREE.Color(s.pulse) },
    uRbHits: { value: Array.from({ length: PRISMA_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: s.glow, transparent: true });
  mat.name = 'prisma-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-prismawall|${level}`);

  const body = new THREE.Mesh(prismaWallGeometry(len, level === 'low' ? 4 : 7), mat);
  body.name = 'prisma-wall-body';
  body.castShadow = body.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'prisma-wall';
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
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uRbTime.value, Math.max(0, Math.min(PRISMA_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uRbTime.value = t;
    },
  };
  return group;
}
