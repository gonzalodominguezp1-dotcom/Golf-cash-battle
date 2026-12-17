// Muros del tema space (familia 'space', La Estación Orbital): mamparo de casco de estación espacial. Solo visual: la
// física (WALL_HALF y los segmentos de wallSegmentsOf) no cambia; el muro mide lo mismo que los demás (2·WALL_HALF de
// ancho y WALL_BODY_H_NEW de alto).
//
// Aspecto: placas de casco de metal gris azulado oscuro con juntas cada SPACE_PANEL m y una junta a media altura, una
// franja de aviso de rayas amarillas y negras en diagonal bajo el borde de arriba, el filo achaflanado con una tira LED
// cian que late despacio y la cara de arriba de chapa oscura con una línea de luz fina. En Medio y Alto, remaches en las
// esquinas de cada placa; en Alto, además un cepillado fino del metal.
//
// Técnica (como casinoWalls.js y stadiumWalls.js):
// - Una sola malla por tramo: el perfil (lados, chaflanes y cara de arriba) extruido a lo largo del tramo, con sus dos
//   tapas. Sin tramos a lo largo: los triángulos no dependen del largo. Sin cara de abajo (va sobre la cubierta).
// - Todo el dibujo va en el sombreador (onBeforeCompile de MeshStandardMaterial) con un atributo por vértice (aSwWall:
//   x real, altura, cara), que sobrevive al troceado del relieve. customProgramCacheKey por calidad.
// - Golpe: hit(x, s) escribe en uno de SPACE_HIT.slots huecos; un destello cian sale de x a lo largo de la tira LED y
//   aclara la franja de aviso. spaceFlashAt hace la misma cuenta en JS (tests).
// - update(t) solo escribe un número (uSwTime): nada se crea por fotograma. Un material por muro (golpe y transparencia
//   por tramo). Determinista: la semilla (opts.seed o el largo) solo desplaza las juntas; sin Math.random.
import * as THREE from 'three';
import { WALL_BODY_H_NEW, WALL_HALF } from './wallsCommon.js';
import { treeLevel } from './treeKit.js';

const W = WALL_HALF;
const H = WALL_BODY_H_NEW;

/** Chaflán del filo de arriba (m), donde va la tira LED. */
export const SPACE_CHAMFER = 0.035;
/** Largo de cada placa del casco (m). */
export const SPACE_PANEL = 0.9;
/** Franja de aviso: de `band[0]` a `band[1]` m de alto, rayas de `stripe` m (en diagonal). */
export const SPACE_BAND = Object.freeze({ band: Object.freeze([0.25, 0.315]), stripe: 0.07 });
/** Destello del golpe: huecos simultáneos, vida (s), velocidad del frente (m/s), anchura y fuerza máxima. */
export const SPACE_HIT = Object.freeze({ slots: 2, life: 0.8, speed: 5, k: 7, maxStrength: 1.5 });
/** Brillo de la tira LED (emissiveIntensity de base). */
export const SPACE_GLOW = 1;

/** Colores por defecto (los de la ficha walls del tema space). */
const DEFAULT_STYLE = { kind: 'space', hull: 0x3a4352, hullDark: 0x232a36, stripeA: 0xffc21f, stripeB: 0x15171c, led: 0x3ff4ff, glow: SPACE_GLOW };

/** Ficha del mamparo del tema (theme.decor.walls) o la de por defecto. */
export const spaceWallStyleOf = (theme) => (theme?.decor?.walls?.kind === 'space' ? theme.decor.walls : DEFAULT_STYLE);

/** Brillo del golpe en x al tiempo t (misma cuenta que el sombreador). hits: [{ x, t0, s }]. */
export function spaceFlashAt(hits, x, t) {
  let f = 0;
  for (const h of hits) {
    const age = t - h.t0;
    if (age < 0 || age > SPACE_HIT.life) continue;
    const front = Math.abs(x - h.x) - age * SPACE_HIT.speed;
    f += h.s * Math.exp(-SPACE_HIT.k * front * front) * (1 - age / SPACE_HIT.life);
  }
  return f;
}

// caras (tercera componente de aSwWall): 0 lado, 1 chaflán (tira LED), 2 arriba, 3 tapa
const FACE = { side: 0, chamfer: 1, top: 2, cap: 3 };

