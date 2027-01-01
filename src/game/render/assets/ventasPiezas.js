import * as THREE from 'three';
import { BLADE_HALF, windmillBlocks } from '../../physics.js';
import { cached } from '../textureCache.js';
import { decorLevel } from './decorKit.js';

// Piezas de La Plaza de Las Ventas: toros, banderillas, muleta, capotes, barro y bolardos. SOLO ASPECTO: la física no lee
// nada de aquí. Las montan obstaculos.js, molinos.js, aceleradores.js y bunkeres.js; este fichero no importa ninguno de ellos.
//
// - Toro: la piel es una superficie implícita (músculos que se funden entre sí) convertida en malla al construirla. Va
//   agachado, embistiendo: a la altura de la bola llena su caja y lo que asoma (cuernos) queda por encima de TORO_LOW.
// - Banderilla: papel rizado en tiras de verdad; nada pasa de `half` a los lados ni de `len` a lo largo.
// - Muleta: su bajo toca el suelo si y solo si windmillBlocks (muletaPose es pura y la usa el test).
// - Capote y barro: la bola pasa por encima; no salen de su rectángulo.
// - Texturas por píxel, sin canvas (DataTexture): se calculan igual en el navegador y en node. Pasan por la caché de siempre.
// - Sin rng: todo sale de hash(índice). La calidad cambia la malla, el tamaño de las texturas y el material.

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
const col = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const pick = (level, low, medium, high) => ({ low, medium, high })[level];

/** Fichas por defecto. theme.decor.obstacles, .mill, .boost y .bunker pueden cambiar cualquier campo. */
export const VENTAS = {
  obstacles: {
    kind: 'toro', colors: [0xc8102e, 0xf2c230, 0x1f7a3a], body: 0x191210, trim: 0xe4d6b4, warn: [0xc8102e, 0xf2efe6], glow: 0, warnGlow: 0,
    pelo: 0x191210, lomo: 0x2b1c13, hocico: 0x2a2220, polvo: 0xb08a55, cuerno: 0xe4d6b4, punta: 0x1d1815, pezuna: 0x17120f,
    divisas: [[0xc8102e, 0xf2c230], [0x1f7a3a, 0xf2efe6], [0x1d4fa3, 0xf2efe6]],
    papel: [[0xc8102e, 0xf4bd17, 0xf4bd17, 0xc8102e], [0xf5f1e8, 0xc8102e], [0x12833f, 0xf5f1e8]],
    palo: 0xb98a55, acero: 0xb9bec4, granito: 0x9b968e,
  },
  mill: { kind: 'muleta', cloth: 0xb80f1c, hem: 0x8f0a15, wood: 0xa87845, cord: 0xcdb88c },
  boost: { kind: 'capote', out: 0xe8407f, lining: 0xf3b91b, stitch: 0xffe3ef },
  bunker: { kind: 'barro', wet: 0x4b2e1a, dark: 0x25160c, dry: 0x7f5a34 },
};
/** Por debajo de esta altura, nada del toro sale de su caja. */
export const TORO_LOW = 0.3;
export const TORO_TOP = 1.32;
/** Topes de triángulos por pieza y calidad (los fija el test). */
export const VENTAS_BUDGET = {
  toro: { low: 3000, medium: 8000, high: 14000 },
  banderilla: { low: 2150, medium: 5800, high: 11000 },
  bolardo: { low: 280, medium: 620, high: 1100 },
  muleta: { low: 1000, medium: 2400, high: 3800 },
  capote: { low: 1700, medium: 3500, high: 5900 },
  colgado: { low: 200, medium: 700, high: 1500 },
  barro: { low: 260, medium: 800, high: 1700 },
};

// ---------- texturas ----------

/** Ruido de valor que se repite cada `per` celdas. */
function noise(x, y, per = 1e6, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const x0 = ((ix % per) + per) % per + seed * 13, x1 = (((ix + 1) % per) + per) % per + seed * 13, y0 = ((iy % per) + per) % per, y1 = (((iy + 1) % per) + per) % per;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(x0, y0), hash(x1, y0), u), mix(hash(x0, y1), hash(x1, y1), u), v);
}
const fbm = (x, y, per, oct = 3, seed = 0) => {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y, per, seed + i); n += a; x *= 2; y *= 2; per *= 2; a *= 0.5; }
  return s / n;
};

function dataTexture(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
/**
 * Color, normales y rugosidad a partir de una función por píxel: fn(u, v) escribe en `o` { h (alto, m), r, g, b, a (0..1,
 * sRGB), rough }. `size` = [ancho, alto] en metros de la tesela: con ella el relieve sale a su escala real.
 */
function bake(w, h, size, fn, { wrap = true, relief = 1 } = {}) {
  const map = new Uint8Array(w * h * 4), nor = new Uint8Array(w * h * 4), rou = new Uint8Array(w * h * 4), H = new Float32Array(w * h);
  const o = { h: 0, r: 1, g: 1, b: 1, a: 1, rough: 1 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    o.a = 1;
    fn((x + 0.5) / w, (y + 0.5) / h, o);
    H[i] = o.h;
    const j = i * 4;
    map[j] = clamp(o.r) * 255 + 0.5;
    map[j + 1] = clamp(o.g) * 255 + 0.5;
    map[j + 2] = clamp(o.b) * 255 + 0.5;
    map[j + 3] = clamp(o.a) * 255 + 0.5;
    rou[j] = rou[j + 1] = clamp(o.rough) * 255 + 0.5;
    rou[j + 3] = 255;
  }
  const at = (x, y) => (wrap ? H[((y + h) % h) * w + ((x + w) % w)] : H[clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)]);
  const kx = (relief * w) / (2 * size[0]), ky = (relief * h) / (2 * size[1]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * kx, dy = (at(x, y + 1) - at(x, y - 1)) * ky, l = Math.sqrt(dx * dx + dy * dy + 1), j = (y * w + x) * 4;
    nor[j] = (-dx / l) * 127.5 + 128;
    nor[j + 1] = (-dy / l) * 127.5 + 128;
    nor[j + 2] = 127.5 / l + 128;
    nor[j + 3] = 255;
  }
  return { map: dataTexture(map, w, h, true), normalMap: dataTexture(nor, w, h), roughnessMap: dataTexture(rou, w, h) };
}
const grey = (o, v) => { o.r = o.g = o.b = v; };
const side = (level) => pick(level, 64, 128, 256);
const PAINT = {
  // pelo corto peinado a lo largo de u; la tesela mide 0,36 m
  pelo: (u, v, o) => {
    const lean = (noise(u * 6, v * 6, 6) - 0.5) * 0.06, s = noise(u * 14, (v + lean) * 110, 110, 3), t = noise(u * 26 + 5, (v + lean) * 60, 60, 7);
    o.h = 0.0011 * s + 0.0011 * t;
    grey(o, 0.72 + 0.18 * s + 0.1 * fbm(u * 5, v * 5, 5));
    o.rough = 0.66 - 0.16 * s;
  },
  // papel rizado: arrugas finas a lo ancho de la tira; 0,12 m
  papel: (u, v, o) => {
    const w = noise(u * 34, v * 5, 34, 2) * 0.6 + noise(u * 64, v * 9, 64, 5) * 0.4;
    o.h = 0.0011 * w;
    grey(o, 0.8 + 0.2 * w);
    o.rough = 0.86;
  },
  // madera de haya: veta a lo largo de u; 0,6 m
  madera: (u, v, o) => {
    const g = noise(u * 4 + 2 * noise(u * 3, v * 3, 3), v * 34, 34, 1), p = noise(u * 40, v * 90, 90, 4);
    o.h = 0.0005 * g + 0.0003 * p;
    const k = 0.7 + 0.24 * g + 0.08 * p;
    [o.r, o.g, o.b] = [k, k * 0.97, k * 0.92];
    o.rough = 0.5 + 0.2 * g;
  },
  // tejido de percal o franela, con la trama a la vista solo de cerca; 0,12 m
  pano: (u, v, o) => {
    const n = 22, a = Math.sin(u * n * TAU), b = Math.sin(v * n * TAU), slub = fbm(u * 6, v * 6, 6);
    o.h = 0.00005 * (a * b) + 0.0007 * slub;
    grey(o, 0.86 + 0.06 * a * b + 0.1 * (slub - 0.5));
    o.rough = 0.82 + 0.1 * slub;
  },
  // granito abujardado; 0,3 m
  granito: (u, v, o) => {
    const s = noise(u * 60, v * 60, 60, 3), t = noise(u * 34, v * 34, 34, 8);
    o.h = 0.0016 * s + 0.001 * t;
    grey(o, 0.78 + 0.2 * (t - 0.5) - (s > 0.8 ? 0.34 : 0) + (t > 0.84 ? 0.16 : 0));
    o.rough = 0.84 - (t > 0.84 ? 0.3 : 0);
  },
};
const SIZE = { pelo: 0.36, papel: 0.12, madera: 0.6, pano: 0.12, granito: 0.3 };
const maps = (name, level) => cached(`ventas-${name}`, [level], 8, () => bake(side(level), side(level), [SIZE[name], SIZE[name]], PAINT[name]));

/**
 * Material con luz física. En Bajo, el estándar (sin entorno que reflejar, un metal puro saldría negro); en Medio y Alto se
 * añaden los campos de `rich` (terciopelo, barniz). `cloth` = lleva color por vértice y se ve por las dos caras.
 */
function material(level, base, rich = null) {
  const M = level === 'low' || !rich ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
  return new M({ vertexColors: true, transparent: true, ...base, ...(M === THREE.MeshPhysicalMaterial ? rich : {}) });
}
/**
 * Retoques al material estándar. sky: cuánto refleja del entorno (con scene.environment, three no hace caso a
 * envMapIntensity del material); glow: parte de su color por vértice que emite, para que en sombra no vire.
 */
