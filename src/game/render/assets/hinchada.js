// Hinchada del estadio: personas instanciadas (hombres y mujeres, 4 ropas) con cabeza, pelo, cuello, torso, brazos y
// piernas. Dos InstancedMesh (uno por sexo = dos llamadas de dibujo) con una geometría por sexo cuyos vértices llevan
// la "parte" (piel, pelo, camiseta, pantalón, bufanda, zapato, antebrazo) y un peso de brazo. La paleta (colores por
// persona) va en atributos instanciados y el salto en ola y los brazos arriba se calculan en el vertex shader: nada
// de matrices por fotograma en la CPU. Los datos salen de public/models/estadio-crowd.json (build_estadio.py).
//
// Ejes de la persona (metros, sentada, origen en el centro de la cadera sobre la butaca): x lateral, y arriba, z hacia
// donde mira.

import * as THREE from 'three';
import { CROWD_HOP } from '../courseModelRules.js';

export const CROWD_STRIDE = 9;
/** Piel (0..5), pelo (por semilla) y ropas (4 variantes, intercaladas por el JSON). */
export const SKINS = [0xf1c9a5, 0xe8b896, 0xd9a47a, 0xc68c64, 0x8d5a3b, 0x6b4430];
export const HAIRS = [0x15110e, 0x3a2416, 0x6b4428, 0xb98a46, 0x8a3a1c, 0x9a9a9a];
/** shirt/pants/accent (bufanda o rayas); long: mangas largas. Mujeres: shirtW sustituye a shirt si existe. */
export const OUTFITS = [
  { name: 'local', shirt: 0xf2f4f8, pants: 0x23283a, accent: null, long: 0, stripe: 0 }, // camiseta blanca de local
  { name: 'azul', shirt: 0x2a5fd0, pants: 0x1c2540, accent: 0xf2f4f8, long: 0, stripe: 0 }, // camiseta azul + bufanda
  { name: 'sudadera', shirt: 0x2b3140, shirtW: 0x7a2230, pants: 0x5b6270, accent: null, long: 1, stripe: 0 }, // sudadera/chaqueta oscura
  { name: 'visitante', shirt: 0xe3b230, pants: 0x2e3340, accent: 0x15161c, long: 0, stripe: 1 }, // rayas amarillas y negras
];
/** Personas dibujadas por calidad (se toma un prefijo del JSON, que está barajado). */
export const CROWD_COUNT = { low: 250, medium: 560, high: 1400 };

const PART = { skin: 0, hair: 1, shirt: 2, pants: 3, accent: 4, shoe: 5, fore: 6 };

/**
 * JSON de la hinchada -> { count, people: [{ x, y, z, yaw, sex, variant, skin, seed, phase }] }. Descarta lo mal
 * formado (nunca lanza); null si ni siquiera tiene la forma de un fichero de hinchada.
 */
export function parseCrowd(json) {
  if (!json || json.v !== 1 || json.stride !== CROWD_STRIDE || !Array.isArray(json.d)) return null;
  const d = json.d;
  const people = [];
  for (let i = 0; i + CROWD_STRIDE <= d.length; i += CROWD_STRIDE) {
    const [x, y, z, yaw, sex, variant, skin, seed, phase] = d.slice(i, i + CROWD_STRIDE);
    const ok = [x, y, z, yaw, phase].every(Number.isFinite)
      && (sex === 0 || sex === 1) && Number.isInteger(variant) && variant >= 0 && variant < OUTFITS.length
      && Number.isInteger(skin) && skin >= 0 && skin < SKINS.length && Number.isInteger(seed);
    if (ok) people.push({ x, y, z, yaw, sex, variant, skin, seed, phase });
  }
  return { count: people.length, people };
}

/** Cuántas personas dibujar: el prefijo del tope de la calidad ('low' | 'medium' | 'high'), sin pasar del total. */
export function crowdCountFor(total, level = 'high') {
  return Math.min(total, CROWD_COUNT[level] ?? CROWD_COUNT.high);
}