/** Geometría del mamparo: perfil extruido a lo largo de x (de -len/2 a len/2) y dos tapas. No indexada, normales planas. */
export function spaceWallGeometry(len) {
  const half = len / 2, c = SPACE_CHAMFER;
  const pos = [], nor = [], att = [];
  // la cara de arriba guarda z (a lo ancho) en lugar de la altura, que allí es siempre H
  const quad = (p, n, face) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[k]);
      nor.push(...n);
      att.push(p[k][0], face === FACE.top ? p[k][2] : p[k][1], face);
    }
  };
  const s2 = Math.SQRT1_2;
  for (const sz of [1, -1]) {
    // lado: de abajo hasta el chaflán; el orden de los vértices deja la cara hacia fuera
    const side = [[-half, 0, sz * W], [half, 0, sz * W], [half, H - c, sz * W], [-half, H - c, sz * W]];
    const cham = [[-half, H - c, sz * W], [half, H - c, sz * W], [half, H, sz * (W - c)], [-half, H, sz * (W - c)]];
    if (sz < 0) { side.reverse(); cham.reverse(); }
    quad(side, [0, 0, sz], FACE.side);
    quad(cham, [0, s2, sz * s2], FACE.chamfer);
  }
  quad([[-half, H, W - c], [half, H, W - c], [half, H, -(W - c)], [-half, H, -(W - c)]], [0, 1, 0], FACE.top);
  // tapas: hexágono del perfil (en abanico desde el centro de abajo)
  const prof = [[W, 0], [W, H - c], [W - c, H], [-(W - c), H], [-W, H - c], [-W, 0]];
  for (const sx of [1, -1]) {
    const x = sx * half;
    for (let i = 0; i + 1 < prof.length; i++) {
      let tri = [[x, 0, 0], [x, prof[i][1], prof[i][0]], [x, prof[i + 1][1], prof[i + 1][0]]];
      // el perfil va de +z a -z por arriba: en +x hay que darle la vuelta para que la tapa mire hacia fuera
      if (sx > 0) tri = [tri[0], tri[2], tri[1]];
      for (const p of tri) {
        pos.push(...p);
        nor.push(sx, 0, 0);
        att.push(p[0], p[1], FACE.cap);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSwWall', new THREE.Float32BufferAttribute(att, 3));
  return g;
}

const f = (n) => {
  const s = Number(n).toString();
  return /[.e]/.test(s) ? s : s + '.0';
};

const VERT_HEAD = 'attribute vec3 aSwWall;\nvarying vec3 vSwWall;';

function fragmentPatch(level) {
  const q = { low: 0, medium: 1, high: 2 }[level];
  const [b0, b1] = SPACE_BAND.band;
  const head = `varying vec3 vSwWall;
uniform float uSwTime; uniform float uSwSeed; uniform float uSwGlow;
uniform vec3 uSwHull; uniform vec3 uSwHullDark; uniform vec3 uSwStripeA; uniform vec3 uSwStripeB; uniform vec3 uSwLed;
uniform vec4 uSwHits[${SPACE_HIT.slots}];
float swFlash(float x) {
  float fl = 0.0;
  for (int i = 0; i < ${SPACE_HIT.slots}; i++) {
    vec4 h = uSwHits[i];
    float age = uSwTime - h.y;
    if (age < 0.0 || age > ${f(SPACE_HIT.life)}) continue;
    float fr = abs(x - h.x) - age * ${f(SPACE_HIT.speed)};
    fl += h.z * exp(-${f(SPACE_HIT.k)} * fr * fr) * (1.0 - age / ${f(SPACE_HIT.life)});
  }
  return fl;
}`;
  const body = `{
  float swX = vSwWall.x + uSwSeed, swY = vSwWall.y, swFace = vSwWall.z;
  vec3 swCol = uSwHull; float swRough = 0.45; float swMetal = 0.75; vec3 swEmit = vec3(0.0);
  float swFl = swFlash(vSwWall.x);
  // placas: junta vertical cada ${f(SPACE_PANEL)} m y una a media altura
  float swU = fract(swX / ${f(SPACE_PANEL)});
  float swSeam = 1.0 - smoothstep(0.0, 0.012, min(swU, 1.0 - swU) * ${f(SPACE_PANEL)});
  if (swFace < 0.5) swSeam = max(swSeam, 1.0 - smoothstep(0.0, 0.006, abs(swY - 0.13)));
  swCol = mix(uSwHull, uSwHullDark, 0.25 + 0.15 * step(0.5, fract(swX / ${f(SPACE_PANEL * 2)})));
  swCol *= 1.0 - 0.55 * swSeam;
  ${q >= 1 ? `// remaches en las esquinas de cada placa
  vec2 swR = vec2(min(swU, 1.0 - swU) * ${f(SPACE_PANEL)} - 0.035, min(abs(swY - 0.035), abs(swY - 0.215)));
  if (swFace < 0.5) swCol = mix(swCol, uSwHull * 1.6, 1.0 - smoothstep(0.006, 0.009, length(swR)));` : ''}
  ${q >= 2 ? `// cepillado fino a lo largo
  swCol *= 0.94 + 0.06 * fract(sin(floor(swY * 900.0) * 12.9898) * 43758.5453);` : ''}
  if (swFace < 0.5) {
    // franja de aviso: rayas amarillas y negras en diagonal, con un filete oscuro arriba y abajo
    float swIn = step(${f(b0)}, swY) * step(swY, ${f(b1)});
    float swSt = step(0.5, fract((swX + swY) / ${f(SPACE_BAND.stripe * 2)}));
    vec3 swBand = mix(uSwStripeB, uSwStripeA, swSt);
    float swEdge = 1.0 - smoothstep(0.0, 0.005, min(abs(swY - ${f(b0)}), abs(swY - ${f(b1)})));
    swCol = mix(swCol, swBand * (1.0 - 0.6 * swEdge), swIn);
    swRough = mix(swRough, 0.6, swIn); swMetal = mix(swMetal, 0.2, swIn);
    swEmit += uSwStripeA * swSt * swIn * (0.08 + 0.5 * swFl);
  } else if (swFace < 1.5) {
    // tira LED del filo: late despacio
    float swPulse = ${q >= 1 ? '0.85 + 0.15 * sin(uSwTime * 1.6 + vSwWall.x * 0.7)' : '1.0'};
    swCol = uSwLed * 0.35; swRough = 0.25; swMetal = 0.1;
    swEmit += uSwLed * (swPulse + 1.6 * swFl);
  } else if (swFace < 2.5) {
    // cara de arriba: chapa oscura con una línea de luz fina en el centro
    swCol = uSwHullDark * (1.0 - 0.4 * swSeam);
    float swLine = 1.0 - smoothstep(0.004, 0.008, abs(swY));
    swEmit += uSwLed * (0.7 + swFl) * swLine;
  } else {
    swCol = uSwHullDark;
    swEmit += uSwLed * 0.15;
  }
  diffuseColor.rgb = swCol;
}`;
  return { head, body };
}

function patch(mat, uniforms, frag, key) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms); // por referencia: hit/update escriben aquí
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSwWall = aSwWall;');
    // las variables del parche (swRough, swMetal, swEmit) se declaran en main al pintar el color: se usan después
    const bodyOpen = frag.body.replace(/^\{\n/, '').replace(/\n\}$/, '');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${frag.head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${bodyOpen}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = swRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = swMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = swEmit * totalEmissiveRadiance * uSwGlow;');
  };
  mat.customProgramCacheKey = () => key;
}