function patch(mat, { sky = 1, glow = 0 }) {
  mat.onBeforeCompile = (sh) => {
    if (sky !== 1) sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(/(vec3 getIBLRadiance[\s\S]*?)\* envMapIntensity/, `$1* envMapIntensity * ${sky.toFixed(3)}`));
    if (glow) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`);
  };
  mat.customProgramCacheKey = () => `ventas-${sky}-${glow}`;
  return mat;
}
const metalness = (level, k) => (level === 'low' ? k * 0.3 : k);

// ---------- mallas ----------

/** Constructor con índice: posición, normal, color y uv. */
class Build {
  constructor() { Object.assign(this, { p: [], n: [], c: [], t: [], i: [] }); }
  get count() { return this.p.length / 3; }
  v(p, n, c, u = 0, w = 0) { this.p.push(...p); this.n.push(...n); this.c.push(c.r, c.g, c.b); this.t.push(u, w); return this.count - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  /** Rejilla de (nu + 1) x (nv + 1) vértices ya puestos desde `from`. */
  grid(from, nu, nv) {
    for (let j = 0; j < nv; j++) for (let k = 0; k < nu; k++) {
      const a = from + j * (nu + 1) + k, b = a + nu + 1;
      this.face(a, a + 1, b);
      this.face(b, a + 1, b + 1);
    }
  }
  /** Triángulo ordenado para que su cara mire hacia donde apuntan sus normales. */
  face(a, b, c) {
    const { p, n } = this, u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
    const d = (u[1] * v[2] - u[2] * v[1]) * n[a * 3] + (u[2] * v[0] - u[0] * v[2]) * n[a * 3 + 1] + (u[0] * v[1] - u[1] * v[0]) * n[a * 3 + 2];
    d < 0 ? this.i.push(a, c, b) : this.i.push(a, b, c);
  }
  /**
   * Tubo por los puntos `path`, de radio r(k) y color c(k, ángulo); `flat` aplasta la sección en su segundo eje. Las puntas
   * con radio 0 cierran solas; `caps` cierra las demás. uv en metros / tesela.
   */
  tube(path, r, sides, c, { flat = 1, caps = false, tile = 0.3, ref = [0, 1, 0] } = {}) {
    const from = this.count, P = path.map((q) => new THREE.Vector3(...q)), R = new THREE.Vector3(...ref), T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();
    let len = 0;
    const ends = [];
    P.forEach((q, k) => {
      if (k) len += q.distanceTo(P[k - 1]);
      T.subVectors(P[Math.min(P.length - 1, k + 1)], P[Math.max(0, k - 1)]).normalize();
      U.crossVectors(R, T).normalize();
      V.crossVectors(T, U);
      const rad = r(k), prev = r(Math.max(0, k - 1)), next = r(Math.min(P.length - 1, k + 1));
      const run = P[Math.min(P.length - 1, k + 1)].distanceTo(P[Math.max(0, k - 1)]) || 1, slope = (prev - next) / run;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * TAU, x = Math.cos(a), y = Math.sin(a);
        const n = new THREE.Vector3().addScaledVector(U, x * flat).addScaledVector(V, y).normalize().addScaledVector(T, slope).normalize();
        this.v([q.x + (U.x * x + V.x * y * flat) * rad, q.y + (U.y * x + V.y * y * flat) * rad, q.z + (U.z * x + V.z * y * flat) * rad], [n.x, n.y, n.z], c(k, a), len / tile, (s / sides) * Math.max(1, Math.round((TAU * rad) / tile)));
      }
      if (caps && (k === 0 || k === P.length - 1)) ends.push([q.clone(), T.clone().multiplyScalar(k ? 1 : -1), k]);
    });
    for (let j = 0; j + 1 < P.length; j++) for (let s = 0; s < sides; s++) {
      const a = from + j * (sides + 1) + s, b = a + sides + 1;
      if (r(j) > 1e-6) this.i.push(a, a + 1, b);
      if (r(j + 1) > 1e-6) this.i.push(b, a + 1, b + 1);
    }
    for (const [q, n, k] of ends) {
      if (r(k) < 1e-6) continue;
      const ring = from + k * (sides + 1), m = this.v([q.x, q.y, q.z], [n.x, n.y, n.z], c(k, 0)), base = this.count;
      for (let s = 0; s <= sides; s++) this.v(this.p.slice((ring + s) * 3, (ring + s) * 3 + 3), [n.x, n.y, n.z], c(k, 0));
      for (let s = 0; s < sides; s++) k ? this.i.push(m, base + s, base + s + 1) : this.i.push(m, base + s + 1, base + s);
    }
  }
  /** Pieza torneada en torno al eje y que pasa por `at`: pts = [[r, y, color], ...] de abajo arriba. */
  lathe(pts, sides, at = [0, 0, 0], tile = 0.3) {
    this.tube(pts.map(([, y], k) => [at[0], at[1] + y + k * 1e-7, at[2]]), (k) => pts[k][0], sides, (k) => pts[k][2], { ref: [1, 0, 0], tile });
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.t, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
const mesh = (geo, mat, name) => {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = m.receiveShadow = true;
  m.raycast = () => {};
  return m;
};
/** Grupo como los de obstaculos.js: userData.mats para transparentarlo cuando tapa la bola. */
function pack(name, parts, extra = {}) {
  const group = new THREE.Group();
  group.name = name;
  group.add(...parts);
  const mats = new Set();
  group.traverse((o) => o.material && mats.add(o.material));
  Object.assign(group.userData, { mats: [...mats], ...extra });
  return group;
}

// ---------- toro ----------
// Medidas para una caja de 1,9 x 0,8 (cabeza hacia +x); con otra caja se escala. Cada músculo es un elipsoide o un cono
// redondeado y todos se funden con un mínimo suave. El cuerpo se mide desde RISE: las patas lo levantan del suelo.
const RISE = 0.27;
/** Caja de choque que le toca: la de las pezuñas. La cabeza y la grupa vuelan por encima de la bola. */
export const TORO_BOX = [1.6, 0.7];

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ball = (c, r, k = 0.1) => ({ k, d: (x, y, z) => {
  const X = (x - c[0]) / r[0], Y = (y - c[1]) / r[1], Z = (z - c[2]) / r[2], a = Math.sqrt(X * X + Y * Y + Z * Z), U = X / r[0], V = Y / r[1], W = Z / r[2], b = Math.sqrt(U * U + V * V + W * W);
  return b < 1e-6 ? -Math.min(...r) : (a * (a - 1)) / b;
} });
const limb = (a, b, ra, rb, k = 0.08) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return { k, d: (x, y, z) => {
    const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l);
    const X = x - a[0] - d[0] * t, Y = y - a[1] - d[1] * t, Z = z - a[2] - d[2] * t;
    return Math.sqrt(X * X + Y * Y + Z * Z) - mix(ra, rb, t);
  } };
};
/** Caja de cantos redondos: medios lados h, canto r. */
const slab = (c, h, r, k) => ({ k, d: (x, y, z) => {
  const X = Math.abs(x - c[0]) - h[0] + r, Y = Math.abs(y - c[1]) - h[1] + r, Z = Math.abs(z - c[2]) - h[2] + r, a = Math.max(X, 0), b = Math.max(Y, 0), e = Math.max(Z, 0);
  return Math.sqrt(a * a + b * b + e * e) + Math.min(Math.max(X, Y, Z), 0) - r;
} });
const TRUNK = [ball([0, 0.47, 0], [0.62, 0.3, 0.32]), ball([-0.12, 0.6, 0], [0.6, 0.16, 0.25], 0.12)];
const FRONT = [
  ball([0.48, 0.42, 0], [0.31, 0.35, 0.33], 0.12), // pecho
  ball([0.4, 0.78, 0], [0.31, 0.21, 0.185], 0.11), // morrillo
  limb([0.45, 0.68, 0], [0.7, 0.57, 0], 0.24, 0.17, 0.1), // cuello
  ball([0.47, 0.52, 0.25], [0.17, 0.27, 0.115], 0.045), // paletilla
  limb([0.46, 0.45, 0.21], [0.43, 0.33, 0.235], 0.125, 0.09, 0.07), // brazo, hasta el codo
  ball([0.64, 0.5, 0.2], [0.1, 0.17, 0.1], 0.05), // punta del hombro
  ball([0.63, 0.3, 0], [0.17, 0.2, 0.055], 0.06), // papada
  limb([0.71, 0.57, 0], [0.785, 0.42, 0], 0.138, 0.1, 0.03), // frente
  limb([0.785, 0.42, 0], [0.856, 0.2, 0], 0.092, 0.066, 0.02), // cara
  ball([0.755, 0.38, 0.07], [0.075, 0.1, 0.045], 0.02), // quijada
  ball([0.868, 0.185, 0], [0.066, 0.06, 0.1], 0.015), // hocico
  ball([0.888, 0.215, 0.05], [0.032, 0.028, 0.03], 0.02), // aletas de la nariz
  ball([0.74, 0.67, 0], [0.1, 0.07, 0.125], 0.035), // testuz rizado
  ball([0.79, 0.475, 0.088], [0.045, 0.032, 0.035], 0.025), // arco del ojo
];
const REAR = [
  ball([-0.53, 0.55, 0], [0.37, 0.29, 0.32], 0.12), // grupa
  ball([-0.6, 0.5, 0.21], [0.21, 0.27, 0.15], 0.05), // anca
  ball([-0.68, 0.78, 0], [0.17, 0.075, 0.08], 0.09), // nacimiento de la cola
  limb([-0.57, 0.46, 0.2], [-0.5, 0.31, 0.225], 0.155, 0.105, 0.08), // muslo, hasta la babilla
];
const BULL = [...TRUNK, ...FRONT, ...REAR];
const bullField = (x, y, z) => {
  z = Math.abs(z);
  let d = 9;
  for (const q of BULL) d = smin(d, q.d(x, y, z), q.k);
  return d;
};
const grad = (f, x, y, z, e = 0.004) => {
  const g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l];
};
/** Lleva un punto a la superficie; devuelve [punto, normal]. */
function settle(f, p, steps = 4) {
  let q = [...p], n = grad(f, ...q);
  for (let i = 0; i < steps; i++) {
    const d = f(...q);
    q = q.map((v, k) => v - n[k] * d * 0.85);
    n = grad(f, ...q);
  }
  return [q, n];
}
/** Malla de la superficie f = 0 en la caja [min, max] con celdas de `h` (surface nets: un vértice por celda cortada). */
function skin(f, min, max, h) {
  const n = min.map((v, k) => Math.ceil((max[k] - v) / h) + 1), [nx, ny, nz] = n, id = (i, j, k) => i + nx * (j + ny * k);
  const D = new Float32Array(nx * ny * nz), cell = new Int32Array(D.length).fill(-1), P = [], I = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[id(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    let s = [0, 0, 0], m = 0;
    const edge = (a, b) => {
      const da = D[id(i + a[0], j + a[1], k + a[2])], db = D[id(i + b[0], j + b[1], k + b[2])];
      if (da < 0 === db < 0) return;
      const t = da / (da - db);
      s = s.map((v, q) => v + mix(a[q], b[q], t));
      m++;
    };
    for (const a of [0, 1]) for (const b of [0, 1]) { edge([0, a, b], [1, a, b]); edge([a, 0, b], [a, 1, b]); edge([a, b, 0], [a, b, 1]); }
    if (!m) continue;
    cell[id(i, j, k)] = P.length;
    P.push([min[0] + (i + s[0] / m) * h, min[1] + (j + s[1] / m) * h, min[2] + (k + s[2] / m) * h]);
  }
  const step = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    for (let a = 0; a < 3; a++) {
      const d0 = D[id(i, j, k)], [u, v] = [step[(a + 1) % 3], step[(a + 2) % 3]], e = step[a], d1 = D[id(i + e[0], j + e[1], k + e[2])];
      if (d0 < 0 === d1 < 0) continue;
      const at = (x, y) => cell[id(i - u[0] * x - v[0] * y, j - u[1] * x - v[1] * y, k - u[2] * x - v[2] * y)];
      const q = [at(1, 1), at(0, 1), at(0, 0), at(1, 0)];
      if (q.includes(-1)) continue;
      if (d0 < 0) I.push(q[0], q[1], q[2], q[0], q[2], q[3]); else I.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return { P, I };
}
const CELL = { low: 0.087, medium: 0.054, high: 0.04 };
const bullCache = new Map(); // la piel cuesta unos milisegundos: una vez por calidad

function bullSkin(level) {
  if (bullCache.has(level)) return bullCache.get(level);
  const f = bullField, h = CELL[level], raw = skin(f, [-1.1, -0.1, -0.58], [1.1, 1.12, 0.58], h);
  const P = [], N = [];
  for (const p of raw.P) {
    const [q, n] = settle(f, p, 2);
    P.push(q);
    N.push(n);
  }
  const out = { f, P, N, I: raw.I };
  bullCache.set(level, out);
  return out;
}

function bullHide(level, s) {
  const { P, N, I } = bullSkin(level), b = new Build(), tint = new THREE.Color();
  const pelo = col(s.pelo), lomo = col(s.lomo), hocico = col(s.hocico, 1.8), polvo = col(s.polvo);
  P.forEach((p, i) => {
    const x = p[0], n = N[i], y = p[1], spot = fbm(p[0] * 5 + 9, (y + p[2]) * 5 + 9, 1e6, 3);
    tint.copy(pelo).lerp(lomo, clamp(0.1 + 0.55 * n[1] * smooth(0.45, 0.95, y) + 0.5 * (spot - 0.5)));
    // rizos del testuz y del morrillo, algo más pardos; hocico de piel desnuda
    tint.lerp(lomo, 0.45 * smooth(0.6, 0.72, x) * smooth(0.52, 0.66, y));
    tint.lerp(hocico, smooth(0.8, 0.88, x) * smooth(0.3, 0.2, y));
    tint.lerp(polvo, 0.2 * smooth(0.32, 0.05, y) * (0.35 + spot)); // polvo del albero en los bajos
    tint.multiplyScalar(0.72 + 0.28 * smooth(-0.9, 0.2, n[1])); // hueco del vientre
    b.v([clamp(p[0], -0.94, 0.94), y, clamp(p[2], -0.39, 0.39)], n, tint, p[0] / SIZE.pelo, (Math.abs(p[2]) + 1 - y) / SIZE.pelo);
  });
  b.i = [...I];
  return b.geometry();
}

function bullTrim(level, s, index) {
  const b = new Build(), f = bullField, rough = level === 'low', sides = pick(level, 6, 9, 14), seg = pick(level, 5, 9, 14);
  const bone = col(s.cuerno), tip = col(s.punta), root = col(s.cuerno, 0.5), pelo = col(s.pelo, 1.3), pink = col(s.hocico, 1.25), eye = col(0x0b0705), dark = col(0x080606);
  for (const g of [1, -1]) {
    const at = (x, y, z) => [x, y, g * z];
    // cuerno: sale a un lado, baja un poco y vuelve arriba y adelante
    const line = new THREE.CatmullRomCurve3([[0.7, 0.655, 0.07], [0.715, 0.665, 0.19], [0.76, 0.69, 0.3], [0.86, 0.765, 0.365], [0.965, 0.875, 0.345]].map((p) => new THREE.Vector3(...at(...p))));
    const c = new THREE.Color();
    b.tube(line.getPoints(seg).map((p) => p.toArray()), (k) => { const u = k / seg; return k === seg ? 0 : 0.044 * (1 - u) ** 0.62 + 0.004 + (rough ? 0 : 0.0016 * Math.sin(u * 46) * smooth(0.45, 0.1, u)); }, sides, (k) => {
      const u = k / seg;
      return c.copy(root).lerp(bone, smooth(0.08, 0.34, u)).lerp(tip, smooth(0.58, 0.86, u));
    }, { tile: 0.2 });
    // oreja: hoja aplastada, por debajo del cuerno
    const [o] = settle(f, at(0.69, 0.585, 0.24)), room = 0.385 - Math.abs(o[2]);
    const ears = rough ? 3 : 7, ear = Array.from({ length: ears + 1 }, (_, k) => k / ears * 1.3 - 0.3).map((u) => [o[0] - 0.11 * u, o[1] + 0.03 * Math.sin(u * 3) - 0.01 * u, o[2] + g * Math.max(0.09, room) * u]);
    b.tube(ear, (k) => (k === ears ? 0 : 0.026 + 0.034 * Math.sin(Math.PI * (k / ears) ** 0.8)), rough ? 5 : 10, (k, a) => (Math.sin(a) > 0.5 && k > 1 ? pink : pelo), { flat: 0.35, ref: [0, 0.4, 1] });
    if (!rough) {
      // ojo y ollar, apoyados en la piel
      const [q, n] = settle(f, at(0.82, 0.445, 0.12));
      const put = (p, m, r, long, paint) => b.tube([-1, -0.6, 0, 0.6, 1].map((k) => [p[0] + m[0] * r * k * 0.7, p[1] + m[1] * r * k * 0.7 + long * k, p[2] + m[2] * r * k * 0.7]), (k) => r * [0, 0.8, 1, 0.8, 0][k], 9, () => paint);
      put(q, n, 0.025, 0, eye);
      const [q2, n2] = settle(f, at(0.94, 0.22, 0.055));
      put(q2.map((v, k) => v - n2[k] * 0.011), n2, 0.02, 0, dark);
    }
  }
  // divisa: roseta y cintas pegadas al morrillo, caídas a los dos lados
  const [c0, c1] = s.divisas[index % s.divisas.length].map((h) => col(h)), n = pick(level, 3, 6, 9);
  {
    const x0 = 0.36;
    b.tube([[x0, 0.955, 0], [x0, 1.005, 0], [x0, 1.02, 0], [x0, 1.022, 0]], (k) => [0.05, 0.052, 0.03, 0][k], rough ? 6 : 12, (k, a) => (Math.floor((a / TAU) * 6 + 0.01) % 2 ? c0 : c1), { ref: [1, 0, 0] });
    for (const g of [1, -1]) for (let r = 0; r < (rough ? 2 : 3); r++) {
      const from = b.count, spread = (r - 1) * 0.085, long = 0.3 + 0.07 * hash(r + index * 3, g + 2), paint = r % 2 ? c1 : c0;
      for (let k = 0; k <= n; k++) {
        const u = k / n, a = u * long / 0.22, w = 0.019 * (1 + 0.15 * Math.sin(u * 9 + r));
        for (const m of [-1, 1]) {
          const x = x0 + spread * u + m * w + 0.012 * Math.sin(u * 7 + r * 2);
          const [q, nn] = settle(f, [x, 0.72 + 0.28 * Math.cos(a), g * 0.25 * Math.sin(a) + g * 0.004], 5), up = 0.006 + 0.012 * u * (1 + Math.sin(u * 11 + r + g));
          b.v(q.map((v, i) => v + nn[i] * up), nn, paint, u, m);
        }
      }
      b.grid(from, 1, n);
    }
  }
  return b.geometry();
}
// ---------- patas: brazo, caña y pezuña ----------
/** Zancada completa (m), parte del ciclo con la pezuña en el suelo y altura de la cuartilla. */
const STRIDE = 1.6, DUTY = 0.3, ANKLE = 0.075;
/** Mano y pata: de dónde cuelgan, largo de los dos huesos, hacia dónde dobla la articulación y grueso. */
const LIMBS = [
  { x: 0.43, y: 0.62, z: 0.24, a: 0.33, b: 0.275, bend: 1, fat: 1 }, // la rodilla dobla hacia delante
  { x: -0.49, y: 0.63, z: 0.24, a: 0.355, b: 0.32, bend: -1, fat: 1.18 }, // el corvejón, hacia atrás
];
const UPPER = 0.33, CANNON = 0.275;
function bullLeg(level, s) {
  const pelo = col(s.pelo), polvo = col(s.pelo).lerp(col(s.polvo), 0.14), hoof = col(s.pezuna), rim = col(s.pezuna, 1.8), sides = pick(level, 7, 10, 14);
  const turned = (pts) => { const b = new Build(); b.lathe(pts, sides, [0, 0, 0], SIZE.pelo); return b; };
  // cada hueso cuelga de su articulación (origen) y lleva una bola en la punta: al doblar no se abre hueco
  const upper = turned([[0, -UPPER - 0.05, pelo], [0.044, -UPPER - 0.03, pelo], [0.055, -UPPER, pelo], [0.05, -UPPER + 0.045, pelo], [0.066, -UPPER * 0.55, pelo], [0.088, -UPPER * 0.2, pelo], [0.092, 0, pelo], [0.06, 0.06, pelo], [0, 0.085, pelo]]);
  const cannon = turned([[0, -CANNON - 0.04, polvo], [0.036, -CANNON - 0.022, polvo], [0.043, -CANNON, polvo], [0.033, -CANNON + 0.05, polvo], [0.032, -CANNON * 0.5, polvo], [0.041, -0.05, pelo], [0.05, 0, pelo], [0.038, 0.034, pelo], [0, 0.046, pelo]]);
  const foot = turned([[0, -ANKLE, hoof], [0.064, -ANKLE + 0.001, hoof], [0.062, -ANKLE + 0.012, hoof], [0.05, -0.024, hoof], [0.052, -0.017, rim], [0.044, 0, polvo], [0.036, 0.028, polvo], [0, 0.042, polvo]]);
  for (let i = 0; i < foot.count; i++) {
    const x = foot.p[i * 3], y = foot.p[i * 3 + 1], z = foot.p[i * 3 + 2];
    foot.p[i * 3] = (x > 0 && y < -0.02 && Math.abs(z) < 0.02 ? x * 0.74 : x) - y * 0.4; // hendida por delante, y la cuartilla cae hacia delante
  }
  return [upper, cannon, foot].map((b) => b.geometry());
}
const TAIL_ROOT = [-0.86, 0.79, 0];
function bullTail(level, s) {
  const b = new Build(), n = pick(level, 8, 14, 20), pelo = col(s.pelo), light = col(s.lomo);
  const line = new THREE.CatmullRomCurve3([TAIL_ROOT, [-0.918, 0.73, 0], [-0.926, 0.55, 0], [-0.915, 0.38, 0], [-0.885, 0.25, 0], [-0.882, 0.09, 0]].map((p) => new THREE.Vector3(...p)));
  const r = (k) => { const u = k / n; return k === n ? 0 : u < 0.6 ? mix(0.026, 0.012, u / 0.6) : 0.012 + 0.043 * Math.sin(Math.PI * ((u - 0.6) / 0.4) ** 0.8); };
  const sides = pick(level, 6, 9, 14);
  b.tube(line.getPoints(n).map((p) => p.toArray()), r, sides, (k, a) => (k / n > 0.6 && Math.round((a / TAU) * sides) % 2 ? light : pelo));
  return b.geometry();
}
/**
 * Dónde está una pata (0 y 1, manos; 2 y 3, patas) tras recorrer `run` metros: ángulos de los dos huesos y de la pezuña, y
 * los puntos de la articulación y la cuartilla. Trota por diagonales; mientras pisa, la pezuña no resbala.
 */
export function toroPose(run, leg) {
  const l = LIMBS[leg >> 1], reach = (STRIDE * DUTY) / 2, turn = run / STRIDE + (leg === 1 || leg === 2 ? 0.5 : 0) + (leg > 1 ? 0.04 : 0), p = turn - Math.floor(turn);
  const down = p < DUTY, u = down ? p / DUTY : (p - DUTY) / (1 - DUTY), up = down ? 0 : Math.sin(Math.PI * u);
  const foot = [l.x + reach * (down ? 1 - 2 * u : 2 * smooth(0, 1, u) - 1), ANKLE + 0.15 * up];
  const dx = foot[0] - l.x, dy = l.y - foot[1], far = Math.min(l.a + l.b - 1e-4, Math.hypot(dx, dy));
  const a = Math.atan2(dx, dy) + l.bend * Math.acos(clamp((l.a ** 2 + far ** 2 - l.b ** 2) / (2 * l.a * far), -1, 1));
  const knee = [l.x + l.a * Math.sin(a), l.y - l.a * Math.cos(a)];
  return { down, foot, knee, upper: a, cannon: Math.atan2(foot[0] - knee[0], knee[1] - foot[1]), hoof: -0.85 * up * (1 - 0.6 * u) };
}
/** Tiempo (s) que tarda en darse la vuelta, a cada lado del final de la carrera. */
const TURN = 0.42;
/** Medias vueltas dadas y metros trotados hacia delante en el instante t, para un bloque { range, speed, phase }. */
export function toroRun(m, t) {
  const ph = t * m.speed + (m.phase ?? 0), end = Math.round((ph - Math.PI / 2) / Math.PI), k = smooth(-1, 1, (ph - Math.PI / 2 - end * Math.PI) / Math.min(1.2, TURN * Math.abs(m.speed)));
  const lap = Math.floor(ph / Math.PI + 0.5), turns = end + k;
  return { turns, run: m.range * (2 * lap + (lap % 2 ? -1 : 1) * Math.sin(ph)) + 0.8 * turns }; // al girar también da pasos
}

/**
 * Toro con los pies en el origen, para la caja w x d (TORO_BOX a tamaño natural) que se mueve por `axis`: una cabeza y una cola. userData.update(t, bloque)
 * mueve patas y cola, y le da la vuelta al final de cada carrera para que siempre vaya de frente; sin llamarlo, se queda quieto.
 */
export function makeToro({ w, d, style, index = 0, level: q = 'low', axis = 'x' }) {
  const s = { ...VENTAS.obstacles, ...style }, level = decorLevel(q);
  const long = axis === 'x' ? w : d, wide = axis === 'x' ? d : w, kx = long / TORO_BOX[0], kz = wide / TORO_BOX[1], scale = [kx, Math.min(1.05, Math.cbrt(kx * kz * kz)), kz];
  const piel = material(level, { ...maps('pelo', level), roughness: 1 }, { sheen: 0.22, sheenRoughness: 0.4, sheenColor: col(0x5a4638) });
  const dura = material(level, { roughness: 0.42, side: THREE.DoubleSide }, { clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const body = new THREE.Group(), hide = mesh(bullHide(level, s), piel, 'toro-piel'), trim = mesh(bullTrim(level, s, index), dura, 'toro-cuernos'), tail = mesh(bullTail(level, s), piel, 'toro-cola');
  body.add(hide, trim, tail);
  const bones = bullLeg(level, s).map((geo, i) => {
    const m = new THREE.InstancedMesh(geo, piel, 4);
    m.name = ['toro-brazos', 'toro-canas', 'toro-pezunas'][i];
    m.castShadow = m.receiveShadow = true;
    m.raycast = () => {};
    m.frustumCulled = false;
    return m;
  });
  const pose = new THREE.Group();
  pose.scale.set(...scale);
  const spin = new THREE.Group(); // gira fuera de la escala, para no deformarlo a media vuelta
  spin.add(pose);
  pose.add(body, ...bones);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), P = new THREE.Vector3(), S = new THREE.Vector3();
  const rest = Float32Array.from(tail.geometry.attributes.position.array), group = pack('obstacle-mover', [spin]);
  const move = (run, t) => {
    for (let k = 0; k < 4; k++) {
      const l = LIMBS[k >> 1], at = toroPose(run, k), z = k % 2 ? l.z : -l.z;
      const put = (i, [x, y], a, sy) => bones[i].setMatrixAt(k, M.compose(P.set(x, y, z), Q.setFromAxisAngle(Z, a), S.set(l.fat, sy, l.fat)));
      put(0, [l.x, l.y], at.upper, l.a / UPPER);
      put(1, at.knee, at.cannon, l.b / CANNON);
      put(2, at.foot, at.hoof, 1);
    }
    for (const m of bones) m.instanceMatrix.needsUpdate = true;
    const a = (run / STRIDE) * TAU * 2;
    body.position.y = RISE - 0.012 * Math.cos(a);
    body.rotation.z = 0.012 * Math.sin(a);
    const p = tail.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = clamp((TAIL_ROOT[1] - rest[i * 3 + 1]) / 0.7), w1 = Math.sin(t * 3.1 - u * 1.9) * 0.75 + Math.sin(t * 7.3 - u * 3) * 0.25;
      p.setZ(i, rest[i * 3 + 2] + 0.2 * u ** 1.6 * w1);
      p.setY(i, rest[i * 3 + 1] + 0.035 * u * w1 * w1);
    }
    p.needsUpdate = true;
  };
  const face = (turns) => { spin.rotation.y = (axis === 'x' ? 0 : -Math.PI / 2) + Math.PI * turns; };
  face(0);
  move(0.3, 0);
  group.userData.update = (t, m = { range: 0, speed: 1, phase: 0 }) => {
    const { turns, run } = m.range ? toroRun(m, t) : { turns: 0, run: 0.3 };
    face(turns);
    move(run / scale[0], t);
  };
  return group;
}

// ---------- banderilla ----------

/** Banderilla tumbada a lo largo de x, con el eje en el origen. half = medio grueso de choque. */
export function makeBanderilla({ len, level: q, style, index = 0, half = 0.12 }) {
  const s = { ...VENTAS.obstacles, ...style }, level = decorLevel(q), L = len / 2, H = half, y = 0.045 + H, sides = pick(level, 7, 10, 16);
  const paper = new Build(), wood = new Build(), steel = new Build(), rings = s.papel[index % s.papel.length].map((h) => col(h));
  const x0 = -L + 0.09, x1 = L - 0.17, band = 0.17, color = (x) => rings[Math.floor((x - x0) / band) % rings.length];
  // alma de papel liado: un escalón de color por banda
  const cuts = [];
  for (let x = x0; x < x1 - 0.01; x += band) cuts.push(x);
  cuts.forEach((x, k) => {
    const e = Math.min(x1, x + band), c = color(x + 0.01).clone().multiplyScalar(0.62), r = H * 0.62;
    paper.tube([[x, y, 0], [x + 0.012, y, 0], [e - 0.012, y, 0], [e, y, 0]], (j) => r * (j % 3 ? 1 : 0.86), sides, () => c, { tile: SIZE.papel, caps: k === 0 || e === x1 });
  });
  // flecos: cada tira nace en el alma, sale, y se riza hacia un lado
  const big = H / 0.09, pitch = big * pick(level, 0.085, 0.045, 0.036), around = pick(level, 9, 12, 14), seg = pick(level, 2, 3, 4), rows = Math.floor((x1 - x0) / pitch), c = new THREE.Color();
  for (let r = 0; r < rows; r++) for (let k = 0; k < around; k++) {
    const id = r * 41 + k, x = x0 + (r + 0.5) * pitch, a0 = ((k + (r % 2) * 0.5 + 0.5 * (hash(id, 1) - 0.5)) / around) * TAU, dir = hash(id, 2) < 0.5 ? -1 : 1;
    const reach = big * (0.036 + 0.034 * hash(id, 3)), wide = ((TAU * H) / around) * (0.3 + 0.16 * hash(id, 4)), twist = (hash(id, 5) - 0.5) * 1.7, top = H * (0.94 + 0.05 * hash(id, 6));
    // de vez en cuando asoma la vuelta de la tira, del color de la banda vecina
    const base = hash(id, 7) < 0.16 ? rings[(Math.floor((x - x0) / band) + 1) % rings.length] : color(x), from = paper.count;
    for (let j = 0; j <= seg; j++) {
      const u = j / seg, rad = mix(H * 0.58, top, Math.sin(Math.min(1, u * 1.35) * Math.PI * 0.5)) - H * 0.26 * smooth(0.7, 1, u), xx = clamp(x + dir * reach * (u ** 1.3 - 0.35 * smooth(0.7, 1, u)), x0 - 0.03, x1 + 0.03), a = a0 + twist * u;
      c.copy(base).multiplyScalar(0.62 + 0.42 * u + 0.12 * (hash(id, 8) - 0.5));
      for (const m of [-1, 1]) {
        const b = a + (m * wide * (1 - 0.25 * u)) / rad, curl = rad - (m > 0 ? H * 0.07 * u : 0), cs = Math.cos(b), sn = Math.sin(b);
        paper.v([xx + m * dir * 0.006 * u, y + sn * curl, cs * curl], [dir * -0.35 * u, sn, cs], c, (m * wide) / SIZE.papel, u * 0.5);
      }
    }
    paper.grid(from, 1, seg);
  }
  // palo: asoma por los dos lados; remate torneado en la punta de atrás
  const haya = col(s.palo), grip = rings[0];
  wood.tube([[-L, y, 0], [-L + 0.006, y, 0], [-L + 0.024, y, 0], [-L + 0.045, y, 0], [-L + 0.055, y, 0], [x0 + 0.02, y, 0]], (k) => H * [0, 0.42, 0.62, 0.5, 0.4, 0.4][k], sides, (k) => (k > 3 ? grip : haya), { tile: SIZE.madera });
  wood.tube([[x1 - 0.02, y, 0], [L - 0.125, y, 0], [L - 0.118, y, 0]], (k) => H * [0.42, 0.4, 0.3][k], sides, () => haya, { tile: SIZE.madera, caps: true });
  // arpón: virola, vástago, punta y lengüeta
  const iron = col(s.acero), old = col(s.acero, 0.55);
  steel.tube([[L - 0.15, y, 0], [L - 0.147, y, 0], [L - 0.112, y, 0], [L - 0.106, y, 0], [L - 0.05, y, 0], [L - 0.045, y, 0], [L, y, 0]], (k) => H * [0.44, 0.5, 0.46, 0.22, 0.2, 0.34, 0][k], sides, (k) => (k < 3 ? old : iron));
  const barb = (g, w) => {
    const pts = [[L - 0.02, 0.1], [L - 0.095, w], [L - 0.07, 0.12]].map(([x, z]) => [x, z * H * g]), up = 0.008;
    for (const f of [1, -1]) {
      const v = pts.map(([x, z]) => steel.v([x, y + f * up, z], [0, f, 0], iron));
      f * g > 0 ? steel.tri(v[0], v[1], v[2]) : steel.tri(v[0], v[2], v[1]);
    }
    pts.forEach(([x, z], k) => {
      const [X, Z] = pts[(k + 1) % 3], n = [(Z - z) * g, 0, (x - X) * g], l = Math.hypot(...n) || 1, m = n.map((v) => v / l), i = steel.count;
      for (const [a, b, h] of [[x, z, -up], [X, Z, -up], [x, z, up], [X, Z, up]]) steel.v([a, y + h, b], m, old);
      steel.grid(i, 1, 1);
    });
  };
  barb(1, 0.95);
  barb(-1, 0.95); // a los dos lados: así la punta también llega al grueso de choque
  // perno central: placa en el suelo, eje y tuerca
  const top = y + H;
  steel.lathe([[H * 0.95, 0, old], [H * 0.95, 0.012, iron], [H * 0.8, 0.02, iron], [H * 0.36, 0.022, old], [H * 0.34, top + 0.012, old]], sides);
  steel.lathe([[H * 0.34, top, old], [H * 0.62, top + 0.002, old], [H * 0.62, top + 0.004, iron], [H * 0.62, top + 0.012, iron], [H * 0.6, top + 0.014, iron], [H * 0.3, top + 0.015, old]], sides);
  steel.lathe([[H * 0.4, top + 0.013, old], [H * 0.4, top + 0.015, iron], [H * 0.4, top + 0.036, iron], [H * 0.36, top + 0.04, iron], [H * 0.2, top + 0.041, old], [H * 0.2, top + 0.056, iron], [0, top + 0.06, iron]], 6);
  return pack('obstacle-spinner', [
    mesh(paper.geometry(), material(level, { ...maps('papel', level), roughness: 1, side: THREE.DoubleSide }), 'banderilla-papel'),
    mesh(wood.geometry(), material(level, { ...maps('madera', level), roughness: 1 }), 'banderilla-palo'),
    mesh(steel.geometry(), material(level, { roughness: 0.34, metalness: metalness(level, 0.9), side: THREE.DoubleSide }), 'banderilla-arpon'),
  ]);
}

// ---------- bolardo ----------

/** Bolardo de granito de la explanada: el radio de choque hasta la altura de la bola y remate de bola. */
export function makeBolardo({ r, level: q, style, top }) {
  const s = { ...VENTAS.obstacles, ...style }, level = decorLevel(q), b = new Build(), n = pick(level, 14, 22, 32), g = col(s.granito), dark = col(s.granito, 0.62), foot = col(s.granito).lerp(col(s.polvo), 0.35);
  const Y = top - 0.31, neck = r * 0.62, pts = [[r, 0, foot], [r, 0.05, g], [r, 0.262, g], [r * 0.985, 0.28, g], [r * 0.93, 0.292, g], [neck, 0.31, dark], [neck, 0.326, dark]];
  const steps = pick(level, 3, 6, 9);
  for (let k = 0; k <= steps; k++) { const a = -0.6 + (k / steps) * (Math.PI / 2 + 0.6); pts.push([k === steps ? 0 : r * 0.72 * Math.cos(a), 0.326 + (Y - 0.016) * ((Math.sin(a) + Math.sin(0.6)) / (1 + Math.sin(0.6))), g]); }
  b.lathe(pts, n, [0, 0, 0], SIZE.granito);
  return pack('obstacle-bumper', [mesh(b.geometry(), material(level, { ...maps('granito', level), roughness: 1 }), 'bolardo')]);
}

// ---------- muleta ----------

/**
 * Medidas (m) y tiempos (s). `margin`: segundos antes de cerrar o después de abrir en los que el paño puede verse bajo
 * aunque la física deje pasar; fuera de ese margen, con el paso abierto, el bajo está siempre por encima de `clear`.
 */
export const MULETA = { height: 1.5, lift: 2.15, open: 0.55, stick: 1.1, rise: 0.95, warn: 0.75, fall: 0.3, dip: 0.1, margin: 0.14, clear: 0.32, top: 2.95 };
function clock(wm, t) {
  const period = TAU / wm.blades, a = wm.speed * t + (wm.phase ?? 0);
  let ph = a - Math.floor(a / period) * period;
  if (ph > period / 2) ph -= period;
  return { shut: (ph + BLADE_HALF) / wm.speed, open: (ph - BLADE_HALF) / wm.speed, period: period / wm.speed };
}
/**
 * Postura en el instante t. y: alto del bajo del paño (0 si y solo si la física cierra); k: 0 cerrada, 1 en alto;
 * cite: 0..1, el temblor que avisa del cierre.
 */
export function muletaPose(wm, t) {
  if (windmillBlocks(wm, t)) return { y: 0, k: 0, cite: 0, open: 0 };
  const { shut, open, period } = clock(wm, t), { rise, warn, fall, dip, lift } = MULETA;
  const next = open > 0 ? open + (BLADE_HALF * 2) / wm.speed - period : shut;
  const up = open > 0 ? 1 - (1 - clamp(open / rise)) ** 2.6 : 1, drop = dip * smooth(-warn, -fall, next) + (1 - dip) * clamp(1 + next / fall) ** 2.4;
  const k = clamp(Math.min(up, 1 - drop));
  return { y: Math.max(1e-3, k * lift), k, cite: next < 0 ? smooth(-warn, -fall, next) : 0, open: Math.max(0, open) };
}

/** Muleta en su estaquillador. Mismas opciones que makePortcullis; onHit({ x, z, side }) cuando el paño toca el suelo. */
export function makeMuleta(wm, { level: q = 'high', lift = 0, still = false, style, onHit = null } = {}) {
  const s = { ...VENTAS.mill, ...style }, level = decorLevel(q), W = wm.w / 2, half = wm.half ?? 0.12, group = new THREE.Group();
  group.name = 'muleta';
  group.position.set(wm.x, lift, wm.gateZ);
  const folds = Math.max(3, Math.round(wm.w / 0.2)), nu = folds * pick(level, 4, 5, 6), nv = pick(level, 6, 9, 14), b = new Build(), cloth = col(s.cloth), hem = col(s.hem), c = new THREE.Color();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const v = j / nv, x = -W + (wm.w * i) / nu;
    c.copy(cloth).lerp(hem, v > 0.93 ? 0.75 : 0.12 * noise(x * 3 + 20, v * 4)).multiplyScalar(0.94 + 0.1 * noise(x * 9 + 40, v * 1.5, 1e6, 2));
    b.v([x, 0, 0], [0, 0, 1], c, x / SIZE.pano, (v * MULETA.height) / SIZE.pano);
  }
  b.grid(0, nu, nv);
  const geo = b.geometry(), pos = geo.attributes.position;
  pos.setUsage(THREE.DynamicDrawUsage);
  const mat = material(level, { ...maps('pano', level), roughness: 1, side: THREE.DoubleSide }, { sheen: 0.7, sheenRoughness: 0.5, sheenColor: col(0xff5a4a) });
  const pano = mesh(geo, mat, 'muleta-pano');
  pano.frustumCulled = false;
  // estaquillador y los dos cordeles que lo suben
  const w = new Build(), sides = pick(level, 6, 9, 12), haya = col(s.wood), cuerda = col(s.cord);
  w.tube([[-W, 0, 0], [-W + 0.012, 0, 0], [-W + 0.05, 0, 0], [W - 0.05, 0, 0], [W - 0.012, 0, 0], [W, 0, 0]], (k) => [0.02, 0.032, 0.028, 0.028, 0.032, 0.02][k], sides, () => haya, { caps: true, tile: SIZE.madera });
  for (const g of [-1, 1]) w.tube([[g * W * 0.7, 0, 0.001], [g * W * 0.7, 0.02, 0], [g * W * 0.7, 3.4, 0]], (k) => [0.036, 0.012, 0.012][k], 5, () => cuerda, { ref: [1, 0, 0], tile: 0.1 });
  const palo = mesh(w.geometry(), material(level, { ...maps('madera', level), roughness: 1 }), 'muleta-palo');
  group.add(pano, palo);
  const mats = [mat, palo.material];

  const shape = (t) => {
    const { y, k, cite, open } = muletaPose(wm, t), time = still ? 0 : t, L = mix(MULETA.height, MULETA.open, k); // al subir se recoge: arriba solo quedan unos palmos de paño
    // el pase: el palo sube, el bajo se queda atrás y sale barriendo hacia el hoyo; un lado va por delante del otro
    const S = MULETA.height + MULETA.stick * k, cos = clamp((S - y) / L), sin = Math.sqrt(1 - cos * cos), tilt = still ? 0 : 0.22 * Math.sin(Math.PI * k), flap = still ? 0 : Math.exp(-open * 1.4) * smooth(0, 0.4, k);
    const shake = still ? 0 : cite * 0.02 * Math.sin(t * 38);
    let p = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, p++) {
      const u = i / nu, v = j / nv, x = -W + wm.w * u;
      const ph = u * folds * TAU + 1.5 * Math.sin(u * 6.1 + 1) + 0.8 * Math.sin(u * 15 + 2) + v * 0.9 * Math.sin(u * 4);
      const deep = 0.78 + 0.22 * Math.sin(u * 21 + 1.3), fold = (Math.sin(ph) * deep + 0.18 * Math.sin(ph * 2 + 1) * v * (1 - deep)) * (half - 0.035) * (0.1 + 0.9 * smooth(0, 0.85, v) * mix(1, deep, 1 - v));
      // cerrada, el vuelo cabe en `half`; en alto se mueve más
      const wave = still ? 0 : (0.02 + 0.075 * k + 0.09 * flap) * v * Math.sin(time * 2.6 + u * 7 - v * 3.2);
      const sway = -Math.sign(wm.face ?? 1) * sin * L * v ** (1 + 0.5 * k);
      const raise = tilt * u + (k > 0.02 ? 0.03 * k * v * (1 + Math.sin(u * 11 + time * 2)) : 0);
      pos.setXYZ(p, x * (1 - 0.05 * k * v), S - cos * L * v + raise, sway + fold * (1 - 0.35 * k) + 0.045 * k * Math.sin(v * 17 + u * 5) * v + wave + shake * v);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    palo.position.y = S + tilt / 2;
    palo.rotation.z = Math.atan2(tilt, wm.w);
  };
  /** ¿Queda el paño entre la cámara y la bola? */
  const covers = (cam, ballAt) => {
    const a = cam.z - wm.gateZ, d = ballAt.z - wm.gateZ;
    if (a * d >= 0) return false;
    const k = a / (a - d), x = cam.x + (ballAt.x - cam.x) * k, y = cam.y + (ballAt.y - cam.y) * k - lift, hemY = pos.getY(pos.count - 1);
    return Math.abs(x - wm.x) < W + 0.2 && y > hemY - 0.15 && y < palo.position.y + 0.25;
  };
  let beat = null, lastT = 0;
  function update(t, ballAt, cam) {
    shape(t);
    // también si la cámara se arrima con el paso abierto: desde abajo taparía media puerta
    const close = cam && pos.getY(pos.count - 1) > MULETA.clear && Math.abs(cam.z - wm.gateZ) < 3 && Math.abs(cam.x - wm.x) < W + 1;
    const goal = close || (cam && ballAt && covers(cam, ballAt)) ? 0.25 : 1;
    for (const m of mats) { m.opacity += (goal - m.opacity) * 0.2; m.depthWrite = m.opacity > 0.95; }
    const now = Math.floor((wm.speed * t + (wm.phase ?? 0) + BLADE_HALF) / (TAU / wm.blades));
    if (beat !== null && now === beat + 1 && t > lastT && t - lastT < 0.3) onHit?.({ x: wm.x, z: wm.gateZ, side: 1 });
    beat = now;
    lastT = t;
  }
  update(0, null, null);
  return { group, pano, update, dispose: () => release(group) };
}
/** Geometrías, materiales y clones de textura de una pieza; la saca de la escena. */
function release(group) {
  group.removeFromParent();
  group.traverse((o) => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (!o.material) return;
    for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose();
    o.material.dispose();
  });
}

// ---------- capotes ----------

/** Pespuntes blancos y paño del capote: v 0..0,6 el cuerpo (de la nuca al vuelo); 0,6..1 la esclavina. */
function capoteMap(s, level) {
  const n = side(level), line = col(s.stitch).convertLinearToSRGB();
  return cached('ventas-capote', [level, s.stitch], 8, () => bake(n, n * 2, [1.5, 1.5], (u, v, o) => {
    const k = 0.9 + 0.1 * fbm(u * 8, v * 16, 8), e = Math.min(u, 1 - u);
    let d;
    if (v < 0.6) d = Math.min(Math.abs(v / 0.6 - 0.88) * 1.3, Math.abs(v / 0.6 - 0.905) * 1.3);
    else { const w = (v - 0.6) / 0.4, m = Math.min(e * 1.1, 1 - w); d = m > 0.42 ? 1 : Math.abs(((m * 13) % 1) - 0.5) / 13; }
    const on = (1 - smooth(0.005, 0.005 + 1.6 / n, d)) * (Math.sin((v < 0.6 ? u : u + v) * 190) > -0.5 ? 0.75 : 0.1);
    [o.r, o.g, o.b] = [mix(k, line.r, 0), mix(k, line.g, 0), mix(k, line.b, 0)];
    o.h = 0;
    o.rough = 0.62 - 0.1 * on;
    o.a = 1;
    if (on > 0) { o.r = mix(k, 1, on); o.g = mix(k, 1, on); o.b = mix(k, 1, on); }
    o.on = on;
  }));
}
const clothMat = (level, base) => {
  const m = maps('pano', level);
  m.map.dispose();
  m.roughnessMap.dispose();
  m.normalMap.repeat.set(10, 10);
  return material(level, { normalMap: m.normalMap, roughness: 0.62, ...base }, { sheen: 0.8, sheenRoughness: 0.35, sheenColor: col(0xff9a9a) });
};
const CAPOTE_GLOW = 0.16;

const PLEATS = 3;
/** Tiempos de la verónica: cuánto dura y hasta dónde sube el paño (m). */
export const VERONICA = { time: 1.25, height: 0.46 };

/**
 * Capote de brega extendido en el suelo para el acelerador b = { w, d, dir }. Tres pliegues en punta de flecha enseñan la
 * vuelta amarilla y señalan `dir`; una onda los recorre en ese sentido. update(t, ball): con la bola (en el mundo), da la
 * verónica cuando lo pisa. Misma forma que makeBoost: { group, mesh, update, dispose }.
 */
export function makeCapote(b, { level: q, style } = {}) {
  const s = { ...VENTAS.boost, ...style }, level = decorLevel(q), [dx, dz] = b.dir, alongX = dx !== 0;
  const A = (alongX ? b.d : b.w) / 2, L = (alongX ? b.w : b.d) / 2, nu = 2 * pick(level, 6, 11, 16) + 4, B = new Build();
  const rosa = col(s.out), deep = col(s.out, 0.6), gold = col(s.lining), shine = new THREE.Color(), info = []; // info: [r, alto en reposo] por vértice
  // filas de atrás a adelante: [r (0 nuca, 1 vuelo), alto, color, corre con el pliegue]
  const rows = [[0, 0.006, rosa], [0.03, 0.014, rosa]], fine = pick(level, 1, 3, 5);
  for (let k = 0; k < PLEATS; k++) {
    const r0 = (k + 0.42) / PLEATS * 0.86 + 0.1, r1 = r0 + 0.17, prev = rows[rows.length - 1][0];
    for (let j = 1; j <= fine; j++) { const u = j / (fine + 1); rows.push([mix(prev, r0, u), 0.007 + 0.02 * u ** 1.8, u > 0.75 ? rosa : u < 0.25 ? deep.clone().lerp(rosa, 0.55) : rosa]); }
    // lomo del pliegue, vuelta amarilla y sombra al pie
    rows.push([r0, 0.032, rosa], [r0 + 0.004, 0.033, gold], [r0 + 0.05, 0.03, gold], [r1 - 0.07, 0.016, gold.clone().multiplyScalar(0.86)], [r1 - 0.066, 0.009, deep], [r1 - 0.04, 0.007, deep]);
  }
  rows.push([0.925, 0.012, rosa], [0.928, 0.02, gold], [1, 0.006, gold]);
  const nv = rows.length - 1, put = (a, l) => (alongX ? [l * dx, -a * dx] : [a * dz * -1, l * dz]);
  // columnas: el ribete amarillo de los dos cantos lleva las suyas
  const HEM = 0.045, cols = [0, HEM, ...Array.from({ length: nu - 3 }, (_, i) => HEM + 0.001 + ((1 - 2 * HEM - 0.002) * i) / (nu - 4)), 1 - HEM, 1];
  const place = (u, r) => {
    const a = u * 2 - 1, m = Math.abs(a), bow = Math.sin(Math.PI * r) ** 0.85; // las filas de dentro van en punta; los bordes, rectos
    const wide = A * mix(0.93, 1, smooth(0, 0.6, r)) * (1 - 0.012 * (1 + Math.sin(r * 23)));
    const back = -L * (1 - 0.05 * m ** 3), front = L * (1 - 0.1 * m ** 4);
    return [a * wide, clamp(mix(back, front, r) + bow * L * (0.3 - 0.8 * (Math.sqrt(a * a + 0.006) - 0.077)), -L, L)];
  };
  rows.forEach(([r, h, c], j) => {
    for (let i = 0; i <= nu; i++) {
      const u = cols[i], [a, l] = place(u, r), [x, z] = put(a, l), crease = (0.006 * Math.sin(u * 31 + r * 5) + 0.004 * Math.sin(u * 53 - r * 11)) * Math.sin(Math.PI * r) ** 0.6, y = Math.max(0.005, h + (j > 0 && j < nv ? crease : 0));
      B.v([x, y, z], [0, 1, 0], i < 2 || i > nu - 2 ? gold : c, u, r * 0.6);
      info.push(r, y);
    }
  });
  B.grid(0, nu, nv);
  // esclavina: la capita de los hombros, encima de la nuca, con sus pespuntes
  const eu = 2 * pick(level, 3, 6, 9), ev = pick(level, 2, 4, 6), from = B.count;
  for (let j = 0; j <= ev; j++) for (let i = 0; i <= eu; i++) {
    const v = j / ev, u = i / eu, a = (u * 2 - 1) * A * mix(0.3, 0.56, v), l = -L * 0.97 + L * 0.52 * v * (1 - 0.32 * (u * 2 - 1) ** 2), [x, z] = put(a, l), y = 0.05 + 0.01 * Math.sin(u * 14) * v - 0.004 * v;
    B.v([x, y, z], [0, 1, 0], rosa, u, 0.6 + 0.4 * v);
    info.push((l + L) / (2 * L), y);
  }
  B.grid(from, eu, ev);
  // que todas las caras miren arriba, sea cual sea `dir`
  const [i0, i1, i2] = B.i, X = (i) => B.p[i * 3], Z = (i) => B.p[i * 3 + 2];
  if ((Z(i1) - Z(i0)) * (X(i2) - X(i0)) - (X(i1) - X(i0)) * (Z(i2) - Z(i0)) < 0) for (let i = 0; i < B.i.length; i += 3) [B.i[i + 1], B.i[i + 2]] = [B.i[i + 2], B.i[i + 1]];
  const geo = B.geometry(), pos = geo.attributes.position, color = geo.attributes.color, base = Float32Array.from(color.array);
  geo.computeVertexNormals();
  const stitch = capoteMap(s, level);
  stitch.normalMap.dispose();
  stitch.roughnessMap.dispose();
  const bias = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const face = mesh(geo, patch(clothMat(level, { map: stitch.map, transparent: false, ...bias }), { glow: CAPOTE_GLOW }), 'track-boost');
  face.userData.cols = nu + 1;
  const under = mesh(geo, patch(clothMat(level, { vertexColors: false, color: col(s.lining), side: THREE.BackSide, transparent: false }), { glow: CAPOTE_GLOW }), 'capote-vuelta');
  under.castShadow = false;
  const group = new THREE.Group();
  group.add(face, under);
  let since = null, inside = false, dirty = true;
  const inRect = (p) => Math.abs(p.x - group.position.x) <= b.w / 2 && Math.abs(p.z - group.position.z) <= b.d / 2 && Math.abs((p.y ?? 0) - group.position.y) < 0.4;
  /** Paño en el instante t; e = avance de la verónica (0..1) o null. */
  const shape = (t, e) => {
    const c = ((t * 0.62) % 1.35) - 0.17; // la onda que señala el impulso, de la nuca al vuelo
    for (let i = 0; i < pos.count; i++) {
      const r = info[i * 2], w = Math.exp(-(((r - c) / 0.085) ** 2));
      let y = info[i * 2 + 1] + 0.013 * w;
      if (e !== null) {
        // verónica: el paño se levanta detrás de la bola y el vuelo sale barriendo hacia delante
        const f = r - (e * 1.55 - 0.3), hump = Math.exp(-((f / 0.24) ** 2)) * Math.sin(Math.PI * clamp(e * 1.02)) ** 0.8;
        y += VERONICA.height * hump * (0.35 + 0.65 * r) * (0.88 + 0.12 * Math.sin(i * 1.7 + t * 9));
      }
      pos.setY(i, y);
      const k = 1 + 0.45 * w;
      shine.setRGB(base[i * 3] * k, base[i * 3 + 1] * k, base[i * 3 + 2] * k);
      color.setXYZ(i, shine.r, shine.g, shine.b);
    }
    pos.needsUpdate = color.needsUpdate = true;
    geo.computeVertexNormals();
  };
  shape(0, null);
  let last = -1;
  return {
    group,
    mesh: face,
    update(t, ballAt = null) {
      const now = !!ballAt && inRect(ballAt);
      if (now && !inside) since = t;
      inside = now;
      if (since !== null && (t < since || t - since > VERONICA.time)) since = null;
      // en Bajo, el paño en reposo se rehace como mucho 20 veces por segundo
      if (level === 'low' && since === null && Math.abs(t - last) < 0.05) return;
      last = t;
      shape(t, since === null ? null : (t - since) / VERONICA.time);
    },
    dispose: () => release(group),
  };
}

/**
 * Capote de adorno, doblado a lo largo y colgado del borde de la barrera. Origen: el centro del borde de arriba; +z, hacia el
 * ruedo. `thick` = grueso de la tabla; `drop` = cuánto cae por delante. Sin choque ni animación.
 */
export function makeCapoteColgado({ level: q = 'medium', seed = 0, style, thick = 0.3, drop = 0.42 } = {}) {
  const s = { ...VENTAS.boost, ...style }, level = decorLevel(q), b = new Build(), n = pick(level, 10, 18, 28), m = pick(level, 6, 12, 18);
  const inner = hash(seed, 3) < 0.6, main = col(inner ? s.lining : s.out), tip = col(inner ? s.out : s.lining), front = drop * (0.88 + 0.24 * hash(seed, 1)), back = drop * (0.55 + 0.3 * hash(seed, 2)), T = thick / 2 + 0.02, lean = (hash(seed, 4) - 0.5) * 0.12;
  const total = back + thick + front + 0.06, c = new THREE.Color();
  // recorrido: sube por detrás, cruza el borde y cae por delante
  const path = (d) => {
    const over = thick + 0.06;
    if (d < back) return [d - back, -T, 0, -1];
    if (d > back + over) return [back + over - d, T, 0, 1];
    const a = ((d - back) / over) * Math.PI;
    return [0.035 * Math.sin(a), -T * Math.cos(a), Math.sin(a), -Math.cos(a)];
  };
  for (let j = 0; j <= n; j++) {
    const v = j / n, d = v * total, [y, z, ny, nz] = path(d), end = Math.min(d, total - d);
    // tubo aplastado: estrecho en el borde, abombado al caer y recogido en la punta de color
    const wide = mix(0.085, 0.125, smooth(0.5, 1, Math.abs(v - 0.45) * 2)) * mix(0.55, 1, smooth(0, 0.12, end)), fat = mix(0.016, 0.05, smooth(0.04, 0.2, end) * (1 - ny));
    for (let i = 0; i <= m; i++) {
      const a = (i / m) * TAU, x = Math.cos(a) * wide + lean * (y / drop), o = Math.max(0, Math.sin(a)) * fat * (1 + 0.22 * Math.cos(a * 5 + seed)) + 0.004;
      c.copy(end < 0.1 ? tip : main).multiplyScalar(0.86 + 0.14 * Math.sin(a * 3 + seed) + 0.1 * (hash(seed, 5) - 0.5));
      b.v([x, y + ny * o, z + nz * o], [Math.cos(a) * 0.7, ny * Math.sin(a), nz * Math.sin(a)], c, (i / m) * 0.3, (d / total) * 0.6);
    }
  }
  b.grid(0, m, n);
  const geo = b.geometry();
  geo.computeVertexNormals();
  const o = mesh(geo, patch(clothMat(level, { side: THREE.DoubleSide, transparent: false }), { glow: CAPOTE_GLOW }), 'capote-colgado'), group = new THREE.Group();
  group.name = 'capote-colgado';
  group.add(o);
  group.userData.dispose = () => release(group);
  return group;
}

// ---------- barro ----------

const roundBox = (x, z, hx, hz, r) => { const a = Math.abs(x) - hx + r, b = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
/** Cuánto entra el punto en la mancha (m; negativo o 0 = fuera). Nunca pasa del rectángulo. */
export function barroInside(x, z, w, d, seed = 0) {
  const n = fbm(x * 1.9 + seed * 7.1 + 40, z * 1.9 + seed * 3.3 + 40, 1e6, 4, seed);
  return -roundBox(x, z, w / 2, d / 2, Math.min(w, d) * 0.32) - 0.025 - 0.14 * Math.min(w, d, 2) * smooth(0.3, 0.72, n);
}
/** Huellas: dos rastros que cruzan la mancha y alguna suelta. [x, z, giro, hondura] */
function prints(w, d, seed) {
  const out = [];
  for (let r = 0; r < 2; r++) {
    const a = (hash(seed, r + 60) - 0.5) * 0.9 + (r ? Math.PI / 2 : 0), c = Math.cos(a), s = Math.sin(a), z0 = (hash(seed, r + 70) - 0.5) * 0.5 * (r ? w : d);
    for (let k = -5; k <= 5; k++) {
      const u = k * 0.33 + 0.1 * hash(seed + k, r), v = z0 + (k % 2 ? 0.1 : -0.1) + 0.05 * hash(k, seed);
      out.push([u * c - v * s, u * s + v * c, a + 0.35 * (hash(k, seed + 9) - 0.5), 0.75 + 0.4 * hash(k + 3, seed)]);
    }
  }
  return out.filter(([x, z]) => barroInside(x, z, w, d, seed) > 0.12);
}
function barroMaps(w, d, seed, level, s) {
  const px = pick(level, 44, 80, 128), W = Math.min(512, Math.round(w * px)), D = Math.min(512, Math.round(d * px)), feet = prints(w, d, seed);
  const srgb = (hex) => { const c = col(hex).convertLinearToSRGB(); return [c.r, c.g, c.b]; }, wet = srgb(s.wet), dark = srgb(s.dark), dry = srgb(s.dry);
  return cached('ventas-barro', [w, d, seed, level, s.wet, s.dark, s.dry], 8, () => bake(W, D, [w, d], (u, v, o) => {
    const x = (u - 0.5) * w, z = (v - 0.5) * d, e = barroInside(x, z, w, d, seed), grit = noise(x * 60 + 90, z * 60 + 90, 1e6, 5);
    // borde: se deshace en terrones y polvo húmedo
    o.a = e <= 0 ? 0 : clamp(smooth(0, 0.09, e) + (grit - 0.62) * 1.6 * smooth(0, 0.03, e) * smooth(0.14, 0.05, e));
    if (e <= 0) { [o.r, o.g, o.b] = dry; o.h = 0; o.rough = 0.95; return; }
    const lump = fbm(x * 7 + 50, z * 7 + 50, 1e6, 3, seed + 2), big = fbm(x * 1.7 + 30, z * 1.7 + 30, 1e6, 2, seed + 4);
    let h = 0.03 * lump + 0.004 * grit + 0.012 * smooth(0.02, 0.1, e) * smooth(0.22, 0.1, e), press = 0;
    for (const [fx, fz, a, deep] of feet) {
      const rx = x - fx, rz = z - fz;
      if (rx * rx + rz * rz > 0.02) continue;
      const c = Math.cos(a), sn = Math.sin(a), l = rx * c + rz * sn, m = Math.abs(-rx * sn + rz * c);
      // pezuña hendida: dos medias almendras con la punta hacia delante y el barro rebosado alrededor
      const r = Math.hypot((l + 0.004) / 0.07, (m - 0.027 + 0.012 * (l / 0.07)) / 0.023), hole = smooth(1.2, 0.7, r + 0.35 * (grit - 0.5) + 0.5 * (lump - 0.5));
      h = h * (1 - 0.8 * hole) - 0.03 * deep * hole + 0.009 * (0.4 + lump) * Math.exp(-(((r - 1.5) / 0.42) ** 2));
      press = Math.max(press, hole);
    }
    // charcos: agua plana en lo hondo del centro y en las huellas
    const level0 = 0.0105 - 0.055 * (big - 0.4) + 0.004 * smooth(0.1, 0.4, e) - 0.02 * smooth(0.18, 0.08, e), water = smooth(-0.0006, 0.0014, level0 - h) * smooth(0.06, 0.13, e);
    const damp = smooth(0.02, 0.17, e);
    for (const [k, key] of ['r', 'g', 'b'].entries()) {
      const mud = mix(dry[k], mix(wet[k], dark[k], clamp(0.75 - lump * 1.1 + press * 0.35)), damp) * (0.88 + 0.22 * grit);
      o[key] = mix(mud, dark[k] * 0.8, water * 0.8);
    }
    o.h = mix(h, Math.max(h, level0), water);
    o.rough = mix(mix(0.92, 0.44 + 0.2 * lump + 0.1 * grit, damp), 0.3, water);
  }, { wrap: false, relief: 0.8 }));
}
const DROPS = { low: 0, medium: 16, high: 30 };
const SPLASH = 0.75;

/** Barro de la zona de arena s = { w, d }: tumbado y centrado en el origen, como makeBunker. update(t, ball) salpica al entrar. */
export function makeBarro(s, { level: q = 'medium', style, seed = 0 } = {}) {
  const st = { ...VENTAS.bunker, ...style }, level = decorLevel(q), cell = pick(level, 0.3, 0.18, 0.12), nx = Math.ceil(s.w / cell), nz = Math.ceil(s.d / cell), b = new Build(), white = new THREE.Color(1, 1, 1);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz, x = (u - 0.5) * s.w, z = (v - 0.5) * s.d, e = barroInside(x, z, s.w, s.d, seed);
    b.v([x, 0.002 + 0.012 * smooth(0, 0.1, e) * smooth(0.36, 0.14, e) + 0.004 * smooth(0, 0.3, e), z], [0, 1, 0], white, u, v);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; b.i.push(a, c, a + 1, a + 1, c, c + 1); }
  const geo = b.geometry();
  geo.computeVertexNormals();
  const tex = barroMaps(s.w, s.d, seed, level, st);
  for (const t of Object.values(tex)) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  // v crece hacia +z: la base tangente sale zurda y three la corrige con el signo de las derivadas
  const mat = material(level, { ...tex, vertexColors: false, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  patch(mat, { sky: 0.35 }); // los charcos no son un espejo del cielo
  const mud = mesh(geo, mat, 'bunker');
  mud.castShadow = false;
  mud.renderOrder = 1;
  const n = DROPS[level];
  let drops = null;
  if (n) {
    drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: st.wet, roughness: 0.25 }), n);
    drops.name = 'barro-gotas';
    drops.frustumCulled = drops.visible = false;
    drops.raycast = () => {};
    mud.add(drops);
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), prev = { x: 0, z: 0, t: 0, ok: false }, hit = { x: 0, z: 0, vx: 0, vz: 0, t: null };
  let inside = false;
  const update = (t, ballAt = null) => {
    if (!drops) return;
    const x = ballAt ? ballAt.x - mud.position.x : 0, z = ballAt ? ballAt.z - mud.position.z : 0;
    const now = !!ballAt && Math.abs((ballAt.y ?? 0) - mud.position.y) < 0.4 && Math.abs(x) <= s.w / 2 && Math.abs(z) <= s.d / 2 && barroInside(x, z, s.w, s.d, seed) > 0;
    const dt = t - prev.t;
    if (now && !inside && prev.ok && dt > 0 && dt < 0.3) {
      const vx = (x - prev.x) / dt, vz = (z - prev.z) / dt, v = Math.hypot(vx, vz);
      if (v > 0.5) Object.assign(hit, { x, z, t, vx: vx * Math.min(1, 3 / v), vz: vz * Math.min(1, 3 / v) });
    }
    inside = now;
    Object.assign(prev, { x, z, t, ok: !!ballAt });
    const age = hit.t === null ? 9 : t - hit.t;
    drops.visible = age >= 0 && age < SPLASH;
    if (!drops.visible) { hit.t = null; return; }
    for (let i = 0; i < n; i++) {
      const a = hash(i, 1) * TAU, out = 0.25 + 0.75 * hash(i, 2), up = 0.9 + 1.5 * hash(i, 3), y = up * age - 4.9 * age * age, size = y < 0 ? 0 : (0.008 + 0.016 * hash(i, 4)) * (1 - 0.4 * (age / SPLASH));
      // ninguna gota sale del rectángulo
      P.set(clamp(hit.x + (Math.cos(a) * out + hit.vx * 0.32) * age, 0.02 - s.w / 2, s.w / 2 - 0.02), Math.max(0, y) + 0.01, clamp(hit.z + (Math.sin(a) * out + hit.vz * 0.32) * age, 0.02 - s.d / 2, s.d / 2 - 0.02));
      drops.setMatrixAt(i, M.compose(P, Q, S.setScalar(size)));
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  return { mesh: mud, update };
}
