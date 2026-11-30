import * as THREE from 'three';
import { applyWind } from './wind.js';
import { TAU, lerp, smooth, treeLevel, withRim, vertexLambert, TriBuilder, tube } from './treeKit.js';

// Árboles y rocas volcánicas (Paso V2 de 02-DOCS/wiki/ftd/assets-entorno-1a1.md). Solo lava (`volcano`) y caldera.
//
// - ÁRBOL CALCINADO: tronco negro-carbón quemado, con grietas de brasa tenue (color en el vértice, sin luz
//   propia) y polvo de ceniza en la base; tres formas (en pie, retorcido, partido), ramas muertas cortas y un
//   corte gris de ceniza en la punta. Viento de la capa trunk (casi rígido). Una malla, un material compartido.
// - ROCA VOLCÁNICA: basalto (angular, con facetas y óxido rojizo arriba) o escoria (redondeada, porosa, con
//   motas oscuras). Una malla, sin viento, sin swayRoot. Base plana enterrada un poco.
//
// Criterios del estilo liso (como specials.js y rock.js): Lambert compartido con el color en el vértice,
// presupuesto de triángulos por calidad con ajuste que no tira del rng, y una única tirada del rng recibido
// (la semilla del generador propio): la forma no depende de la calidad y el rng del hoyo no cambia de cuenta.

export const VOLCANIC_RNG_DRAWS = 1;
export const VOLCANIC_TREE_VARIANTS = 3;
// Por debajo del árbol redondo (250/600/1200, roundTree.js) en todas las calidades.
export const VOLCANIC_TREE_BUDGET = { low: 110, medium: 360, high: 720 };
export const VOLCANIC_ROCK_BUDGET = { low: 60, medium: 120, high: 240 };
export const VOLCANIC_ROCK_KINDS = ['basalt', 'scoria'];
export const VOLCANIC_TREE_WIND = { layer: 'trunk', bend: 0.02, height: 2.6 };

export const CHAR = { bark: 0x1c1613, ember: 0x9a3b1a, ash: 0x7a716b, cut: 0x4a423d };
export const ROCK_COLORS = { basalt: 0x2b2725, rust: 0x6b3524, scoria: 0x5a3a2e, speck: 0x1b1614 };

// Escalera de detalle del árbol (tronco: radios x anillos; ramas: radios x anillos)
const TREE_DETAIL = {
  low: { trunk: [5, 4], br: [4, 2] },
  medium: { trunk: [8, 8], br: [6, 4] },
  high: { trunk: [12, 12], br: [8, 5] },
};
// Malla de la roca (SphereGeometry: anchos x alturas)
const ROCK_SEG = {
  low: { w: 6, h: 4 },
  medium: { w: 8, h: 5 },
  high: { w: 12, h: 7 },
};

const UP = new THREE.Vector3(0, 1, 0);

/** Generador propio de 32 bits (una sola tirada del rng recibido lo siembra). */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ownRng = (rng) => mulberry(Math.floor(rng() * 4294967296));

let TREE_MAT = null;
let ROCK_MAT = null;
/** El material de todos los árboles calcinados (color en el vértice, viento casi nulo). */
export function volcanicTreeMaterial() {
  return (TREE_MAT ??= applyWind(withRim(vertexLambert(), 0.1), VOLCANIC_TREE_WIND));
}
/** El material de todas las rocas volcánicas: Lambert con facetas. */
export function volcanicRockMaterial() {
  return (ROCK_MAT ??= vertexLambert({ flatShading: true }));
}

// ---------- árbol calcinado ----------

const TREE_FORMS = [
  { name: 'en pie', h: [2.3, 2.9], r0: [0.13, 0.16], nb: 3, L: [0.5, 0.8], el: [0.7, 1.2], curl: [0, 0.05] },
  { name: 'retorcido', h: [2.0, 2.5], r0: [0.12, 0.15], nb: 2, L: [0.45, 0.7], el: [0.9, 1.3], curl: [0.15, 0.28] },
  { name: 'partido', h: [1.5, 2.0], r0: [0.13, 0.17], nb: 1, L: [0.4, 0.6], el: [0.6, 1.0], curl: [0.02, 0.08] },
];

const range = (r, [a, b]) => lerp(a, b, r());

