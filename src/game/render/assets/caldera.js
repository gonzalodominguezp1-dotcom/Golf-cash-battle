import * as THREE from 'three';
import { TAU, lerp, smooth, treeLevel } from './treeKit.js';
import { volcanicTextureData } from './volcanicWall.js';

// Caldera del volcán (Paso V4 de 02-DOCS/wiki/ftd/assets-entorno-1a1.md). Solo el tema caldera («Dentro del Volcán»).
// Solo visual: no cambia física, colisiones ni luces. El lago de V3 (volcanicLake.js) va aparte y no se toca.
//
// - ENVOLTURA: una sola malla (una llamada) hecha de anillos que siguen un perfil continuo: faldón bajo el lago, pared
//   de dentro (de la orilla del lago al borde, RIM), labio del cráter (cresta) y ladera de fuera (del borde al pie,
//   FOOT). Es una sola lámina con un solo sentido de giro: en la pared la cara visible mira hacia dentro (lo que antes
//   hacía `side: BackSide`) y en el labio y la ladera mira hacia fuera y hacia arriba. El material es de una cara.
// - FORMA: la misma elipse y la misma pendiente que volcanoShape (environment.js): q(x, z) = 1 en la pared, borde en
//   q = 1.22 (y = RIM), pie en q = 2.8 (y = FOOT). La base de la pared coincide con el radio del disco del lago de V3
//   (`calderaLakeRadius`): la orilla incandescente se ve y la roca la rodea. Entre 2.8 y 3 la ladera queda enterrada.
// - TERRAZA: sobre la zona elevada del hoyo (course.tiers) y 1 m alrededor (1,25 m en la práctica) ningún vértice pasa
//   de t.h - 0.3; más allá la roca sube en acantilado. Solo se recortan el labio y la ladera: la pared queda a más de
//   1,25 m de la zona elevada del hoyo real (medido). Las columnas de la malla se juntan sobre la terraza (más detalle donde se juega).
// - ROCA: estilo de V2 (basalto y escoria, color en el vértice, más oscuro abajo y en los entrantes; óxido en el
//   labio; ceniza al pie). Cascadas de lava en la pared y vetas en la ladera que corren hacia abajo, grietas de brasa
//   (el mapa de grietas de los muros de M6) y el calor del lago en la base: todo emisivo, sin luces nuevas.
// - HALO: un cartel que mira a la cámara sobre el cráter (2 triángulos, una llamada), aditivo, que late.
// - TIEMPO: `setCalderaTime(t)` mueve a la vez lava, grietas y halo (un uniform compartido).
// - RNG: una sola tirada del rng recibido (semilla del generador propio); todas las tiradas propias se hacen siempre
//   y en el mismo orden, sin importar la calidad. Sin humo propio: el lago (V3) y la erupción ya lo ponen.

export const CALDERA_RNG_DRAWS = 1;
/** Perfil (en q de volcanoShape) y alturas: rim/foot como environment.js; lakeY = waterLevel del tema caldera. */
export const CALDERA_SHAPE = {
  rim: 9,
  foot: -7,
  lakeY: -0.7,
  base: 1.08, // radio de la base de la pared = radio del disco del lago
  top: 1.12, // radio de la pared arriba (se abre un poco)
  crest: 0.6, // altura de la cresta del labio sobre RIM
  q1: 1.22, // borde: y = RIM
  q2: 2.8, // pie: y = FOOT
  q3: 3, // fin de la ladera (enterrada)
  skirtQ: 0.86, // faldón bajo el lago (fracción de la base)
  skirtDrop: 1.6, // profundidad del faldón bajo el lago (m)
  bury: 0.5, // de q2 a q3 la ladera queda a FOOT - bury (el terreno nunca baja de FOOT - 0.4)
};
/** Malla por calidad: columnas (alrededor) y filas de la pared, del labio y de la ladera (+1 fila de faldón). */
export const CALDERA_DETAIL = {
  low: { na: 60, wall: 5, lip: 2, slope: 8 },
  medium: { na: 80, wall: 8, lip: 3, slope: 12 },
  high: { na: 92, wall: 11, lip: 4, slope: 16 },
};
/** Tope de triángulos de la envoltura (pared + labio + ladera) por calidad. */
export const CALDERA_BUDGET = { low: 2000, medium: 4000, high: 6000 };
/** Llamadas de dibujo de la caldera (envoltura + halo; sin humo propio). El lago de V3 suma 2 aparte. */
export const CALDERA_CALLS = { low: 2, medium: 2, high: 2 };
/** Halo del cráter: color, tamaño (m), altura sobre RIM (m) y opacidad (como el de hoy). */
export const CALDERA_HALO = { color: 0xff7a2a, size: 30, lift: 4, opacity: 0.3 };
/**
 * Terraza: margen plano (m; 1 m pedido + 0,25 para que en Bajo ningún triángulo del acantilado tape el sendero),
 * hundimiento bajo t.h (m) y pendiente del acantilado (m/m).
 */