/** Desplazamiento de las juntas del muro, determinista. */
function wallSeed(seed, len) {
  let a = (seed ?? Math.round(len * 1000)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (((a ^ (a >>> 16)) >>> 0) % 97) / 97;
}

/**
 * Mamparo de casco de estación espacial. Mismo sitio y pivote que los demás muros: el cuerpo va de y = 0 a
 * y = WALL_BODY_H_NEW, centrado en x y z. opts: { level ('low'|'medium'|'high' o 0..2), seed }. Devuelve un Group con
 * userData.wall = { len, mats: [cuerpo], baseEmissive, uniforms, hit(x = 0, strength = 1), update(t, dt) }.
 */
export function makeSpaceWall(len, theme, { level = 'medium', seed } = {}) {
  level = treeLevel(level);
  const s = spaceWallStyleOf(theme);
  const half = len / 2;
  const uniforms = {
    uSwTime: { value: 0 },
    uSwSeed: { value: wallSeed(seed, len) * SPACE_PANEL },
    uSwGlow: { value: 1 },
    uSwHull: { value: new THREE.Color(s.hull) },
    uSwHullDark: { value: new THREE.Color(s.hullDark) },
    uSwStripeA: { value: new THREE.Color(s.stripeA) },
    uSwStripeB: { value: new THREE.Color(s.stripeB) },
    uSwLed: { value: new THREE.Color(s.led) },
    uSwHits: { value: Array.from({ length: SPACE_HIT.slots }, () => new THREE.Vector4(0, -1e4, 0, 0)) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.75, emissive: 0xffffff, emissiveIntensity: s.glow, transparent: true });
  mat.name = 'space-wall';
  patch(mat, uniforms, fragmentPatch(level), `gcb-spacewall|${level}`);

  const body = new THREE.Mesh(spaceWallGeometry(len), mat);
  body.name = 'space-wall-body';
  body.castShadow = body.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'space-wall';
  group.add(body);

  const hits = uniforms.uSwHits.value;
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
      h.set(Math.max(-half, Math.min(half, x)), uniforms.uSwTime.value, Math.max(0, Math.min(SPACE_HIT.maxStrength, strength)), 0);
    },
    /** Avanza la animación al tiempo t (s). Sin asignaciones. */
    update(t, _dt) {
      uniforms.uSwTime.value = t;
    },
  };
  return group;
}