/** Plan del árbol: todas las tiradas se hacen siempre, en el mismo orden (no depende de la calidad). */
function planTree(r, opts) {
  const R = Array.from({ length: 40 }, () => r());
  const pick = (i) => R[i];
  const variant = Number.isInteger(opts.variant) ? ((opts.variant % 3) + 3) % 3 : Math.floor(pick(0) * 3);
  const F = TREE_FORMS[variant];
  const h = lerp(F.h[0], F.h[1], pick(1));
  const r0 = lerp(F.r0[0], F.r0[1], pick(2));
  const lean = pick(3) * 0.3, la = pick(4) * TAU;
  const curl = lerp(F.curl[0], F.curl[1], pick(5)), turns = lerp(0.8, 1.6, pick(6)), ph = pick(7) * TAU;
  const leanDir = [Math.cos(la), Math.sin(la)];
  const at = (t) => {
    const th = TAU * (turns * t) + ph;
    const ramp = Math.sin((Math.PI / 2) * Math.min(1, t * 1.4));
    return new THREE.Vector3(leanDir[0] * lean * t * t + curl * ramp * (Math.cos(th) - Math.cos(ph)), h * t - 0.04, leanDir[1] * lean * t * t + curl * ramp * (Math.sin(th) - Math.sin(ph)));
  };
  const trunk = { at, tangent: (t, out) => out.copy(at(Math.min(1, t + 1e-3))).sub(at(Math.max(0, t - 1e-3))).normalize() };
  const branches = [];
  for (let i = 0; i < 3; i++) {
    const k = 8 + i * 6;
    if (i < F.nb) {
      branches.push({
        tb: lerp(0.35, 0.8, (i + pick(k)) / 3.2),
        a: pick(k + 1) * TAU,
        el: lerp(F.el[0], F.el[1], pick(k + 2)),
        L: lerp(F.L[0], F.L[1], pick(k + 3)),
        bend: lerp(0.2, 0.5, pick(k + 4)),
        ph: pick(k + 5) * TAU,
      });
    }
  }
  return {
    variant,
    name: F.name,
    p0: pick(30) * TAU,
    h,
    r0,
    trunk,
    branches,
    crackF: lerp(9, 16, pick(31)),
    crackPh: pick(32) * TAU,
    tint: (pick(33) - 0.5) * 0.06,
  };
}

/** Color del tronco: negro-carbón, grietas de brasa tenue y polvo de ceniza en la base. */
function barkColor(p, plan, s = 1) {
  const crack = Math.sin(p.y * plan.crackF + plan.crackPh + 1.7 * Math.sin(p.x * 9 + p.z * 7));
  const c = new THREE.Color(CHAR.bark).offsetHSL(0, 0, plan.tint).multiplyScalar((0.72 + 0.28 * smooth(0, 0.6, p.y)) * s);
  if (crack > 0.82) c.lerp(new THREE.Color(CHAR.ember), 0.25 + 0.45 * Math.min(1, (crack - 0.82) / 0.18));
  c.lerp(new THREE.Color(CHAR.ash), 0.35 * (1 - smooth(0, 0.35, p.y)));
  return c;
}

function buildTree(plan, level, state, count = false) {
  const b = new TriBuilder(plan.p0, count);
  const shadeT = (p, t) => (count ? null : barkColor(p, plan, 1 - 0.25 * t));
  // tronco: se afila y tiene pie ensanchado
  const rAt = (t) => plan.r0 * (1 - 0.5 * t) * (1 + 0.5 * Math.max(0, 1 - t / 0.12) ** 2);
  const rings = tube(b, plan.trunk, rAt, state.trunk[0], state.trunk[1], shadeT);
  // corte plano de la punta, gris de ceniza
  const top = rings[rings.length - 1];
  const Ttop = plan.trunk.tangent(1, new THREE.Vector3());
  const ctr = plan.trunk.at(1);
  const cutCol = new THREE.Color(CHAR.cut);
  const cover = (v, mul) => (count ? v : { ...v, n: Ttop.clone(), c: cutCol.clone().multiplyScalar(mul), w: 0 });
  const c0 = cover({ p: ctr }, 1);
  const M = top.length;
  for (let k = 0; k < M; k++) b.tri(c0, cover(top[k], 0.9), cover(top[(k + 1) % M], 0.9), plan.p0, Ttop);
  // ramas muertas, cortas, sin hojas
  for (const br of plan.branches) {
    const P0 = plan.trunk.at(br.tb).addScaledVector(new THREE.Vector3(Math.cos(br.a), 0, Math.sin(br.a)), -plan.r0 * 0.2);
    const dir = new THREE.Vector3(Math.cos(br.a) * Math.sin(br.el), Math.cos(br.el), Math.sin(br.a) * Math.sin(br.el)).normalize();
    const rb = rAt(br.tb) * 0.45;
    const at = (s) => P0.clone().addScaledVector(dir, br.L * s).addScaledVector(UP, br.bend * br.L * s * s);
    const curve = { at, tangent: (s, out) => out.copy(at(Math.min(1, s + 1e-3))).sub(at(Math.max(0, s - 1e-3))).normalize() };
    tube(b, curve, (s) => rb * (1 - 0.8 * s) + 0.004, state.br[0], state.br[1], count ? () => null : (p) => barkColor(p, plan, 0.9));
  }
  return {
    tris: b.tris,
    make() {
      const g = new THREE.Group();
      const m = new THREE.Mesh(b.geometry(), volcanicTreeMaterial());
      m.castShadow = true;
      g.add(m);
      return g;
    },
  };
}