export const CALDERA_TERRACE = { margin: 1.25, drop: 0.35, cliff: 4 };
/** Cascadas de lava en la pared y vetas en la ladera (número fijo: las tiradas no dependen de la calidad). */
export const CALDERA_CASCADES = 7;
export const CALDERA_VEINS = 5;
/** Paleta (V2: basalto, escoria y óxido; ceniza al pie; lava). */
export const CALDERA_COLORS = { basalt: 0x2b2725, scoria: 0x5a3a2e, rust: 0x6b3524, ash: 0x4a433e, hot: 0xff5a14, glow: 0xffb040 };

/** Triángulos de la envoltura por calidad (rejilla fija: no depende de la semilla). */
export function calderaTriangles(level) {
  const D = CALDERA_DETAIL[treeLevel(level)];
  return 2 * D.na * (1 + D.wall + D.lip + D.slope);
}

/** La elipse del volcán a partir del contorno del hoyo (igual que volcanoShape de environment.js). */
export function calderaShapeOf(course, S = CALDERA_SHAPE) {
  const xs = course.outline.map((p) => p[0]), zs = course.outline.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const rx = (Math.max(...xs) - Math.min(...xs)) / 2 + 3, rz = (Math.max(...zs) - Math.min(...zs)) / 2 + 3;
  const q = (x, z) => Math.hypot((x - cx) / rx, (z - cz) / rz);
  const slope = (qq) => S.rim - ((qq - S.q1) / (S.q2 - S.q1)) * (S.rim - S.foot);
  return { cx, cz, rx, rz, q, slope };
}

/** Radios del disco del lago (V3) que encaja con la base de la pared. */
export function calderaLakeRadius({ rx, rz }) {
  return { rx: rx * CALDERA_SHAPE.base, rz: rz * CALDERA_SHAPE.base };
}

// ── generador y ruido propios ───────────────────────────────────────────────────────────────────────────────────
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

function hash2(ix, iz, s) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ (s | 0);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Ruido de valor 2D en [0, 1). */
function vnoise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const snoise = (x, z, s) => vnoise(x, z, s) * 2 - 1; // en (-1, 1)