/** Colores (THREE.Color en lineal) de una persona: { skin, hair, shirt, pants, accent, long, stripe }. Determinista. */
export function lookOf(p) {
  const o = OUTFITS[p.variant];
  const k = 1 + (((p.seed * 7) % 17) / 16 - 0.5) * 0.16; // matiz de ropa por persona
  const shirt = new THREE.Color(p.sex === 1 && o.shirtW != null ? o.shirtW : o.shirt).multiplyScalar(k);
  const pants = new THREE.Color(o.pants).multiplyScalar(2 - k);
  return {
    skin: new THREE.Color(SKINS[p.skin]),
    hair: new THREE.Color(HAIRS[(p.seed >> 2) % HAIRS.length]),
    shirt,
    pants,
    accent: o.accent != null ? new THREE.Color(o.accent) : shirt.clone(), // sin bufanda: cuello de la misma camiseta
    long: o.long,
    stripe: o.stripe,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Geometría: lofts de anillos elípticos a lo largo de un camino (con codos en ángulo) + tapas.
// ---------------------------------------------------------------------------------------------------------------
function buildGeometry(spec) {
  const pos = [], nor = [], part = [], arm = [], idx = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  for (const L of spec) {
    const { rings, sides: S, parts, armW = 0, top, bottom } = L;
    const R = rings.length;
    const W = []; // posiciones soldadas: W[r][j] y centros de tapa
    for (let r = 0; r < R; r++) {
      const c = rings[r].c;
      const prev = rings[Math.max(0, r - 1)].c, next = rings[Math.min(R - 1, r + 1)].c;
      const T = norm(sub(next, prev));
      const X = [1, 0, 0];
      const dot = X[0] * T[0] + X[1] * T[1] + X[2] * T[2];
      const U = norm([X[0] - T[0] * dot, X[1] - T[1] * dot, X[2] - T[2] * dot]);
      const V = cross(T, U);
      const ring = [];
      for (let j = 0; j < S; j++) {
        const a = (j / S) * Math.PI * 2;
        const cu = Math.cos(a) * rings[r].rx, sv = Math.sin(a) * rings[r].rz;
        ring.push([c[0] + U[0] * cu + V[0] * sv, c[1] + U[1] * cu + V[1] * sv, c[2] + U[2] * cu + V[2] * sv]);
      }
      W.push(ring);
    }
    const capC = (r, up) => (up ? top?.at : bottom?.at) ?? rings[r].c;
    // caras soldadas (para normales): [a, b, c] con ids de un espacio de soldado
    const wid = (r, j) => r * S + (j % S);
    const topId = R * S, botId = R * S + 1;
    const wpos = (id) => (id < R * S ? W[Math.floor(id / S)][id % S] : id === topId ? capC(R - 1, true) : capC(0, false));
    const faces = []; // [wa, wb, wc, part]
    for (let r = 0; r < R - 1; r++) {
      for (let j = 0; j < S; j++) {
        const a = wid(r, j), b = wid(r, j + 1), c = wid(r + 1, j + 1), d = wid(r + 1, j);
        faces.push([a, b, c, parts[r]], [a, c, d, parts[r]]);
      }
    }
    if (top) for (let j = 0; j < S; j++) faces.push([wid(R - 1, j), wid(R - 1, j + 1), topId, top.part ?? parts[R - 2]]);
    if (bottom) for (let j = 0; j < S; j++) faces.push([wid(0, j + 1), wid(0, j), botId, bottom.part ?? parts[0]]);
    // normales soldadas
    const wn = new Map();
    for (const [a, b, c] of faces) {
      const pa = wpos(a), pb = wpos(b), pc = wpos(c);
      const n = cross(sub(pb, pa), sub(pc, pa));
      for (const id of [a, b, c]) {
        const s = wn.get(id) ?? [0, 0, 0];
        wn.set(id, [s[0] + n[0], s[1] + n[1], s[2] + n[2]]);
      }
    }
    // vértices finales: uno por (id soldado, parte) para que cada parte tenga el suyo
    const out = new Map();
    const vert = (id, pt) => {
      const key = id * 8 + pt;
      let v = out.get(key);
      if (v === undefined) {
        v = pos.length / 3;
        out.set(key, v);
        const p = wpos(id);
        pos.push(...p);
        nor.push(...norm(wn.get(id) ?? [0, 1, 0]));
        part.push(pt);
        arm.push(armW);
      }
      return v;
    };
    for (const [a, b, c, pt] of faces) idx.push(vert(a, pt), vert(b, pt), vert(c, pt));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('aArm', new THREE.Float32BufferAttribute(arm, 1));
  g.setIndex(idx);
  return g;
}

const ring = (y, rx, rz, z = 0, x = 0) => ({ c: [x, y, z], rx, rz });

/** Un brazo (sx = +1 derecho, -1 izquierdo), de arriba abajo: hombro, codo y mano en el regazo; manga y antebrazo. */
function arm(sx, sh, [r0, r1, r2]) {
  return {
    sides: 5, armW: sx, parts: [PART.shirt, PART.fore],
    rings: [
      ring(sh.y, r0, r0, 0, sx * sh.x),
      ring(sh.y - 0.22, r1, r1, 0.02, sx * (sh.x + 0.02)),
      ring(sh.y - 0.36, r2, r2, 0.19, sx * sh.x),
    ],
    bottom: { at: [sx * sh.x, sh.y + 0.02, 0], part: PART.shirt }, // tapa del hombro
    top: { at: [sx * sh.x, sh.y - 0.39, 0.21], part: PART.skin }, // la mano
  };
}

/** Una pierna sentada: cadera -> rodilla (hacia delante) -> tobillo (abajo) -> zapato. */
function legSpec(sx, hipX, rt, rk, ra, rs) {
  return {
    sides: 4, parts: [PART.pants, PART.pants, PART.shoe],
    rings: [
      { c: [sx * hipX, 0.075, 0.0], rx: rt, rz: rt },
      { c: [sx * (hipX + 0.005), 0.09, 0.33], rx: rk, rz: rk },
      { c: [sx * (hipX + 0.005), -0.2, 0.36], rx: ra, rz: ra },
      { c: [sx * (hipX + 0.005), -0.25, 0.42], rx: rs, rz: rs },
    ],
    top: { at: [sx * (hipX + 0.005), -0.25, 0.5], part: PART.shoe },
  };
}

const MAN = () => buildGeometry([
  // torso: caderas/cintura recta -> pecho -> hombros anchos
  { sides: 6, parts: [PART.shirt, PART.shirt], top: { at: [0, 0.57, 0], part: PART.shirt },
    rings: [ring(0.06, 0.16, 0.115), ring(0.32, 0.215, 0.125), ring(0.53, 0.25, 0.105)] },
  // cuello
  { sides: 4, parts: [PART.skin], rings: [ring(0.5, 0.045, 0.045), ring(0.67, 0.043, 0.045, 0.01)] },
  // cabeza (mandíbula ancha) y pelo corto
  { sides: 6, parts: [PART.skin, PART.skin], top: { at: [0, 0.915, 0.012], part: PART.skin },
    rings: [ring(0.69, 0.075, 0.085, 0.012), ring(0.78, 0.097, 0.108, 0.012), ring(0.86, 0.093, 0.102, 0.012)] },
  { sides: 6, parts: [PART.hair], top: { at: [0, 0.935, -0.01], part: PART.hair },
    rings: [ring(0.775, 0.103, 0.116, -0.02), ring(0.86, 0.099, 0.11, -0.012)] },
  // bufanda/cuello de la camiseta
  { sides: 6, parts: [PART.accent], rings: [ring(0.47, 0.27, 0.15), ring(0.6, 0.085, 0.08)] },
  arm(1, { x: 0.26, y: 0.5, z: 0 }, [0.056, 0.047, 0.04]),
  arm(-1, { x: 0.26, y: 0.5, z: 0 }, [0.056, 0.047, 0.04]),
  legSpec(1, 0.085, 0.075, 0.062, 0.046, 0.065),
  legSpec(-1, 0.085, 0.075, 0.062, 0.046, 0.065),
]);

const WOMAN = () => buildGeometry([
  // torso: caderas anchas -> cintura estrecha -> pecho y hombros menores
  { sides: 6, parts: [PART.shirt, PART.shirt], top: { at: [0, 0.5, 0], part: PART.shirt },
    rings: [ring(0.06, 0.2, 0.13), ring(0.27, 0.105, 0.085), ring(0.46, 0.15, 0.105, 0.005)] },
  { sides: 4, parts: [PART.skin], rings: [ring(0.45, 0.033, 0.035), ring(0.62, 0.032, 0.035, 0.01)] },
  // cabeza más pequeña y redonda, mentón estrecho; melena
  { sides: 6, parts: [PART.skin, PART.skin], top: { at: [0, 0.885, 0.01], part: PART.skin },
    rings: [ring(0.66, 0.056, 0.07, 0.012), ring(0.745, 0.087, 0.1, 0.012), ring(0.82, 0.088, 0.099, 0.012)] },
  { sides: 6, parts: [PART.hair, PART.hair], top: { at: [0, 0.9, -0.012], part: PART.hair },
    rings: [ring(0.5, 0.1, 0.055, -0.115), ring(0.72, 0.106, 0.115, -0.035), ring(0.815, 0.101, 0.11, -0.015)] },
  { sides: 6, parts: [PART.accent], rings: [ring(0.42, 0.185, 0.13), ring(0.54, 0.07, 0.065)] },
  arm(1, { x: 0.17, y: 0.46, z: 0 }, [0.04, 0.033, 0.028]),
  arm(-1, { x: 0.17, y: 0.46, z: 0 }, [0.04, 0.033, 0.028]),
  legSpec(1, 0.075, 0.066, 0.052, 0.04, 0.055),
  legSpec(-1, 0.075, 0.066, 0.052, 0.04, 0.055),
]);

const SHOULDER = { man: [0.26, 0.5, 0], woman: [0.17, 0.46, 0] };
const SCALE = { man: 1, woman: 0.94 };

/** Triángulos de una persona de cada sexo (para pruebas y para saber el coste). */
export function trianglesPerPerson() {
  const m = MAN(), w = WOMAN();
  const r = { man: m.index.count / 3, woman: w.index.count / 3 };
  m.dispose(); w.dispose();
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// Material: Lambert con color por parte/persona y animación en el vertex shader.
// ---------------------------------------------------------------------------------------------------------------
const GLSL_CHEER = `
float gcbCheer(float t, float ph) {
  float hop = sin(t * ${CROWD_HOP.rate.toFixed(4)} * 6.2831853 + ph);
  float burst = hop > 0.0 ? hop * hop : 0.0;
  float wave = 0.5 + 0.5 * sin(t * ${CROWD_HOP.wave.toFixed(4)} - ph);
  return burst * (0.25 + 0.75 * wave * wave);
}`;

/** Trozos de GLSL (exportados para que las pruebas comprueben que repiten crowdHop). */
export const HINCHADA_GLSL = { cheer: GLSL_CHEER, amp: CROWD_HOP.amp.toFixed(4) };

function makeMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart; attribute float aArm;
attribute vec3 aSkin; attribute vec3 aHair; attribute vec3 aShirt; attribute vec3 aPants; attribute vec3 aAccent;
attribute vec4 aMisc; // fase, mangas largas, rayas, -
uniform float uTime; uniform float uAnim; uniform vec3 uShoulder;
varying vec3 vCol; varying vec3 vStripe; varying float vLy;
${GLSL_CHEER}`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
float cheer = uAnim * gcbCheer(uTime, aMisc.x);
if (aArm != 0.0) {
  vec3 pv = vec3(sign(aArm) * uShoulder.x, uShoulder.y, 0.0);
  vec3 rel = transformed - pv;
  float ang = sign(aArm) * smoothstep(0.05, 0.55, cheer) * 2.7;
  float cs = cos(ang), sn = sin(ang);
  rel.xy = vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs);
  transformed = pv + rel;
}
transformed.y += cheer * ${HINCHADA_GLSL.amp};`)
      .replace('#include <color_vertex>', `#include <color_vertex>
vec3 c = aSkin;
if (aPart > 0.5) c = aHair;
if (aPart > 1.5) c = aShirt;
if (aPart > 2.5) c = aPants;
if (aPart > 3.5) c = aAccent;
if (aPart > 4.5) c = vec3(0.012);
if (aPart > 5.5) c = mix(aSkin, aShirt, aMisc.y);
vCol = c;
vLy = position.y;
vStripe = (aPart > 1.5 && aPart < 2.5 && aMisc.z > 0.5) ? aAccent : c;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying vec3 vStripe; varying float vLy;\nuniform float uGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 gcbCol = fract(vLy * 12.0) > 0.5 ? vStripe : vCol;\ndiffuseColor.rgb *= gcbCol;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gcbCol * uGlow;');
  };
  m.customProgramCacheKey = () => 'gcb-hinchada';
  return m;
}

/**
 * Construye la hinchada. people: de parseCrowd; opts: { level: 'low'|'medium'|'high', animate }.
 * Devuelve { group, count, draws, update(t), dispose() } (group: Group con los dos InstancedMesh, sin sombras).
 */
export function createHinchada(people, { level = 'high', animate = true } = {}) {
  const n = crowdCountFor(people.length, level);
  const list = people.slice(0, n);
  const time = { value: 0 };
  const anim = { value: animate ? 1 : 0 };
  const glow = { value: 0.3 };
  const group = new THREE.Group();
  group.name = 'hinchada';
  const meshes = [];
  const mat4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [sex, build, key] of [[0, MAN, 'man'], [1, WOMAN, 'woman']]) {
    const mine = list.filter((x) => x.sex === sex);
    if (!mine.length) continue;
    const geo = build();
    const N = mine.length;
    const arr = { skin: new Float32Array(N * 3), hair: new Float32Array(N * 3), shirt: new Float32Array(N * 3), pants: new Float32Array(N * 3), accent: new Float32Array(N * 3), misc: new Float32Array(N * 4) };
    const mat = makeMaterial({ uTime: time, uAnim: anim, uGlow: glow, uShoulder: { value: new THREE.Vector3(...SHOULDER[key]) } });
    const mesh = new THREE.InstancedMesh(geo, mat, N);
    mesh.name = `hinchada_${key}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mine.forEach((it, i) => {
      const look = lookOf(it);
      const k = SCALE[key] * (0.94 + (((it.seed * 13) % 11) / 10) * 0.1);
      q.setFromAxisAngle(up, it.yaw);
      mat4.compose(p.set(it.x, it.y, it.z), q, s.set(k, k, k));
      mesh.setMatrixAt(i, mat4);
      look.skin.toArray(arr.skin, i * 3); look.hair.toArray(arr.hair, i * 3); look.shirt.toArray(arr.shirt, i * 3);
      look.pants.toArray(arr.pants, i * 3); look.accent.toArray(arr.accent, i * 3);
      arr.misc.set([it.phase, look.long, look.stripe, 0], i * 4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(arr.skin, 3));
    geo.setAttribute('aHair', new THREE.InstancedBufferAttribute(arr.hair, 3));
    geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(arr.shirt, 3));
    geo.setAttribute('aPants', new THREE.InstancedBufferAttribute(arr.pants, 3));
    geo.setAttribute('aAccent', new THREE.InstancedBufferAttribute(arr.accent, 3));
    geo.setAttribute('aMisc', new THREE.InstancedBufferAttribute(arr.misc, 4));
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 1; // el salto y los brazos arriba se calculan en la GPU
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    meshes.push(mesh);
  }
  return {
    group,
    count: list.length,
    draws: meshes.length,
    update(t) { time.value = t; },
    dispose() {
      group.removeFromParent();
      for (const m of meshes) { m.geometry.dispose(); m.material.dispose(); m.dispose(); }
      meshes.length = 0;
    },
  };
}