function fitTree(plan, level) {
  const D = TREE_DETAIL[level];
  const budget = VOLCANIC_TREE_BUDGET[level];
  const state = { trunk: [...D.trunk], br: [...D.br] };
  for (let guard = 0; guard < 64; guard++) {
    if (buildTree(plan, level, state, true).tris <= budget) break;
    if (state.br[1] > 2) state.br[1]--;
    else if (state.trunk[1] > 3) state.trunk[1]--;
    else if (state.br[0] > 3) state.br[0]--;
    else if (state.trunk[0] > 4) state.trunk[0]--;
    else break;
  }
  return { built: buildTree(plan, level, state), state };
}

/**
 * Árbol calcinado (lava y caldera). Devuelve un Group en el origen (base en y = 0, ~1,5-2,9 m) con
 * userData.swayRoot y una sola malla. Gasta SIEMPRE una tirada del rng recibido.
 * - quality: 'low' | 'medium' | 'high', el preset del laboratorio ({ level }), { lod } o 0/1/2
 * - opts: { variant?: 0..2 (en pie, retorcido, partido) }
 */
export function makeVolcanicTree(rng, quality = 'medium', opts = {}) {
  const level = treeLevel(quality);
  const plan = planTree(ownRng(rng), opts);
  const { built, state } = fitTree(plan, level);
  const g = built.make();
  g.userData.swayRoot = true;
  g.userData.volcanicTree = { variant: plan.variant, name: plan.name, level, triangles: built.tris, branches: plan.branches.length, state };
  return g;
}

// ---------- roca volcánica ----------

/**
 * Roca volcánica (lava y caldera). Devuelve un Group en el origen (base plana en y ≈ 0, ~0,3-0,6 m) con una
 * malla. Sin viento ni swayRoot. Gasta SIEMPRE una tirada del rng recibido.
 * - quality: como makeVolcanicTree
 * - opts: { kind?: 'basalt' | 'scoria' } (si no, lo elige la semilla)
 */
export function makeVolcanicRock(rng, quality = 'medium', opts = {}) {
  const level = treeLevel(quality);
  const r = ownRng(rng);
  const R = Array.from({ length: 12 }, () => r());
  const kind = VOLCANIC_ROCK_KINDS.includes(opts.kind) ? opts.kind : R[0] < 0.5 ? 'basalt' : 'scoria';
  const size = lerp(0.3, 0.6, R[1]);
  const sx = lerp(0.9, 1.25, R[2]), sy = kind === 'basalt' ? lerp(0.5, 0.7, R[3]) : lerp(0.65, 0.85, R[3]), sz = lerp(0.8, 1.15, R[4]);
  const ph = [R[5] * TAU, R[6] * TAU, R[7] * TAU];
  const seg = ROCK_SEG[level];
  const geo = new THREE.SphereGeometry(1, seg.w, seg.h);
  const pos = geo.attributes.position;
  const floor = -0.1 * size; // la base se corta plana a 10 % del tamaño bajo el origen
  const basalt = kind === 'basalt';
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // abollado: ondas suaves; el basalto ya sale angular por su `sy` bajo y las facetas planas de flatShading
    const d = 1 + 0.14 * Math.sin(3 * x + ph[0]) * Math.cos(2 * z + ph[1]) + 0.08 * Math.sin(5 * y + ph[2] + x);
    const yy = Math.max(floor, y * d * size * sy);
    pos.setXYZ(i, x * d * size * sx, yy, z * d * size * sz);
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(basalt ? ROCK_COLORS.basalt : ROCK_COLORS.scoria);
  const cRust = new THREE.Color(ROCK_COLORS.rust), cSpeck = new THREE.Color(ROCK_COLORS.speck);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const ny = nor.getY(i);
    const x = pos.getX(i), z = pos.getZ(i);
    const noise = 0.92 + 0.08 * Math.sin(x * 17 + z * 11 + ph[1]);
    c.copy(cBase).multiplyScalar(noise);
    if (basalt) {
      // óxido rojizo en las caras de arriba
      c.lerp(cRust, 0.55 * smooth(0.4, 0.9, ny) * (0.6 + 0.4 * Math.sin(x * 9 + ph[2]) ** 2));
    } else if (Math.sin(x * 31 + z * 27 + ph[0]) > 0.75) {
      // motas oscuras de la escoria
      c.lerp(cSpeck, 0.7);
    }
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, volcanicRockMaterial());
  m.castShadow = true;
  m.position.y = -floor; // la base plana queda en y = 0
  const g = new THREE.Group();
  g.add(m);
  g.userData.volcanicRock = { kind, level, triangles: geo.index ? geo.index.count / 3 : pos.count / 3 };
  return g;
}