// ── polígonos (copia de environment.js) ──────────────────────────────────────────────────────────────────────────
function pointInPoly(poly, x, z) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}
/** Distancia de (x, z) al polígono (0 dentro). */
export function calderaDistPoly(poly, x, z) {
  if (pointInPoly(poly, x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}

const wrapPi = (a) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/** Ventanas de ángulo (del parámetro de la elipse) que cubren cada zona elevada con su margen y su acantilado. */
function tierWindows(tiers, cx, cz, rx, rz) {
  const out = [];
  for (const t of tiers) {
    if (!t?.poly?.length) continue;
    const ang = t.poly.map(([x, z]) => Math.atan2((z - cz) / rz, (x - cx) / rx));
    const mid = Math.atan2(ang.reduce((s, a) => s + Math.sin(a), 0), ang.reduce((s, a) => s + Math.cos(a), 0));
    const rel = ang.map((a) => wrapPi(a - mid));
    const margin = (CALDERA_TERRACE.margin + 2.5) / (Math.min(rx, rz) * 1.25);
    const lo = Math.min(...rel) - margin, hi = Math.max(...rel) + margin;
    out.push({ c: mid + (lo + hi) / 2, h: (hi - lo) / 2 });
  }
  return out;
}
const inWindows = (a, wins, pad = 0) => wins.some((w) => Math.abs(wrapPi(a - w.c)) < w.h + pad);

/** Ángulos de las columnas: más juntos sobre las ventanas de la terraza (densidad 1 + 2 dentro). */
function columnAngles(na, wins) {
  const M = 4096;
  const dens = (a) => 1 + 2 * wins.reduce((s, w) => s + (1 - smooth(w.h, w.h + 0.08, Math.abs(wrapPi(a - w.c)))), 0);
  const cum = new Float64Array(M + 1);
  for (let m = 0; m < M; m++) cum[m + 1] = cum[m] + dens(((m + 0.5) / M) * TAU);
  const out = new Float64Array(na);
  let m = 0;
  for (let i = 0; i < na; i++) {
    const target = (i / na) * cum[M];
    while (m < M && cum[m + 1] < target) m++;
    const f = cum[m + 1] > cum[m] ? (target - cum[m]) / (cum[m + 1] - cum[m]) : 0;
    out[i] = ((m + f) / M) * TAU;
  }
  return out;
}

// ── materiales compartidos ──────────────────────────────────────────────────────────────────────────────────────
/** Reloj compartido por la roca (lava y grietas) y el halo. */
export const CALDERA_UNIFORMS = { uTime: { value: 0 } };

let CRACKS = null;
/** Mapa de grietas (el de los muros volcánicos de M6, canal rojo), en lineal. */
function crackTexture() {
  if (CRACKS) return CRACKS;
  const { glow } = volcanicTextureData(0xca1d);
  const t = new THREE.DataTexture(glow, 128, 128, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (CRACKS = t);
}

const SHELL_VERT_PARS = `#include <common>
attribute vec3 aLava; attribute vec2 aCrackUv;
varying vec3 vLava; varying vec3 vWp; varying vec2 vCrackUv;`;
const SHELL_VERT_MAIN = `#include <begin_vertex>
vLava = aLava; vCrackUv = aCrackUv; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const SHELL_FRAG_PARS = `#include <common>
uniform float uTime; uniform sampler2D uCracks;
varying vec3 vLava; varying vec3 vWp; varying vec2 vCrackUv;`;
// aLava = (lava de cascadas y vetas, grietas, calor del lago). La lava corre hacia abajo: la fase sube con el tiempo.
const SHELL_FRAG_MAIN = `#include <emissivemap_fragment>
{
  float fl = 0.5 + 0.3 * sin(vWp.y * 1.9 + uTime * 2.6 + (vWp.x + vWp.z) * 0.35) + 0.2 * sin(vWp.y * 4.3 + uTime * 4.1 - vWp.x * 0.5);
  vec3 lavaCol = mix(vec3(1.0, 0.22, 0.03), vec3(1.6, 0.78, 0.18), fl);
  totalEmissiveRadiance += lavaCol * vLava.x * (0.7 + 0.5 * fl);
  float ck = texture2D(uCracks, vCrackUv).r;
  float cp = 0.6 + 0.4 * sin(uTime * 1.7 + vWp.x * 0.31 + vWp.z * 0.23);
  totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * ck * vLava.y * cp * 1.5;
  totalEmissiveRadiance += vec3(0.9, 0.24, 0.05) * vLava.z * (0.84 + 0.12 * sin(uTime * 1.9) + 0.05 * sin(uTime * 5.3));
}`;

let SHELL_MAT = null;
/** El material de la envoltura (todas las calderas): Lambert con facetas, color en el vértice y lava emisiva. */
export function calderaMaterial() {
  if (SHELL_MAT) return SHELL_MAT;
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true });
  const uniforms = { uTime: CALDERA_UNIFORMS.uTime, uCracks: { value: crackTexture() } };
  m.name = 'caldera-shell';
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', SHELL_VERT_PARS).replace('#include <begin_vertex>', SHELL_VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', SHELL_FRAG_PARS).replace('#include <emissivemap_fragment>', SHELL_FRAG_MAIN);
  };
  m.customProgramCacheKey = () => 'caldera-shell-v4';
  return (SHELL_MAT = m);
}

// Halo: cartel que mira a la cámara (el tamaño sale de la escala de la malla); se apaga por debajo del borde.
const HALO_VERT = `varying vec2 vQ;
  void main(){
    vQ = position.xy * 2.0;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    mv.xy += position.xy * s;
    gl_Position = projectionMatrix * mv;
  }`;
const HALO_FRAG = `uniform float uTime; uniform vec3 uColor; uniform float uOpacity; varying vec2 vQ;
  void main(){
    float r = length(vQ);
    float a = 1.0 - smoothstep(0.0, 1.0, r);
    a *= a * smoothstep(-0.75, 0.05, vQ.y);
    float pulse = 0.87 + 0.17 * sin(uTime * 0.8) + 0.05 * sin(uTime * 2.9);
    gl_FragColor = vec4(uColor, a * uOpacity * pulse);
  }`;

let HALO_MAT = null;
/** El material del halo (todas las calderas): aditivo, sin escribir profundidad, sin niebla. */
export function calderaHaloMaterial() {
  return (HALO_MAT ??= new THREE.ShaderMaterial({
    name: 'caldera-halo',
    uniforms: {
      uTime: CALDERA_UNIFORMS.uTime,
      uColor: { value: new THREE.Color(CALDERA_HALO.color) },
      uOpacity: { value: CALDERA_HALO.opacity },
    },
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  }));
}

/** Tiempo de la caldera (lava, grietas y halo a la vez). El hoyo lo llama cada fotograma. */
export function setCalderaTime(t) {
  CALDERA_UNIFORMS.uTime.value = t;
}

// ── perfil ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Anillos del perfil: { q, y, piece: 'wall' | 'lip' | 'slope', hn (altura en la pared, 0-1) }. */
function profileRings(D, S, rim, foot, lakeY) {
  const slope = (q) => rim - ((q - S.q1) / (S.q2 - S.q1)) * (rim - foot);
  const rings = [];
  // faldón bajo el lago y base de la pared (a ras del lago)
  rings.push({ q: S.base * S.skirtQ, y: lakeY - S.skirtDrop, piece: 'wall', hn: 0, skirt: true });
  rings.push({ q: S.base, y: lakeY - 0.08, piece: 'wall', hn: 0 });
  for (let i = 1; i <= D.wall; i++) {
    const t = i / D.wall;
    rings.push({ q: S.base + (S.top - S.base) * t ** 1.6, y: lakeY - 0.08 + (rim + 0.08 - lakeY) * t, piece: 'wall', hn: t, top: i === D.wall });
  }
  for (let i = 1; i <= D.lip; i++) {
    const t = i / D.lip;
    rings.push({ q: S.top + (S.q1 - S.top) * t, y: rim + Math.sin(t * Math.PI) * S.crest, piece: 'lip', hn: 1, lip: t });
  }
  for (let i = 1; i < D.slope; i++) {
    const q = S.q1 + (S.q2 - S.q1) * (i / (D.slope - 1)) ** 1.35;
    rings.push({ q, y: slope(q), piece: 'slope', hn: 1 });
  }
  rings.push({ q: S.q3, y: slope(S.q3), piece: 'slope', hn: 1 });
  return rings;
}

/**
 * Caldera: pared de dentro, labio del cráter y ladera de fuera (una malla) y halo (otra). Devuelve un Group con
 * userData.caldera (forma, calidad, piezas) y dispose(). Gasta SIEMPRE una tirada del rng recibido.
 * - level: 'low' | 'medium' | 'high', el preset del laboratorio ({ level }), { lod } o 0/1/2
 * - opts: { cx, cz, rx, rz (elipse de calderaShapeOf), tiers (course.tiers), rim, foot, lakeY }
 */
export function makeCaldera(rng, level, opts = {}) {
  const L = treeLevel(level);
  const D = CALDERA_DETAIL[L];
  const S = CALDERA_SHAPE;
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0, rx = opts.rx ?? 10, rz = opts.rz ?? 10;
  const rim = opts.rim ?? S.rim, foot = opts.foot ?? S.foot, lakeY = opts.lakeY ?? S.lakeY;
  const tiers = (opts.tiers ?? []).filter((t) => t?.poly?.length >= 3 && Number.isFinite(t.h));

  // tiradas propias: siempre todas y en el mismo orden (no dependen de la calidad)
  const r = mulberry(Math.floor(rng() * 4294967296));
  const sd = [r(), r(), r(), r(), r(), r()].map((v) => Math.floor(v * 2147483647));
  const cascades = Array.from({ length: CALDERA_CASCADES }, () => ({ a: r() * TAU, top: lerp(0.55, 1, r()), heat: lerp(0.8, 1, r()) }));
  const veins = Array.from({ length: CALDERA_VEINS }, () => ({ a: r() * TAU, end: lerp(1.8, 2.45, r()) }));
  const tint = (r() - 0.5) * 0.04;

  const wins = tierWindows(tiers, cx, cz, rx, rz);
  const na = D.na, W = na + 1;
  const angles = columnAngles(na, wins);
  const nearestCol = (a) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < na; i++) {
      const d = Math.abs(wrapPi(angles[i] - a));
      if (d < bd) (bd = d), (best = i);
    }
    return best;
  };
  // cascadas y vetas: una columna cada una (sin repetir); las vetas no cruzan la terraza
  const cascCol = new Map(), veinCol = new Map();
  for (const c of cascades) {
    let i = nearestCol(c.a);
    while (cascCol.has(i)) i = (i + 2) % na;
    cascCol.set(i, c);
  }
  for (const v of veins) {
    let a = v.a;
    for (const w of wins) if (Math.abs(wrapPi(a - w.c)) < w.h + 0.15) a = w.c + w.h + 0.3;
    let i = nearestCol(a);
    while (veinCol.has(i) || cascCol.has(i)) i = (i + 3) % na;
    veinCol.set(i, v);
  }

  const rings = profileRings(D, S, rim, foot, lakeY);
  const NR = rings.length;
  const rAvg = ((rx + rz) / 2) * S.base;
  const U = Math.max(1, Math.round((TAU * rAvg) / 5)); // grietas: repeticiones enteras alrededor (sin costura)
  // longitud de arco del perfil (coordenada v de las grietas, continua de la pared a la ladera)
  const arc = [0];
  for (let j = 1; j < NR; j++) arc.push(arc[j - 1] + Math.hypot((rings[j].q - rings[j - 1].q) * rAvg, rings[j].y - rings[j - 1].y));

  const pos = new Float32Array(W * NR * 3), col = new Float32Array(W * NR * 3), lava = new Float32Array(W * NR * 3), uv = new Float32Array(W * NR * 2);
  const cBasalt = new THREE.Color(CALDERA_COLORS.basalt), cScoria = new THREE.Color(CALDERA_COLORS.scoria), cRust = new THREE.Color(CALDERA_COLORS.rust);
  const cAsh = new THREE.Color(CALDERA_COLORS.ash), cHot = new THREE.Color(CALDERA_COLORS.hot), cGlow = new THREE.Color(CALDERA_COLORS.glow);
  const c = new THREE.Color();
  const T = CALDERA_TERRACE;

  for (let i = 0; i < W; i++) {
    const ii = i % na;
    const a = angles[ii], ca = Math.cos(a), sa = Math.sin(a);
    // surcos y lomos de la ladera: solo dependen del ángulo (la ladera nunca se da la vuelta)
    const gully = snoise(ca * 2.2 + 7, sa * 2.2 - 3, sd[0]) * 0.03 + snoise(ca * 6.5, sa * 6.5 + 11, sd[1]) * 0.012;
    const casc = cascCol.get(ii), vein = veinCol.get(ii);
    const nearVein = [-2, -1, 1, 2].some((d) => veinCol.has((ii + d + na) % na));
    for (let j = 0; j < NR; j++) {
      const R = rings[j];
      let k = 1, y = R.y;
      let m = 0, crack = 0.12, heat = 0;
      if (R.piece === 'wall') {
        // pared: entrantes y salientes (contrafuertes) que se juntan con los surcos del labio arriba
        const lump = snoise(ca * 3 + 5, sa * 3 + R.y * 0.22, sd[2]) * 0.05 + snoise(ca * 9 + R.y * 0.5, sa * 9, sd[3]) * 0.02;
        k = R.skirt ? 1 : 1 + lerp(lump, gully, smooth(0.75, 1, R.hn));
        if (!R.skirt && R.hn > 0 && !R.top) y += snoise(ca * 4 + 1, sa * 4 + R.y, sd[4]) * 0.2;
        if (casc && !R.skirt) {
          m = casc.heat * (1 - smooth(casc.top - 0.08, casc.top + 0.02, R.hn));
          k += 0.025 * m; // la lava baja por un canal
        }
        crack = R.skirt ? 0 : 0.85 * (1 - smooth(0.2, 0.75, R.hn)) + 0.2;
        heat = R.skirt ? 1 : 1 - smooth(0, 0.28, R.hn);
        if (R.top) heat = 0.45; // el borde de dentro arde un poco
      } else {
        const f = 1 - smooth(2.3, 2.6, R.q);
        k = 1 + gully * f;
        if (R.piece === 'lip') {
          y += snoise(ca * 5, sa * 5 + 2, sd[4]) * 0.15;
          heat = 0.45 * (1 - R.lip) + 0.1;
          crack = 0.5;
          if (vein) m = 0.6;
        } else {
          y += snoise(ca * rx * R.q * 0.35, sa * rz * R.q * 0.35, sd[5]) * 0.8 * f;
          if (vein) {
            m = 1 - smooth(vein.end - 0.2, vein.end, R.q);
            y -= 0.25 * m; // canal de la veta
          }
          crack = nearVein ? 0.6 * (1 - smooth(1.8, 2.4, R.q)) : 0.12 * (1 - smooth(1.6, 2.2, R.q));
        }
      }
      const x = cx + ca * rx * R.q * k, z = cz + sa * rz * R.q * k;
      if (R.piece !== 'wall') {
        // terraza del sendero: nada por encima de t.h - 0.3 sobre la zona elevada ni a 1 m; luego acantilado
        for (const t of tiers) {
          const d = calderaDistPoly(t.poly, x, z);
          const cap = t.h - T.drop + Math.max(0, d - T.margin) * T.cliff;
          if (y > cap) y = cap;
        }
        // pie enterrado: de q2 a q3 por debajo del terreno (que no baja de FOOT - 0.4)
        if (R.q >= S.q2 - 1e-9) y = Math.min(y, foot - S.bury);
      }
      const o = j * W + i;
      pos[o * 3] = x;
      pos[o * 3 + 1] = y;
      pos[o * 3 + 2] = z;

      // color: basalto oscuro abajo y en los entrantes, óxido en el labio, escoria a manchas, ceniza al pie
      const n1 = vnoise(ca * 7 + R.q * 3, sa * 7 + y * 0.3, sd[5] ^ 0x5bd1);
      if (R.piece === 'wall') {
        c.copy(cBasalt).multiplyScalar(0.55 + 0.55 * R.hn);
        if (R.hn > 0.8) c.lerp(cRust, 0.35 * smooth(0.8, 1, R.hn));
        c.multiplyScalar(1 - Math.min(0.35, Math.max(0, 1 - k) * 5));
      } else if (R.piece === 'lip') {
        c.copy(cScoria).lerp(cRust, 0.5 + 0.3 * n1);
      } else {
        c.copy(cBasalt).lerp(cScoria, 0.45 * smooth(0.55, 0.8, n1));
        c.multiplyScalar(1 - Math.min(0.3, Math.max(0, -gully) * 8));
        c.lerp(cAsh, 0.55 * smooth(1.9, 2.7, R.q));
      }
      c.offsetHSL(0, 0, tint + (n1 - 0.5) * 0.04);
      if (m > 0.02) c.lerp(cHot, Math.min(1, m)).lerp(cGlow, 0.25 * m * n1);
      else if (heat > 0.5) c.lerp(cHot, (heat - 0.5) * 0.8);
      c.toArray(col, o * 3);
      lava[o * 3] = m;
      lava[o * 3 + 1] = crack;
      lava[o * 3 + 2] = heat;
      uv[o * 2] = (i === na ? 1 : a / TAU) * U;
      uv[o * 2 + 1] = arc[j] / 5;
    }
  }

  const idx = new Uint16Array(6 * na * (NR - 1));
  let p = 0;
  for (let j = 0; j < NR - 1; j++) {
    for (let i = 0; i < na; i++) {
      // (a, b, c) y (b, d, c): la cara visible mira hacia dentro en la pared y hacia fuera y arriba en la ladera
      const a = j * W + i, b = a + 1, cc = a + W, d = cc + 1;
      idx.set([a, b, cc, b, d, cc], p);
      p += 6;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aLava', new THREE.BufferAttribute(lava, 3));
  geo.setAttribute('aCrackUv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const shell = new THREE.Mesh(geo, calderaMaterial());
  shell.name = 'caldera-shell';
  shell.castShadow = false; // sin sombras propias (como hoy)
  shell.receiveShadow = true;

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), calderaHaloMaterial());
  halo.name = 'caldera-halo';
  halo.position.set(cx, rim + CALDERA_HALO.lift, cz);
  halo.scale.set(CALDERA_HALO.size, CALDERA_HALO.size, 1);
  halo.renderOrder = 2;

  const g = new THREE.Group();
  g.name = 'caldera';
  g.add(shell, halo);
  const rows = { wall: 1 + D.wall, lip: D.lip, slope: D.slope };
  const pieces = Object.fromEntries(Object.entries(rows).map(([k, n]) => [k, 2 * na * n]));
  // filas de cada pieza, en orden (pared: faldón + pared; luego labio; luego ladera)
  const ranges = { wall: [0, rows.wall], lip: [rows.wall, rows.wall + rows.lip], slope: [rows.wall + rows.lip, NR - 1] };
  g.userData.caldera = {
    level: L,
    shape: { cx, cz, rx, rz, rim, foot, lakeY, base: S.base, top: S.top, q1: S.q1, q2: S.q2, q3: S.q3 },
    lake: { ...calderaLakeRadius({ rx, rz }), y: lakeY },
    columns: na,
    rings: NR,
    rows: ranges,
    pieces,
    triangles: idx.length / 3,
    calls: CALDERA_CALLS[L],
    cascades: [...cascCol.keys()].map((i) => angles[i]),
    veins: [...veinCol.keys()].map((i) => angles[i]),
  };
  g.dispose = () => {
    shell.geometry.dispose();
    halo.geometry.dispose();
  };
  return g;
}
